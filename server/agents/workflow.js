import ApprovalStep from '../models/ApprovalStep.js';
import User from '../models/User.js';
import { buildApprovalChainForRequest, WorkflowError } from '../workflows/approvalEngine.js';

/**
 * Workflow Agent (Section 10)
 * Job: Applies deterministic WorkflowRule chains and assigns human approvers (never AI).
 * If it fails: Sends the request to the Office queue.
 */
export const routeRequestWithWorkflowAgent = async (requestDoc, requester, options = {}) => {
  try {
    if (options.forceWorkflowError) {
      throw new WorkflowError('Workflow engine failure triggered', 500);
    }

    const result = await buildApprovalChainForRequest(requestDoc, requester);
    return {
      ...result,
      fallback: false,
      fallbackTarget: null,
      fallbackMessage: '',
    };
  } catch (err) {
    // Section 10 Fallback: "Sends to the office queue"
    const requesterIdStr = requester?._id?.toString();
    let officeUser = await User.findOne({
      role: 'office',
      isActive: true,
      ...(requesterIdStr ? { _id: { $ne: requester._id } } : {}),
    }).select('name email role designation department');

    if (!officeUser) {
      // Secondary fallback: Principal or Dean non-admin reviewer if no office user exists
      officeUser = await User.findOne({
        role: { $in: ['principal', 'dean', 'hod'] },
        isActive: true,
        ...(requesterIdStr ? { _id: { $ne: requester._id } } : {}),
      }).select('name email role designation department');
    }

    if (!officeUser) {
      throw new WorkflowError(
        `Workflow routing failed (${err.message}) and no Office queue handler is available`,
        422
      );
    }

    const now = new Date();
    const deadline = new Date(now.getTime() + 48 * 3600 * 1000);
    const fallbackChain = [
      { order: 1, role: officeUser.role, label: 'Office queue', slaHours: 48 },
    ];

    const fallbackSteps = await ApprovalStep.insertMany([
      {
        request: requestDoc._id,
        approver: officeUser._id,
        originalApprover: null,
        approverRole: officeUser.role,
        stepLabel: 'Office queue (Fallback)',
        order: 1,
        decision: 'pending',
        deadline,
        escalated: false,
      },
    ]);

    requestDoc.status = 'in_review';
    requestDoc.currentStepOrder = 1;
    requestDoc.deadline = deadline;
    requestDoc.ruleSnapshot = {
      name: 'Office Queue Fallback',
      type: requestDoc.type,
      chain: fallbackChain,
    };
    await requestDoc.save();

    return {
      rule: requestDoc.ruleSnapshot,
      steps: fallbackSteps,
      fallback: true,
      fallbackTarget: 'office_queue',
      fallbackMessage: `Deterministic routing fallback (${err.message}): Sent to Office queue.`,
    };
  }
};
