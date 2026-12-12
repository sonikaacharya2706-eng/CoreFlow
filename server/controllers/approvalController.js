import ApprovalStep from '../models/ApprovalStep.js';
import Request from '../models/Request.js';
import Delegation from '../models/Delegation.js';
import User from '../models/User.js';
import {
  decideApprovalStep,
  WorkflowError,
} from '../workflows/approvalEngine.js';
import { executePostStepSideEffects } from '../services/requestExecutionService.js';
import { getOverdueRequestsList, runMonitorJob } from '../agents/monitor.js';
import { notify } from '../services/notificationService.js';
import { logAudit } from '../middleware/audit.js';
import { resolveDemoPersonaUsers } from '../services/dashboardScopeService.js';

// @desc    Get pending approval steps assigned to current user (or delegated to them)
// @route   GET /api/approvals/pending
// @access  Private (approvals.view)
export const getPendingApprovals = async (req, res, next) => {
  try {
    const now = new Date();
    const incomingDelegations = await Delegation.find({
      delegate: req.user._id,
      isActive: true,
      startAt: { $lte: now },
      endAt: { $gte: now },
    }).select('delegator');

    const demoPersonas = await resolveDemoPersonaUsers(req.user);
    const approverIds = [
      req.user._id,
      ...incomingDelegations.map((d) => d.delegator),
      ...demoPersonas.map((p) => p._id).filter(Boolean),
    ];

    const query = {
      decision: 'pending',
      $or: [
        { approver: { $in: approverIds } },
        ...(req.user.role === 'principal' ? [{ escalated: true }] : []),
      ],
    };

    const steps = await ApprovalStep.find(query)
      .populate({
        path: 'request',
        populate: { path: 'requester', select: 'name email role designation department' },
      })
      .populate('approver', 'name email role designation')
      .populate('originalApprover', 'name email role designation')
      .sort({ createdAt: -1 });

    // Only surface steps that are currently active (step.order === request.currentStepOrder)
    // and never surface the user's own request as an approval item (except requester confirm)
    const activePending = steps.filter((step) => {
      const reqDoc = step.request;
      if (!reqDoc || !['in_review', 'escalated'].includes(reqDoc.status)) return false;
      if (step.order !== reqDoc.currentStepOrder) return false;
      const isSelf = reqDoc.requester?._id?.toString() === req.user._id.toString();
      if (isSelf && step.approverRole !== 'requester') return false;
      return true;
    });

    res.json({
      success: true,
      data: activePending,
      message: 'Pending approvals retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get approval history decided by current user
// @route   GET /api/approvals/history
// @access  Private (approvals.view)
export const getApprovalHistory = async (req, res, next) => {
  try {
    const steps = await ApprovalStep.find({
      decidedBy: req.user._id,
      decision: { $in: ['approved', 'rejected'] },
    })
      .populate({
        path: 'request',
        populate: { path: 'requester', select: 'name email role designation department' },
      })
      .populate('approver', 'name email role designation')
      .sort({ decidedAt: -1 })
      .limit(100);

    res.json({
      success: true,
      data: steps,
      message: 'Approval history retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Approve or reject a pending approval step (human-only)
// @route   POST /api/approvals/:stepId/decide
// @access  Private (approvals.decide or requester confirm)
export const decideStep = async (req, res, next) => {
  try {
    const { decision, reason = '', overrideReason = '' } = req.body;

    const result = await decideApprovalStep({
      stepId: req.params.stepId,
      actor: req.user,
      decision,
      reason,
    });

    const { request: reqDoc, step, nextStep, isFinalApproval } = result;

    // Section 9 Post-Step / Post-Final-Approval Module Hooks
    let executionResult = null;
    if (decision === 'approved') {
      executionResult = await executePostStepSideEffects({
        requestDoc: reqDoc,
        step,
        nextStep,
        isFinalApproval,
        actor: req.user,
      });
    }

    const derivedOverrideReason =
      overrideReason ||
      (reqDoc.agentSuggestion?.requiresManualHandling
        ? `Manual human ${decision} after agent manual-handling flag`
        : '');

    await logAudit(
      req,
      `APPROVAL_STEP_${decision.toUpperCase()}`,
      'Request',
      reqDoc._id,
      {
        requestId: reqDoc.requestId,
        stepId: step._id,
        stepOrder: step.order,
        stepLabel: step.stepLabel,
        decision,
        reason: step.reason,
        nextStepOrder: nextStep?.order || null,
      },
      {
        agentSuggestion: reqDoc.agentSuggestion || null,
        citedClause: reqDoc.citedClause || '',
        humanDecision: decision,
        overrideReason: derivedOverrideReason,
      }
    );

    if (decision === 'rejected') {
      await notify(reqDoc.requester, {
        title: `Request Rejected: ${reqDoc.requestId}`,
        message: `'${reqDoc.title}' was rejected at '${step.stepLabel}' by ${req.user.name}. Reason: ${step.reason}`,
        type: 'system',
        link: `/requests/${reqDoc._id}`,
        sendEmailAlert: true,
      });
    } else if (nextStep?.approver) {
      await notify(nextStep.approver, {
        title: `Approval Required: ${reqDoc.requestId}`,
        message: `'${reqDoc.title}' passed '${step.stepLabel}' and awaits your review (${nextStep.stepLabel}).`,
        type: 'system',
        link: `/requests/${reqDoc._id}`,
        sendEmailAlert: true,
      });
    } else if (isFinalApproval) {
      await notify(reqDoc.requester, {
        title: `Request Approved: ${reqDoc.requestId}`,
        message: `Your request '${reqDoc.title}' has completed all approval steps and is approved.`,
        type: 'system',
        link: `/requests/${reqDoc._id}`,
        sendEmailAlert: true,
      });
    }

    const updatedSteps = await ApprovalStep.find({ request: reqDoc._id })
      .populate('approver', 'name email role designation')
      .populate('originalApprover', 'name email role designation')
      .populate('decidedBy', 'name email role designation')
      .sort({ order: 1 });

    res.json({
      success: true,
      data: {
        request: reqDoc,
        step,
        steps: updatedSteps,
        isFinalApproval,
        executionResult: executionResult || reqDoc.executionResult || null,
      },
      message:
        decision === 'rejected'
          ? `Request ${reqDoc.requestId} rejected`
          : isFinalApproval
          ? `Request ${reqDoc.requestId} fully approved`
          : `Step '${step.stepLabel}' approved; forwarded to '${nextStep.stepLabel}'`,
    });
  } catch (error) {
    if (error instanceof WorkflowError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// @desc    Delegate a pending approval step to another eligible approver
// @route   POST /api/approvals/:stepId/delegate
// @access  Private (approvals.delegate)
export const delegateStep = async (req, res, next) => {
  try {
    const { delegateId, reason = '' } = req.body;
    const step = await ApprovalStep.findById(req.params.stepId);
    if (!step) {
      return res.status(404).json({ success: false, message: 'Approval step not found' });
    }

    const reqDoc = await Request.findById(step.request);
    if (!reqDoc) {
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    if (step.decision !== 'pending' || step.order !== reqDoc.currentStepOrder) {
      return res.status(400).json({
        success: false,
        message: 'Only the current active pending step can be delegated',
      });
    }

    if (step.approver.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only the currently assigned approver can delegate this step',
      });
    }

    const delegateUser = await User.findById(delegateId).select(
      'name email role designation isActive'
    );
    if (!delegateUser || !delegateUser.isActive || delegateUser.role === 'admin') {
      return res.status(400).json({
        success: false,
        message: 'Invalid delegate user: must be an active non-admin staff user',
      });
    }

    if (delegateUser._id.toString() === reqDoc.requester.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Cannot delegate approval to the request submitter',
      });
    }

    if (!step.originalApprover) {
      step.originalApprover = step.approver;
    }
    step.approver = delegateUser._id;
    step.reason = reason ? `Delegated: ${reason}` : step.reason;
    await step.save();

    await logAudit(req, 'APPROVAL_STEP_DELEGATED', 'Request', reqDoc._id, {
      requestId: reqDoc.requestId,
      stepId: step._id,
      stepOrder: step.order,
      fromApprover: req.user._id,
      toDelegate: delegateUser._id,
      reason,
    });

    await notify(delegateUser._id, {
      title: `Delegated Approval: ${reqDoc.requestId}`,
      message: `${req.user.name} delegated '${reqDoc.title}' (${step.stepLabel}) to you.`,
      type: 'system',
      link: `/requests/${reqDoc._id}`,
      sendEmailAlert: true,
    });

    res.json({
      success: true,
      data: step,
      message: `Step delegated to ${delegateUser.name}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    List eligible delegate users (non-admin staff) and active delegations for user
// @route   GET /api/approvals/delegations
// @access  Private (approvals.delegate)
export const getDelegations = async (req, res, next) => {
  try {
    const [delegations, eligibleUsers] = await Promise.all([
      Delegation.find({
        $or: [{ delegator: req.user._id }, { delegate: req.user._id }],
      })
        .populate('delegator', 'name email role designation')
        .populate('delegate', 'name email role designation')
        .sort({ createdAt: -1 }),
      User.find({
        isActive: true,
        role: { $in: ['faculty', 'hod', 'dean', 'principal', 'office', 'management'] },
        _id: { $ne: req.user._id },
      })
        .select('name email role designation department')
        .sort({ name: 1 }),
    ]);

    res.json({
      success: true,
      data: { delegations, eligibleUsers },
      message: 'Delegations retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a time-bounded delegation rule for absent approver
// @route   POST /api/approvals/delegations
// @access  Private (approvals.delegate)
export const createDelegation = async (req, res, next) => {
  try {
    const { delegateId, startAt, endAt, reason = '' } = req.body;

    if (!delegateId || !startAt || !endAt) {
      return res.status(400).json({
        success: false,
        message: 'delegateId, startAt, and endAt are required',
      });
    }

    if (delegateId === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delegate to yourself',
      });
    }

    const delegateUser = await User.findById(delegateId);
    if (!delegateUser || !delegateUser.isActive || delegateUser.role === 'admin') {
      return res.status(400).json({
        success: false,
        message: 'Delegate must be an active non-admin user',
      });
    }

    const startDate = new Date(startAt);
    const endDate = new Date(endAt);
    if (startDate >= endDate) {
      return res.status(400).json({
        success: false,
        message: 'Delegation end date must be after start date',
      });
    }

    const delegation = await Delegation.create({
      delegator: req.user._id,
      delegate: delegateUser._id,
      role: req.user.role,
      startAt: startDate,
      endAt: endDate,
      reason,
      isActive: true,
    });

    await logAudit(req, 'DELEGATION_CREATED', 'Delegation', delegation._id, {
      delegate: delegateUser._id,
      startAt: startDate,
      endAt: endDate,
      reason,
    });

    const populated = await Delegation.findById(delegation._id)
      .populate('delegator', 'name email role designation')
      .populate('delegate', 'name email role designation');

    res.status(201).json({
      success: true,
      data: populated,
      message: `Approval authority delegated to ${delegateUser.name}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Revoke a delegation
// @route   DELETE /api/approvals/delegations/:id
// @access  Private (approvals.delegate)
export const revokeDelegation = async (req, res, next) => {
  try {
    const delegation = await Delegation.findById(req.params.id);
    if (!delegation) {
      return res.status(404).json({ success: false, message: 'Delegation not found' });
    }

    if (delegation.delegator.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    delegation.isActive = false;
    await delegation.save();

    await logAudit(req, 'DELEGATION_REVOKED', 'Delegation', delegation._id);

    res.json({
      success: true,
      message: 'Delegation revoked',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get visible overdue pending approval steps (stays visible even if Monitor job fails)
// @route   GET /api/approvals/overdue
// @access  Private (approvals.view)
export const getOverdueQueue = async (req, res, next) => {
  try {
    const overdueList = await getOverdueRequestsList(new Date());
    res.json({
      success: true,
      data: overdueList,
      message: `${overdueList.length} overdue step(s) currently visible`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Trigger overdue approval step monitor (reminders + escalation)
// @route   POST /api/approvals/escalate-overdue
// @access  Private (approvals.escalate)
export const triggerOverdueEscalations = async (req, res, next) => {
  try {
    const monitorResult = await runMonitorJob({ now: new Date() });
    res.json({
      success: true,
      data: monitorResult,
      message: monitorResult.fallback
        ? `Monitor fallback: ${monitorResult.overdueList.length} overdue step(s) remain visible`
        : `Escalated ${monitorResult.escalatedCount} step(s), sent ${monitorResult.remindersSent} reminder(s)`,
    });
  } catch (error) {
    next(error);
  }
};
