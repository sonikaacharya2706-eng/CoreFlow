import { REQUEST_TYPES } from '../models/Request.js';
import WorkflowRule from '../models/WorkflowRule.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { matchWorkflowRule } from '../workflows/approvalEngine.js';
import { classifyRequest } from './classifier.js';
import { retrieveMatchingPolicyClause } from './policy.js';
import { routeRequestWithWorkflowAgent } from './workflow.js';
import { redactPII, redactObjectPII } from './piiRedactor.js';

export { redactPII, redactObjectPII };

/**
 * Free-text Analysis Pipeline (Submit preview -> Classify -> Policy -> Preview Rule Chain)
 * Never mutates the database and obeys all PII / sensitive grievance bypass rules.
 */
export const analyzeRequestPreview = async (
  {
    rawText = '',
    title = '',
    type = '',
    details = {},
    amount = 0,
    isSensitive = false,
    sector = '',
    department = '',
    knownNames = [],
  },
  options = {}
) => {
  const classification = await classifyRequest(
    { rawText, title, type, details, amount, isSensitive, knownNames },
    { llmClient: options.llmClient, forceAiFailure: options.forceAiFailure }
  );

  const effectiveType =
    classification.suggestedType && REQUEST_TYPES.includes(classification.suggestedType)
      ? classification.suggestedType
      : type || 'general';
  const effectiveSensitive = Boolean(isSensitive || classification.isSensitive);
  const effectiveAmount = Number(amount || classification.extractedDetails?.amount || 0);

  const policyResult = await retrieveMatchingPolicyClause(
    {
      type: effectiveType,
      title,
      rawText: classification.redactedText || rawText,
      details: { ...(details || {}), ...(classification.extractedDetails || {}) },
      amount: effectiveAmount,
      isSensitive: effectiveSensitive,
    },
    { policiesOverride: options.policiesOverride, forceError: options.forcePolicyFailure }
  );

  let suggestedRule = null;
  try {
    const dbRules = await WorkflowRule.find({ isActive: true }).sort({ priority: 1 });
    suggestedRule = matchWorkflowRule(
      effectiveType,
      { amount: effectiveAmount, isSensitive: effectiveSensitive, sector, department },
      dbRules && dbRules.length > 0 ? dbRules : DEFAULT_WORKFLOW_RULES
    );
  } catch {
    suggestedRule = {
      name: 'Office Queue (Manual Assignment)',
      type: effectiveType,
      chain: [{ order: 1, role: 'office', label: 'Office queue', slaHours: 48 }],
    };
  }

  const requiresManualHandling = Boolean(
    classification.fallback || policyResult.fallback || !suggestedRule
  );

  return {
    classification,
    policy: policyResult,
    rulePreview: {
      ruleName: suggestedRule.name,
      type: suggestedRule.type,
      chain: suggestedRule.chain || [],
    },
    requiresManualHandling,
    bypassedExternalAI: Boolean(classification.bypassedExternalAI),
    redactionCount: classification.redactionCount || 0,
  };
};

/**
 * Orchestrator Agent (Section 10)
 * Pipeline: Submit -> Classify -> Retrieve policy -> Build deterministic approval chain -> Save results.
 * If orchestrator fails: Marks request for manual handling without dropping the submission.
 */
export const orchestrateRequestSubmission = async (
  {
    requestDoc,
    requester,
    rawText = '',
    userSelectedType = '',
    options = {},
  }
) => {
  const knownNames = [
    requester?.name,
    requestDoc?.details?.facultyCoordinatorName,
  ].filter(Boolean);

  try {
    if (options.forceOrchestratorError) {
      throw new Error('Orchestrator pipeline error');
    }

    // Step 1: Classify (PII redacted; sensitive grievances bypass external AI)
    const classification = await classifyRequest(
      {
        rawText,
        title: requestDoc.title,
        type: userSelectedType || requestDoc.type,
        details: requestDoc.details,
        amount: requestDoc.amount,
        isSensitive: requestDoc.isSensitive,
        knownNames,
      },
      { llmClient: options.llmClient, forceAiFailure: options.forceAiFailure }
    );

    if (classification.isSensitive && !requestDoc.isSensitive) {
      requestDoc.isSensitive = true;
      requestDoc.type = 'sensitive_grievance';
    } else if (!userSelectedType && REQUEST_TYPES.includes(classification.suggestedType)) {
      requestDoc.type = classification.suggestedType;
    }

    if (classification.risk) {
      requestDoc.risk = classification.risk;
    }

    if (classification.extractedDetails?.amount && (!requestDoc.amount || requestDoc.amount <= 0)) {
      requestDoc.amount = classification.extractedDetails.amount;
    }

    if (classification.extractedDetails) {
      requestDoc.details = {
        ...classification.extractedDetails,
        ...(requestDoc.details || {}),
      };
    }

    if (requestDoc.isSensitive) {
      requestDoc.assignedCommittee = 'grievance';
    }

    // Step 2: Policy Agent retrieves matching institutional policy clause
    const policyResult = await retrieveMatchingPolicyClause(
      {
        type: requestDoc.type,
        title: requestDoc.title,
        rawText: classification.redactedText || rawText,
        details: requestDoc.details,
        amount: requestDoc.amount,
        isSensitive: requestDoc.isSensitive,
      },
      { policiesOverride: options.policiesOverride, forceError: options.forcePolicyFailure }
    );

    requestDoc.citedClause = policyResult.citedClause || '';

    // Step 3: Workflow Agent builds deterministic approval chain (or falls back to Office queue)
    const workflowResult = await routeRequestWithWorkflowAgent(requestDoc, requester, {
      forceWorkflowError: options.forceWorkflowError,
    });

    const userOverrodeType =
      Boolean(userSelectedType) &&
      Boolean(classification.suggestedType) &&
      !classification.fallback &&
      userSelectedType !== classification.suggestedType;

    const requiresManualHandling = Boolean(
      classification.fallback || workflowResult.fallback
    );

    requestDoc.agentSuggestion = {
      pipelineStatus: requiresManualHandling ? 'manual_handling' : 'completed',
      requiresManualHandling,
      bypassedExternalAI: Boolean(classification.bypassedExternalAI),
      redactedInput: classification.redactedText || '',
      redactionCount: classification.redactionCount || 0,
      classification: {
        suggestedType: classification.suggestedType,
        confidence: classification.confidence,
        risk: classification.risk,
        missingFields: classification.missingFields || [],
        source: classification.source,
        fallback: classification.fallback,
        fallbackMessage: classification.fallbackMessage || '',
      },
      policy: {
        found: policyResult.found,
        clauseId: policyResult.clauseId || '',
        policyTitle: policyResult.policyTitle || '',
        citedClause: policyResult.citedClause || '',
        fallback: Boolean(policyResult.fallback),
      },
      workflow: {
        ruleName: workflowResult.rule?.name || '',
        fallback: Boolean(workflowResult.fallback),
        fallbackTarget: workflowResult.fallbackTarget || null,
        fallbackMessage: workflowResult.fallbackMessage || '',
      },
      userOverrodeType,
    };

    await requestDoc.save();

    return {
      rule: workflowResult.rule,
      steps: workflowResult.steps,
      classification,
      policy: policyResult,
      workflowFallback: Boolean(workflowResult.fallback),
      requiresManualHandling,
      userOverrodeType,
    };
  } catch (err) {
    // Section 10 Orchestrator Fallback: "Marks it for manual handling"
    requestDoc.agentSuggestion = {
      pipelineStatus: 'manual_handling',
      requiresManualHandling: true,
      bypassedExternalAI: Boolean(requestDoc.isSensitive),
      error: err.message,
      fallbackMessage: 'Orchestrator failed; marked for manual handling.',
    };
    await requestDoc.save();

    return {
      rule: requestDoc.ruleSnapshot || { name: 'Manual Handling Required', type: requestDoc.type, chain: [] },
      steps: [],
      classification: { fallback: true, fallbackMessage: err.message },
      policy: { found: false, citedClause: 'No matching policy clause was found.' },
      workflowFallback: true,
      requiresManualHandling: true,
      userOverrodeType: false,
    };
  }
};
