import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import WorkflowRule from '../models/WorkflowRule.js';
import Delegation from '../models/Delegation.js';
import Committee from '../models/Committee.js';
import User from '../models/User.js';
import { DEFAULT_WORKFLOW_RULES } from './defaultRules.js';
import { notify } from '../services/notificationService.js';
import { logAudit } from '../middleware/audit.js';
import { canMentorAccessStudent, normalizeSector } from '../../client/src/app/permissions.js';

export class WorkflowError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'WorkflowError';
    this.statusCode = statusCode;
  }
}

/**
 * Deterministic rule matcher (never AI).
 * Evaluates active WorkflowRule records by type, sensitivity, and amount bounds.
 */
export const matchWorkflowRule = (requestType, context = {}, rules = DEFAULT_WORKFLOW_RULES) => {
  const effectiveType = context.isSensitive ? 'sensitive_grievance' : requestType;
  const amount = Number(context.amount || 0);
  const reqSector = normalizeSector(context.sector || context.department || '');

  const candidates = (rules || [])
    .filter((r) => r.isActive !== false && r.type === effectiveType)
    .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

  for (const rule of candidates) {
    const cond = rule.conditions || {};
    if (cond.isSensitive !== null && cond.isSensitive !== undefined) {
      if (Boolean(cond.isSensitive) !== Boolean(context.isSensitive)) continue;
    }
    if (cond.subType && cond.subType !== context.subType) {
      continue;
    }
    if (cond.sector && normalizeSector(cond.sector) !== reqSector) {
      continue;
    }
    if (cond.minAmount !== null && cond.minAmount !== undefined && amount < cond.minAmount) {
      continue;
    }
    if (cond.maxAmount !== null && cond.maxAmount !== undefined && amount > cond.maxAmount) {
      continue;
    }
    return rule;
  }

  // Fallback to default rules if DB has no matching active rule
  const sortedDefaults = [...DEFAULT_WORKFLOW_RULES]
    .filter((r) => r.type === effectiveType)
    .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));

  const defaultMatch = sortedDefaults.find((r) => {
    const cond = r.conditions || {};
    if (cond.subType && cond.subType !== context.subType) return false;
    if (cond.sector && normalizeSector(cond.sector) !== reqSector) return false;
    if (cond.minAmount !== null && cond.minAmount !== undefined && amount < cond.minAmount) return false;
    if (cond.maxAmount !== null && cond.maxAmount !== undefined && amount > cond.maxAmount) return false;
    return true;
  });

  if (defaultMatch) return defaultMatch;

  throw new WorkflowError(`No deterministic workflow rule configured for type '${effectiveType}'`, 400);
};

const toIdStr = (val) => (val?._id ? val._id.toString() : val ? val.toString() : '');

/**
 * Apply active Delegation if an approver is absent.
 * Never delegates back to the requester or System Admin.
 */
export const applyActiveDelegation = (candidateUser, activeDelegations = [], requesterIdStr, usersById) => {
  if (!candidateUser) return { approver: null, originalApprover: null };

  const candidateId = toIdStr(candidateUser._id);
  const now = new Date();

  const matchingDelegation = activeDelegations.find((d) => {
    if (!d.isActive) return false;
    if (toIdStr(d.delegator) !== candidateId) return false;
    if (d.startAt && new Date(d.startAt) > now) return false;
    if (d.endAt && new Date(d.endAt) < now) return false;
    const delId = toIdStr(d.delegate);
    return delId && delId !== requesterIdStr;
  });

  if (!matchingDelegation) {
    return { approver: candidateUser, originalApprover: null };
  }

  const delegateUser =
    typeof matchingDelegation.delegate === 'object' && matchingDelegation.delegate.role
      ? matchingDelegation.delegate
      : usersById.get(toIdStr(matchingDelegation.delegate));

  if (!delegateUser || delegateUser.role === 'admin' || !delegateUser.isActive) {
    return { approver: candidateUser, originalApprover: null };
  }

  return {
    approver: delegateUser,
    originalApprover: candidateUser,
  };
};

/**
 * Resolve a concrete human approver for a deterministic chain step.
 * Guarantees nobody is assigned to approve their own request (except explicit requester confirm).
 */
export const resolveApproverForStep = ({
  stepDef,
  requester,
  users = [],
  activeDelegations = [],
  committees = [],
  details = {},
}) => {
  const requesterIdStr = toIdStr(requester._id);
  const activeUsers = users.filter((u) => u.isActive !== false && u.role !== 'admin');
  const usersById = new Map(activeUsers.map((u) => [toIdStr(u._id), u]));

  // Special end-of-repair confirmation step owned by requester
  if (stepDef.role === 'requester') {
    return { approver: requester, originalApprover: null };
  }

  const eligible = activeUsers.filter((u) => toIdStr(u._id) !== requesterIdStr);

  // Committee assignment (e.g. grievance committee)
  if (stepDef.role === 'committee') {
    const slug = (stepDef.committeeSlug || 'grievance').toLowerCase();
    const committee = committees.find((c) => c.slug === slug && c.isActive !== false);
    let candidate = null;

    if (committee && Array.isArray(committee.members) && committee.members.length > 0) {
      const memberIds = committee.members.map(toIdStr);
      candidate = eligible.find((u) => memberIds.includes(toIdStr(u._id))) || null;
    }

    if (!candidate) {
      candidate = eligible.find(
        (u) => Array.isArray(u.committees) && u.committees.includes(slug)
      );
    }

    if (!candidate) {
      throw new WorkflowError(`No eligible '${slug}' committee member available`, 422);
    }

    return applyActiveDelegation(candidate, activeDelegations, requesterIdStr, usersById);
  }

  // Optional explicit faculty coordinator selected on Student Event request
  if (stepDef.role === 'faculty' && details?.facultyCoordinatorId) {
    const chosen = eligible.find(
      (u) => toIdStr(u._id) === toIdStr(details.facultyCoordinatorId) && u.role === 'faculty'
    );
    if (chosen) {
      return applyActiveDelegation(chosen, activeDelegations, requesterIdStr, usersById);
    }
  }

  // Prefer direct supervisor if matching the target role
  if (requester.reportsTo && !stepDef.designation) {
    const supervisor = eligible.find(
      (u) => toIdStr(u._id) === toIdStr(requester.reportsTo) && u.role === stepDef.role
    );
    if (supervisor) {
      return applyActiveDelegation(supervisor, activeDelegations, requesterIdStr, usersById);
    }
  }

  const roleMatches = eligible.filter((u) => u.role === stepDef.role);

  // Designation & sector-aware resolution (CA, TG, TPO, Chief Warden, Registrar, Gate Security, etc.)
  if (stepDef.designation) {
    const targetDesig = stepDef.designation.toLowerCase();
    const desigMatches = roleMatches.filter(
      (u) => String(u.designation || '').trim().toLowerCase() === targetDesig
    );

    if (desigMatches.length > 0) {
      // If CA or TG, prioritize the student's assigned mentor/class advisor
      if (['ca', 'tg'].includes(targetDesig)) {
        const mentorMatch = desigMatches.find((u) => canMentorAccessStudent(u, requester));
        if (mentorMatch) {
          return applyActiveDelegation(mentorMatch, activeDelegations, requesterIdStr, usersById);
        }
      }

      const targetSector = normalizeSector(stepDef.department || requester.department || '');
      const sectorDesigMatch =
        targetSector &&
        desigMatches.find(
          (u) => normalizeSector(u.sector || u.department || '') === targetSector
        );

      return applyActiveDelegation(
        sectorDesigMatch || desigMatches[0],
        activeDelegations,
        requesterIdStr,
        usersById
      );
    }
  }

  // Prefer sector / department match for HOD / faculty / sector leads
  const targetSector = normalizeSector(stepDef.department || '');
  const sectorMatch =
    targetSector &&
    roleMatches.find((u) => normalizeSector(u.sector || u.department || '') === targetSector);

  const deptMatch =
    requester.department &&
    roleMatches.find(
      (u) => u.department?.toLowerCase() === requester.department.toLowerCase()
    );

  const candidate = sectorMatch || deptMatch || roleMatches[0] || null;
  if (!candidate) {
    throw new WorkflowError(
      `No eligible non-requester approver found for role '${stepDef.role}'`,
      422
    );
  }

  return applyActiveDelegation(candidate, activeDelegations, requesterIdStr, usersById);
};

/**
 * Pure chain builder returning step payloads ready for persistence.
 */
export const buildChainPayloads = ({
  requestDoc,
  requester,
  rule,
  users,
  activeDelegations,
  committees,
  now = new Date(),
}) => {
  const orderedDefs = [...(rule.chain || [])].sort((a, b) => a.order - b.order);

  return orderedDefs.map((stepDef, idx) => {
    const { approver, originalApprover } = resolveApproverForStep({
      stepDef,
      requester,
      users,
      activeDelegations,
      committees,
      details: requestDoc.details || {},
    });

    const slaHours = stepDef.slaHours || rule.slaHours || 48;
    const deadline = idx === 0 ? new Date(now.getTime() + slaHours * 3600 * 1000) : null;

    return {
      request: requestDoc._id,
      approver: approver._id,
      originalApprover: originalApprover ? originalApprover._id : null,
      approverRole: stepDef.role,
      stepLabel: stepDef.label || stepDef.role,
      order: idx + 1,
      decision: 'pending',
      deadline,
      escalated: false,
    };
  });
};

/**
 * Persist deterministic approval chain for a newly submitted Request.
 */
export const buildApprovalChainForRequest = async (requestDoc, requester) => {
  const now = new Date();
  const [rules, users, activeDelegations, committees] = await Promise.all([
    WorkflowRule.find({ isActive: true }).sort({ priority: 1 }),
    User.find({ isActive: true, role: { $ne: 'admin' } }).select(
      'name email role designation department sector assignedClass assignedStudents reportsTo committees isActive'
    ),
    Delegation.find({
      isActive: true,
      startAt: { $lte: now },
      endAt: { $gte: now },
    }),
    Committee.find({ isActive: true }),
  ]);

  const rule = matchWorkflowRule(
    requestDoc.type,
    {
      amount: requestDoc.amount,
      isSensitive: requestDoc.isSensitive,
      sector: requestDoc.sector,
      department: requestDoc.department,
      subType: requestDoc.subType,
    },
    rules.length > 0 ? rules : DEFAULT_WORKFLOW_RULES
  );

  const stepPayloads = buildChainPayloads({
    requestDoc,
    requester,
    rule,
    users,
    activeDelegations,
    committees,
    now,
  });

  const steps = await ApprovalStep.insertMany(stepPayloads);

  requestDoc.status = 'in_review';
  requestDoc.currentStepOrder = 1;
  requestDoc.deadline = steps[0]?.deadline || null;
  requestDoc.ruleSnapshot = {
    name: rule.name,
    type: rule.type,
    chain: rule.chain,
  };
  await requestDoc.save();

  return { rule, steps };
};

/**
 * Enforce human-only step decision invariants:
 * 1. Nobody can approve their own request (except explicit 'requester' confirmation step).
 * 2. Actor must be the step's assigned approver (or active delegate, or principal on escalated step).
 * 3. Only the active pending step at request.currentStepOrder can be decided.
 * 4. Rejection requires a non-empty reason.
 */
export const validateAndComputeDecision = ({
  requestDoc,
  stepDoc,
  allSteps,
  actor,
  decision,
  reason = '',
  activeDelegations = [],
  now = new Date(),
}) => {
  if (!['approved', 'rejected'].includes(decision)) {
    throw new WorkflowError("Decision must be 'approved' or 'rejected'", 400);
  }

  if (actor.role === 'admin') {
    throw new WorkflowError('System Admin has no approval power', 403);
  }

  const actorIdStr = toIdStr(actor._id);
  const requesterIdStr = toIdStr(requestDoc.requester);

  // Invariant 1: Nobody approves their own request
  if (stepDoc.approverRole !== 'requester' && actorIdStr === requesterIdStr) {
    throw new WorkflowError('Nobody can approve or reject their own request', 403);
  }

  if (!['in_review', 'escalated', 'submitted'].includes(requestDoc.status)) {
    throw new WorkflowError(`Request is already ${requestDoc.status}`, 400);
  }

  if (stepDoc.decision !== 'pending') {
    throw new WorkflowError(`Step ${stepDoc.order} has already been ${stepDoc.decision}`, 400);
  }

  if (stepDoc.order !== requestDoc.currentStepOrder) {
    throw new WorkflowError(
      `Step ${stepDoc.order} is not active; current active step is ${requestDoc.currentStepOrder}`,
      400
    );
  }

  // Invariant 2: Must be assigned approver, active delegate, or principal for escalated step
  const stepApproverIdStr = toIdStr(stepDoc.approver);
  const isAssignedApprover = actorIdStr === stepApproverIdStr;
  const isActiveDelegate = activeDelegations.some(
    (d) =>
      d.isActive &&
      toIdStr(d.delegator) === stepApproverIdStr &&
      toIdStr(d.delegate) === actorIdStr &&
      (!d.startAt || new Date(d.startAt) <= now) &&
      (!d.endAt || new Date(d.endAt) >= now)
  );
  const isEscalationHandler = stepDoc.escalated && actor.role === 'principal';

  if (!isAssignedApprover && !isActiveDelegate && !isEscalationHandler) {
    throw new WorkflowError('Forbidden: You are not the assigned approver for this step', 403);
  }

  // Invariant 3: Rejection requires mandatory reason
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (decision === 'rejected' && !cleanReason) {
    throw new WorkflowError('A reason is required when rejecting a request', 400);
  }

  const stepPatch = {
    decision,
    reason: cleanReason,
    decidedBy: actor._id,
    decidedAt: now,
  };

  if (decision === 'rejected') {
    return {
      stepPatch,
      requestPatch: {
        status: 'rejected',
      },
      nextStep: null,
      isFinalApproval: false,
    };
  }

  // Approved: advance to next step or complete approval chain
  const sortedSteps = [...allSteps].sort((a, b) => a.order - b.order);
  const nextStep = sortedSteps.find((s) => s.order === stepDoc.order + 1) || null;

  if (nextStep) {
    const slaHours =
      requestDoc.ruleSnapshot?.chain?.find((c) => c.order === nextStep.order)?.slaHours || 48;
    const nextDeadline = new Date(now.getTime() + slaHours * 3600 * 1000);

    return {
      stepPatch,
      requestPatch: {
        status: 'in_review',
        currentStepOrder: nextStep.order,
        deadline: nextDeadline,
        escalated: false,
      },
      nextStep,
      nextDeadline,
      isFinalApproval: false,
    };
  }

  return {
    stepPatch,
    requestPatch: {
      status: 'approved',
      deadline: null,
      escalated: false,
    },
    nextStep: null,
    isFinalApproval: true,
  };
};

/**
 * Process a human approval/rejection decision in MongoDB.
 */
export const decideApprovalStep = async ({ stepId, actor, decision, reason = '' }) => {
  const now = new Date();
  const stepDoc = await ApprovalStep.findById(stepId);
  if (!stepDoc) {
    throw new WorkflowError('Approval step not found', 404);
  }

  const [requestDoc, allSteps, activeDelegations] = await Promise.all([
    Request.findById(stepDoc.request),
    ApprovalStep.find({ request: stepDoc.request }).sort({ order: 1 }),
    Delegation.find({
      isActive: true,
      startAt: { $lte: now },
      endAt: { $gte: now },
    }),
  ]);

  if (!requestDoc) {
    throw new WorkflowError('Parent request not found', 404);
  }

  const outcome = validateAndComputeDecision({
    requestDoc,
    stepDoc,
    allSteps,
    actor,
    decision,
    reason,
    activeDelegations,
    now,
  });

  Object.assign(stepDoc, outcome.stepPatch);
  await stepDoc.save();

  Object.assign(requestDoc, outcome.requestPatch);
  await requestDoc.save();

  if (outcome.nextStep && outcome.nextDeadline) {
    await ApprovalStep.findByIdAndUpdate(outcome.nextStep._id, {
      deadline: outcome.nextDeadline,
    });
  }

  return {
    request: requestDoc,
    step: stepDoc,
    nextStep: outcome.nextStep,
    isFinalApproval: outcome.isFinalApproval,
  };
};

/**
 * Escalate overdue pending approval steps to supervisor or Principal.
 */
export const escalateOverdueApprovalSteps = async (now = new Date()) => {
  const overdueSteps = await ApprovalStep.find({
    decision: 'pending',
    escalated: false,
    deadline: { $ne: null, $lt: now },
  }).populate('request approver');

  if (overdueSteps.length === 0) return [];

  const principal = await User.findOne({ role: 'principal', isActive: true }).select(
    'name email role'
  );
  const escalatedResults = [];

  for (const step of overdueSteps) {
    const reqDoc = step.request;
    if (!reqDoc || !['in_review', 'escalated'].includes(reqDoc.status)) continue;
    if (step.order !== reqDoc.currentStepOrder) continue;

    step.escalated = true;

    let escalationUser = null;
    if (step.approver?.reportsTo) {
      const sup = await User.findById(step.approver.reportsTo).select('name email role isActive');
      if (sup && sup.isActive && sup.role !== 'admin' && toIdStr(sup._id) !== toIdStr(reqDoc.requester)) {
        escalationUser = sup;
      }
    }
    if (!escalationUser && principal && toIdStr(principal._id) !== toIdStr(reqDoc.requester)) {
      escalationUser = principal;
    }

    if (escalationUser && toIdStr(escalationUser._id) !== toIdStr(step.approver._id)) {
      if (!step.originalApprover) {
        step.originalApprover = step.approver._id;
      }
      step.approver = escalationUser._id;
    }

    await step.save();

    reqDoc.escalated = true;
    reqDoc.status = 'escalated';
    await reqDoc.save();

    await logAudit(
      null,
      'APPROVAL_STEP_ESCALATED',
      'Request',
      reqDoc._id,
      {
        requestId: reqDoc.requestId,
        stepOrder: step.order,
        stepLabel: step.stepLabel,
        escalatedTo: escalationUser?._id || step.approver?._id,
      },
      { citedClause: reqDoc.citedClause || '' }
    );

    const notifyTarget = escalationUser?._id || step.approver?._id;
    if (notifyTarget) {
      await notify(notifyTarget, {
        title: `Escalated Approval: ${reqDoc.requestId}`,
        message: `Request '${reqDoc.title}' missed its deadline at step '${step.stepLabel}' and has been escalated for action.`,
        type: 'system',
        link: `/requests/${reqDoc._id}`,
        sendEmailAlert: true,
      });
    }

    escalatedResults.push({ requestId: reqDoc.requestId, stepOrder: step.order });
  }

  return escalatedResults;
};
