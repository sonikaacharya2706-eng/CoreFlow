import Request, { REQUEST_TYPES } from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import WorkflowRule from '../models/WorkflowRule.js';
import User from '../models/User.js';
import {
  matchWorkflowRule,
  WorkflowError,
} from '../workflows/approvalEngine.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import {
  analyzeRequestPreview,
  orchestrateRequestSubmission,
} from '../agents/orchestrator.js';
import { checkEventRoomAvailability } from '../services/requestExecutionService.js';
import { notify } from '../services/notificationService.js';
import { logAudit } from '../middleware/audit.js';
import {
  canMentorAccessStudent,
  isDepartmentHeadUser,
  isMentorUser,
  normalizeSector,
} from '../middleware/rbac.js';

const generateRequestId = async () => {
  const year = new Date().getFullYear();
  const prefix = `REQ-${year}-`;
  const latest = await Request.findOne({ requestId: { $regex: `^${prefix}` } }).sort({
    requestId: -1,
  });

  let seq = 1;
  if (latest?.requestId) {
    const parts = latest.requestId.split('-');
    const lastNum = parseInt(parts[2], 10);
    if (!Number.isNaN(lastNum)) seq = lastNum + 1;
  }

  return `${prefix}${String(seq).padStart(4, '0')}`;
};

const canViewRequest = (user, requestDoc, steps = []) => {
  if (!user || !requestDoc) return false;
  const userIdStr = user._id.toString();
  const isRequester = requestDoc.requester?._id
    ? requestDoc.requester._id.toString() === userIdStr
    : requestDoc.requester?.toString() === userIdStr;

  if (isRequester) return true;

  const isStepParticipant = steps.some(
    (s) =>
      (s.approver?._id ? s.approver._id.toString() : s.approver?.toString()) === userIdStr ||
      (s.originalApprover?._id
        ? s.originalApprover._id.toString()
        : s.originalApprover?.toString()) === userIdStr
  );

  // Sensitive grievances: ONLY requester and assigned committee approver(s)
  if (requestDoc.isSensitive || requestDoc.type === 'sensitive_grievance') {
    return isStepParticipant;
  }

  // System Admin has no access to grievance or request approval content
  if (user.role === 'admin') {
    return false;
  }

  if (isStepParticipant) return true;
  if (['principal', 'dean', 'office'].includes(user.role)) return true;

  // Department / Sector Head (HOD, TPO, Chief Warden, Chief Librarian, Canteen Manager, Maintenance Manager)
  if (isDepartmentHeadUser(user)) {
    const reqDeptLower = (requestDoc.department || '').toLowerCase();
    const userDeptLower = (user.department || '').toLowerCase();
    const reqSec = normalizeSector(requestDoc.sector || requestDoc.department);
    const userSec = normalizeSector(user.sector || user.department);
    if ((reqDeptLower && reqDeptLower === userDeptLower) || (reqSec && reqSec === userSec)) {
      return true;
    }
  }

  // Class Advisor (CA) / Teacher Guardian (TG): sees assigned mentees' non-sensitive requests
  if (isMentorUser(user) && requestDoc.requester && canMentorAccessStudent(user, requestDoc.requester)) {
    return true;
  }

  return false;
};

// @desc    Get active faculty coordinators for Student Event request submission
// @route   GET /api/requests/coordinators
// @access  Private (requests.submit)
export const getCoordinators = async (req, res, next) => {
  try {
    const filter = { role: 'faculty', isActive: true };
    const faculty = await User.find(filter)
      .select('name email department designation')
      .sort({ name: 1 });

    res.json({
      success: true,
      data: faculty,
      message: 'Coordinators retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Preview deterministic approval chain for a request type/amount
// @route   GET /api/requests/preview-chain
// @access  Private (requests.submit)
export const previewChain = async (req, res, next) => {
  try {
    const { type = 'student_event', amount = 0, isSensitive = 'false', sector = '', department = '' } = req.query;
    const rules = await WorkflowRule.find({ isActive: true }).sort({ priority: 1 });
    const rule = matchWorkflowRule(
      type,
      { amount: Number(amount), isSensitive: isSensitive === 'true', sector, department },
      rules.length > 0 ? rules : DEFAULT_WORKFLOW_RULES
    );

    res.json({
      success: true,
      data: {
        ruleName: rule.name,
        type: rule.type,
        chain: rule.chain,
      },
      message: 'Approval chain preview generated',
    });
  } catch (error) {
    if (error instanceof WorkflowError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    next(error);
  }
};

// @desc    Analyze free-text request via Classifier & Policy agents (PII-redacted; sensitive bypass)
// @route   POST /api/requests/analyze
// @access  Private (requests.submit)
export const analyzeRequest = async (req, res, next) => {
  try {
    const {
      rawText = '',
      title = '',
      type = '',
      details = {},
      amount = 0,
      isSensitive = false,
      sector = '',
      department = '',
      simulateAiFailure = false,
      simulateDepartmentFailure = false,
    } = req.body;

    const result = await analyzeRequestPreview(
      {
        rawText,
        title,
        type,
        details,
        amount,
        isSensitive,
        sector,
        department: department || req.user?.department || '',
        knownNames: [req.user?.name].filter(Boolean),
      },
      {
        forceAiFailure: Boolean(simulateAiFailure),
        forceDepartmentError: Boolean(simulateDepartmentFailure),
      }
    );

    res.json({
      success: true,
      data: result,
      message: result.requiresManualHandling
        ? 'Analysis degraded to manual handling fallback'
        : 'Request analyzed successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Submit a new institutional request and run Orchestrator -> Classifier -> Policy -> Workflow -> Audit
// @route   POST /api/requests
// @access  Private (requests.submit)
export const createRequest = async (req, res, next) => {
  try {
    const {
      type = '',
      rawText = '',
      title = '',
      details = {},
      department,
      sector,
      subType = '',
      amount = 0,
      isSensitive = false,
      risk = 'low',
      simulateAiFailure = false,
      overrideReason = '',
    } = req.body;

    const userSelectedType = type && type !== 'auto' ? type : '';
    if (userSelectedType && !REQUEST_TYPES.includes(userSelectedType)) {
      return res.status(400).json({
        success: false,
        message: `Invalid request type '${type}'`,
      });
    }

    const effectiveTitle = (title || rawText || '').trim().slice(0, 200);
    if (!effectiveTitle) {
      return res.status(400).json({
        success: false,
        message: 'A request title or free-text description is required',
      });
    }

    const requestId = await generateRequestId();
    const sensitiveFlag = Boolean(isSensitive) || userSelectedType === 'sensitive_grievance';
    const initialType = sensitiveFlag
      ? 'sensitive_grievance'
      : userSelectedType || 'general';

    const mergedDetails = {
      ...(details || {}),
      ...(rawText && !details?.description ? { description: rawText.trim() } : {}),
    };

    // Section 9 Hook: Check room/timetable clash before queueing event or room requests
    if (['student_event', 'room_booking'].includes(initialType)) {
      try {
        const availability = await checkEventRoomAvailability({
          type: initialType,
          details: mergedDetails,
        });
        if (availability?.classroom?._id && !mergedDetails.classroomId) {
          mergedDetails.classroomId = availability.classroom._id;
        }
      } catch (clashErr) {
        if (clashErr instanceof WorkflowError) {
          return res.status(clashErr.statusCode).json({
            success: false,
            message: clashErr.message,
          });
        }
        throw clashErr;
      }
    }

    const effectiveDept = department || req.user.department || '';
    const explicitSector = sector ? normalizeSector(sector) : '';

    const requestDoc = await Request.create({
      requestId,
      type: initialType,
      title: effectiveTitle,
      details: mergedDetails,
      requester: req.user._id,
      department: effectiveDept,
      sector: explicitSector,
      subType,
      amount: Number(amount) || 0,
      isSensitive: sensitiveFlag,
      risk,
      status: 'submitted',
    });

    let pipelineResult;
    try {
      pipelineResult = await orchestrateRequestSubmission({
        requestDoc,
        requester: req.user,
        rawText,
        userSelectedType,
        options: {
          forceAiFailure: Boolean(simulateAiFailure),
        },
      });
    } catch (chainError) {
      await Request.findByIdAndDelete(requestDoc._id);
      if (chainError instanceof WorkflowError) {
        return res.status(chainError.statusCode).json({
          success: false,
          message: chainError.message,
        });
      }
      throw chainError;
    }

    const { rule, steps, userOverrodeType } = pipelineResult;
    const computedOverrideReason =
      overrideReason ||
      (userOverrodeType
        ? `User selected '${requestDoc.type}' over classifier suggestion '${pipelineResult.classification?.suggestedType}'`
        : '');

    await logAudit(
      req,
      'REQUEST_SUBMITTED',
      'Request',
      requestDoc._id,
      {
        requestId: requestDoc.requestId,
        type: requestDoc.type,
        targetSector: pipelineResult.targetSector,
        departmentAgent: pipelineResult.departmentAgent?.agentName || '',
        ruleName: rule.name,
        chainLength: steps.length,
        requiresManualHandling: pipelineResult.requiresManualHandling,
        workflowFallback: pipelineResult.workflowFallback,
      },
      {
        agentSuggestion: requestDoc.agentSuggestion,
        citedClause: requestDoc.citedClause,
        overrideReason: computedOverrideReason,
      }
    );

    if (steps[0]?.approver) {
      await notify(steps[0].approver, {
        title: `Approval Required: ${requestDoc.requestId}`,
        message: `${req.user.name} submitted '${requestDoc.title}' (${steps[0].stepLabel} step).`,
        type: 'system',
        link: `/requests/${requestDoc._id}`,
        sendEmailAlert: true,
      });
    }

    const [populatedRequest, populatedSteps] = await Promise.all([
      Request.findById(requestDoc._id).populate('requester', 'name email role designation department'),
      ApprovalStep.find({ request: requestDoc._id })
        .populate('approver', 'name email role designation department')
        .populate('originalApprover', 'name email role designation')
        .sort({ order: 1 }),
    ]);

    res.status(201).json({
      success: true,
      data: {
        request: populatedRequest,
        steps: populatedSteps,
      },
      message: `Request ${requestDoc.requestId} submitted and routed through ${rule.name}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get requests scoped by role and sensitivity
// @route   GET /api/requests
// @access  Private (requests.viewOwn / approvals.view)
export const getRequests = async (req, res, next) => {
  try {
    if (req.user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: System Admin cannot access request or grievance content',
      });
    }

    const { status, type, mine } = req.query;
    const query = {};

    if (status) query.status = status;
    if (type) query.type = type;

    // Resolve requests where current user is directly assigned (supports committee & management)
    let assignedRequestIds = [];
    if (mine !== 'true') {
      const assignedSteps = await ApprovalStep.find({
        $or: [{ approver: req.user._id }, { originalApprover: req.user._id }],
      }).select('request');
      assignedRequestIds = (assignedSteps || []).map((s) => s.request).filter(Boolean);
    }

    if (mine === 'true' || req.user.role === 'student') {
      // Students ONLY see their own records (RBAC row-level invariant)
      query.requester = req.user._id;
    } else if (req.user.role === 'principal') {
      // Principal sees institution-wide non-sensitive requests, plus sensitive cases explicitly assigned
      query.$or = [
        { requester: req.user._id },
        { _id: { $in: assignedRequestIds } },
        { isSensitive: { $ne: true } },
      ];
    } else if (isDepartmentHeadUser(req.user)) {
      // Department / Sector Head (HOD, TPO, Chief Warden, Chief Librarian, Canteen Manager, Maintenance Manager)
      const userSector = normalizeSector(req.user.sector || req.user.department);
      const deptConditions = [];
      if (req.user.department) {
        deptConditions.push({ department: req.user.department, isSensitive: { $ne: true } });
      }
      if (userSector) {
        deptConditions.push({ sector: userSector, isSensitive: { $ne: true } });
      }
      query.$or = [
        { requester: req.user._id },
        { _id: { $in: assignedRequestIds } },
        ...deptConditions,
      ];
    } else if (isMentorUser(req.user)) {
      // CA / TG mentors see own records, assigned steps, and assignedStudents / cohort mentees
      let menteeIds = Array.isArray(req.user.assignedStudents)
        ? req.user.assignedStudents
        : [];
      if (req.user.assignedClass && menteeIds.length === 0) {
        const [deptPart, yearSecPart = ''] = req.user.assignedClass.split('-');
        const yearNum = parseInt(yearSecPart, 10);
        const cohort = await User.find({
          role: 'student',
          isActive: true,
          ...(deptPart ? { department: deptPart } : {}),
          ...(!Number.isNaN(yearNum) ? { year: yearNum } : {}),
        }).select('_id');
        menteeIds = cohort.map((c) => c._id);
      }
      query.$or = [
        { requester: req.user._id },
        { _id: { $in: assignedRequestIds } },
        ...(menteeIds.length > 0
          ? [{ requester: { $in: menteeIds }, isSensitive: { $ne: true } }]
          : []),
      ];
    } else if (['dean', 'office'].includes(req.user.role)) {
      query.$or = [
        { requester: req.user._id },
        { _id: { $in: assignedRequestIds } },
        { isSensitive: { $ne: true } },
      ];
    } else {
      // Other sector staff & Management see own submissions and cases routed to them
      query.$or = [
        { requester: req.user._id },
        { _id: { $in: assignedRequestIds } },
      ];
    }

    const requests = await Request.find(query)
      .populate('requester', 'name email role designation department')
      .sort({ createdAt: -1 })
      .limit(100);

    res.json({
      success: true,
      data: requests,
      message: 'Requests retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single request with its approval chain
// @route   GET /api/requests/:id
// @access  Private
export const getRequestById = async (req, res, next) => {
  try {
    const requestDoc = await Request.findById(req.params.id).populate(
      'requester',
      'name email role designation department'
    );

    if (!requestDoc) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    const steps = await ApprovalStep.find({ request: requestDoc._id })
      .populate('approver', 'name email role designation department')
      .populate('originalApprover', 'name email role designation')
      .populate('decidedBy', 'name email role designation')
      .sort({ order: 1 });

    if (!canViewRequest(req.user, requestDoc, steps)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to view this request',
      });
    }

    res.json({
      success: true,
      data: {
        request: requestDoc,
        steps,
      },
      message: 'Request details retrieved',
    });
  } catch (error) {
    next(error);
  }
};
