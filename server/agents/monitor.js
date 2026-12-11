import ApprovalStep from '../models/ApprovalStep.js';
import { escalateOverdueApprovalSteps } from '../workflows/approvalEngine.js';
import { notify } from '../services/notificationService.js';

/**
 * Retrieve currently overdue pending approval steps so the overdue list remains visible
 * even if automated reminder or escalation jobs fail (Section 10).
 */
export const getOverdueRequestsList = async (now = new Date()) => {
  const overdueSteps = await ApprovalStep.find({
    decision: 'pending',
    deadline: { $ne: null, $lt: now },
  })
    .populate({
      path: 'request',
      populate: { path: 'requester', select: 'name email role designation department' },
    })
    .populate('approver', 'name email role designation')
    .sort({ deadline: 1 });

  return overdueSteps.filter(
    (s) =>
      s.request &&
      ['in_review', 'escalated'].includes(s.request.status) &&
      s.order === s.request.currentStepOrder
  );
};

/**
 * Monitor Agent (Section 10)
 * Job: Reminds approvers approaching SLA deadline and escalates overdue steps using the deadline job.
 * If it fails: Overdue list stays visible.
 */
export const runMonitorJob = async (options = {}) => {
  const now = options.now ? new Date(options.now) : new Date();
  const reminderWindowHours = Number(options.reminderWindowHours || 6);

  let remindersSent = 0;
  let escalatedCount = 0;
  let fallback = false;
  let errorMessage = '';

  try {
    if (options.forceMonitorError) {
      throw new Error('Monitor reminder/escalation service failure');
    }

    // 1. Escalate steps past their deadline
    const escalated = await escalateOverdueApprovalSteps(now);
    escalatedCount = Array.isArray(escalated) ? escalated.length : 0;

    // 2. Remind active steps nearing deadline (within reminderWindowHours)
    const reminderCutoff = new Date(now.getTime() + reminderWindowHours * 3600 * 1000);
    const soonDueSteps = await ApprovalStep.find({
      decision: 'pending',
      escalated: false,
      deadline: { $gt: now, $lte: reminderCutoff },
    }).populate('request');

    for (const step of soonDueSteps) {
      const reqDoc = step.request;
      if (!reqDoc || reqDoc.status !== 'in_review' || step.order !== reqDoc.currentStepOrder) {
        continue;
      }
      if (step.approver) {
        await notify(step.approver, {
          title: `SLA Reminder: ${reqDoc.requestId}`,
          message: `Approval step '${step.stepLabel}' for '${reqDoc.title}' is due within ${reminderWindowHours} hours.`,
          type: 'system',
          link: `/requests/${reqDoc._id}`,
        });
        remindersSent += 1;
      }
    }
  } catch (err) {
    fallback = true;
    errorMessage = err.message;
    console.error('[Monitor Agent Warning]:', err.message);
  }

  // Always keep the overdue list visible even when notification/escalation failed
  let overdueList = [];
  try {
    overdueList = await getOverdueRequestsList(now);
  } catch (listErr) {
    console.error('[Monitor Agent List Error]:', listErr.message);
  }

  return {
    overdueList,
    remindersSent,
    escalatedCount,
    fallback,
    ...(errorMessage ? { error: errorMessage } : {}),
  };
};

/**
 * Compute initial deadline watch state for a freshly routed request (Coordinator -> Monitor handoff).
 */
export const buildDeadlineMonitorState = (requestDoc, steps = []) => {
  const firstStep = (steps || []).find((s) => s.order === 1) || steps[0] || null;
  const deadline = firstStep?.deadline || requestDoc?.deadline || null;

  return {
    watchStatus: deadline ? 'scheduled' : 'unscheduled',
    activeStepOrder: requestDoc?.currentStepOrder || 1,
    activeStepLabel: firstStep?.stepLabel || '',
    deadlineAt: deadline,
    slaCronIntervalMinutes: 15,
  };
};
