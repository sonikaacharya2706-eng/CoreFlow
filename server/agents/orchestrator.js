import { REQUEST_TYPES } from '../models/Request.js';
import WorkflowRule from '../models/WorkflowRule.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { matchWorkflowRule } from '../workflows/approvalEngine.js';
import { classifyRequest } from './classifier.js';
import { retrieveMatchingPolicyClause } from './policy.js';
import { routeRequestWithWorkflowAgent } from './workflow.js';
import { buildDeadlineMonitorState } from './monitor.js';
import { redactPII, redactObjectPII } from './piiRedactor.js';
import {
  dispatchDepartmentAgent,
  identifyTargetDepartment,
} from './departments/index.js';
import { normalizeSector } from '../../client/src/app/permissions.js';
import { emitToUsers } from '../services/socket.js';
import { logAudit } from '../middleware/audit.js';

export { redactPII, redactObjectPII, identifyTargetDepartment };

/**
 * Step 1 helper: Normalize raw submission/preview inputs without side effects.
 */
export const normalizeCoordinatorInput = (input = {}) => {
  const {
    rawText = '',
    title = '',
    type = '',
    details = {},
    amount = 0,
    isSensitive = false,
    sector = '',
    department = '',
    knownNames = [],
  } = input;

  const trimmedRaw = typeof rawText === 'string' ? rawText.trim() : '';
  const trimmedTitle = typeof title === 'string' ? title.trim() : '';
  const cleanType = type && type !== 'auto' ? String(type).trim() : '';
  const numericAmount = Number(amount || details?.amount || 0);
  const normalizedSector = normalizeSector(sector || department);

  return {
    rawText: trimmedRaw,
    title: trimmedTitle || trimmedRaw.slice(0, 120),
    type: cleanType,
    details: details && typeof details === 'object' ? { ...details } : {},
    amount: Number.isNaN(numericAmount) ? 0 : Math.max(0, numericAmount),
    isSensitive: Boolean(isSensitive) || cleanType === 'sensitive_grievance',
    department: typeof department === 'string' ? department.trim() : '',
    sector: normalizedSector,
    knownNames: Array.isArray(knownNames) ? knownNames.filter(Boolean) : [],
  };
};

/**
 * Preview Pipeline (Normalize -> Redact PII -> Classify -> Department Agent -> Policy -> Deterministic Rule Chain)
 * Never mutates DB or grants approval power.
 */
export const analyzeRequestPreview = async (input = {}, options = {}) => {
  const normalized = normalizeCoordinatorInput(input);

  const classification = await classifyRequest(
    {
      rawText: normalized.rawText,
      title: normalized.title,
      type: normalized.type,
      details: normalized.details,
      amount: normalized.amount,
      isSensitive: normalized.isSensitive,
      knownNames: normalized.knownNames,
    },
    { llmClient: options.llmClient, forceAiFailure: options.forceAiFailure }
  );

  const effectiveType =
    classification.suggestedType && REQUEST_TYPES.includes(classification.suggestedType)
      ? classification.suggestedType
      : normalized.type || 'general';
  const effectiveSensitive = Boolean(normalized.isSensitive || classification.isSensitive);
  const effectiveAmount = Number(normalized.amount || classification.extractedDetails?.amount || 0);
  const targetSector = identifyTargetDepartment({
    type: effectiveType,
    sector: normalized.sector,
    department: normalized.department,
  });

  const mergedDetails = {
    ...normalized.details,
    ...(classification.extractedDetails || {}),
  };

  // Delegate to specialized Department Agent (advisory only; isolated on sensitive grievances)
  const departmentAgent = await dispatchDepartmentAgent(
    {
      type: effectiveType,
      targetSector,
      sector: targetSector,
      department: normalized.department,
      title: normalized.title,
      rawText: normalized.rawText,
      redactedText: classification.redactedText || normalized.rawText,
      details: mergedDetails,
      amount: effectiveAmount,
      isSensitive: effectiveSensitive,
      risk: classification.risk,
    },
    {
      forceDepartmentError: options.forceDepartmentError,
      forceErrorTarget: options.forceErrorTarget,
    }
  );

  const policyResult = await retrieveMatchingPolicyClause(
    {
      type: effectiveType,
      title: normalized.title,
      rawText: classification.redactedText || normalized.rawText,
      details: { ...mergedDetails, ...(departmentAgent.enrichedDetails || {}) },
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
      {
        amount: effectiveAmount,
        isSensitive: effectiveSensitive,
        sector: targetSector,
        department: normalized.department,
      },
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
    classification.fallback ||
      departmentAgent.fallback ||
      policyResult.fallback ||
      !suggestedRule
  );

  return {
    targetSector,
    classification,
    departmentAgent,
    policy: policyResult,
    rulePreview: {
      ruleName: suggestedRule.name,
      type: suggestedRule.type,
      chain: suggestedRule.chain || [],
    },
    requiresManualHandling,
    bypassedExternalAI: Boolean(classification.bypassedExternalAI || departmentAgent.bypassedExternalAI),
    redactionCount: classification.redactionCount || 0,
  };
};

/**
 * Central Coordinator Agent (orchestrator.js)
 * Coordinates: Normalize -> PII Redact -> Classifier -> Department Agent -> Policy ->
 * Deterministic Workflow -> Monitor Deadline Watch -> Scoped Socket Emit -> Audit Trail.
 * Guaranteed safe fallback & strict human-only approval invariant.
 */
export const orchestrateRequestSubmission = async ({
  requestDoc,
  requester,
  rawText = '',
  userSelectedType = '',
  auditReq = null,
  options = {},
}) => {
  const knownNames = [
    requester?.name,
    requestDoc?.details?.facultyCoordinatorName,
  ].filter(Boolean);

  try {
    if (options.forceOrchestratorError) {
      throw new Error('Orchestrator pipeline error');
    }

    const normalized = normalizeCoordinatorInput({
      rawText,
      title: requestDoc.title,
      type: userSelectedType || requestDoc.type,
      details: requestDoc.details,
      amount: requestDoc.amount,
      isSensitive: requestDoc.isSensitive,
      sector: requestDoc.sector,
      department: requestDoc.department,
      knownNames,
    });

    // Step 1: Classifier Agent (PII redacted before any external AI; sensitive bypasses external AI)
    const classification = await classifyRequest(
      {
        rawText: normalized.rawText,
        title: normalized.title,
        type: userSelectedType || requestDoc.type,
        details: normalized.details,
        amount: normalized.amount,
        isSensitive: normalized.isSensitive,
        knownNames: normalized.knownNames,
      },
      { llmClient: options.llmClient, forceAiFailure: options.forceAiFailure }
    );

    if (classification.isSensitive && !requestDoc.isSensitive) {
      requestDoc.isSensitive = true;
      requestDoc.type = 'sensitive_grievance';
    } else if (!userSelectedType && REQUEST_TYPES.includes(classification.suggestedType)) {
      requestDoc.type = classification.suggestedType;
    }

    if (classification.extractedDetails?.amount && (!requestDoc.amount || requestDoc.amount <= 0)) {
      requestDoc.amount = classification.extractedDetails.amount;
    }

    // Step 2: Identify target department & invoke matching Department Agent (advisory only)
    const targetSector = identifyTargetDepartment({
      type: requestDoc.type,
      sector: requestDoc.sector,
      department: requestDoc.department || normalized.department,
    });
    if (!requestDoc.sector || requestDoc.sector !== targetSector) {
      requestDoc.sector = targetSector;
    }

    const departmentAgent = await dispatchDepartmentAgent(
      {
        type: requestDoc.type,
        targetSector,
        sector: targetSector,
        department: requestDoc.department,
        title: requestDoc.title,
        rawText: normalized.rawText,
        redactedText: classification.redactedText || normalized.rawText,
        details: { ...(classification.extractedDetails || {}), ...(requestDoc.details || {}) },
        amount: requestDoc.amount,
        isSensitive: requestDoc.isSensitive,
        risk: classification.risk || requestDoc.risk,
        requester,
      },
      {
        forceDepartmentError: options.forceDepartmentError,
        forceErrorTarget: options.forceErrorTarget,
      }
    );

    // Apply advisory enrichments (never override human security/approval boundaries)
    if (classification.risk) {
      requestDoc.risk = classification.risk;
    } else if (departmentAgent.suggestedPriority && requestDoc.risk === 'low') {
      requestDoc.risk = departmentAgent.suggestedPriority;
    }

    const mergedMissingFields = [
      ...new Set([
        ...(classification.missingFields || []),
        ...(departmentAgent.missingFields || []),
      ]),
    ];

    requestDoc.details = {
      ...(classification.extractedDetails || {}),
      ...(departmentAgent.enrichedDetails || {}),
      ...(requestDoc.details || {}),
    };

    if (requestDoc.isSensitive) {
      requestDoc.assignedCommittee = 'grievance';
    }

    // Step 3: Policy Agent retrieves matching institutional policy clause
    const policyResult = await retrieveMatchingPolicyClause(
      {
        type: requestDoc.type,
        title: requestDoc.title,
        rawText: classification.redactedText || normalized.rawText,
        details: requestDoc.details,
        amount: requestDoc.amount,
        isSensitive: requestDoc.isSensitive,
      },
      { policiesOverride: options.policiesOverride, forceError: options.forcePolicyFailure }
    );

    requestDoc.citedClause = policyResult.citedClause || '';

    // Step 4: Deterministic Workflow Agent assigns human approval chain (or Office queue fallback)
    const workflowResult = await routeRequestWithWorkflowAgent(requestDoc, requester, {
      forceWorkflowError: options.forceWorkflowError,
    });

    // Step 5: Monitor Agent deadline tracking metadata
    const monitorState = buildDeadlineMonitorState(requestDoc, workflowResult.steps);

    const userOverrodeType =
      Boolean(userSelectedType) &&
      Boolean(classification.suggestedType) &&
      !classification.fallback &&
      userSelectedType !== classification.suggestedType;

    const requiresManualHandling = Boolean(
      classification.fallback ||
        departmentAgent.fallback ||
        workflowResult.fallback
    );

    requestDoc.agentSuggestion = {
      pipelineStatus: requiresManualHandling ? 'manual_handling' : 'completed',
      requiresManualHandling,
      bypassedExternalAI: Boolean(classification.bypassedExternalAI || departmentAgent.bypassedExternalAI),
      redactedInput: classification.redactedText || '',
      redactionCount: classification.redactionCount || 0,
      targetSector,
      classification: {
        suggestedType: classification.suggestedType,
        confidence: classification.confidence,
        risk: classification.risk,
        missingFields: mergedMissingFields,
        source: classification.source,
        fallback: classification.fallback,
        fallbackMessage: classification.fallbackMessage || '',
      },
      departmentAgent: {
        agentName: departmentAgent.agentName,
        sector: departmentAgent.sector,
        handled: departmentAgent.handled,
        fallback: Boolean(departmentAgent.fallback),
        advisoryNotes: departmentAgent.advisoryNotes || [],
        missingFields: departmentAgent.missingFields || [],
        canApprove: false,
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
      monitor: monitorState,
      userOverrodeType,
    };

    await requestDoc.save();

    // Scoped real-time event ONLY to requester and first assigned human approver
    const involvedIds = [
      requester?._id || requestDoc.requester,
      workflowResult.steps?.[0]?.approver,
    ].filter(Boolean);
    emitToUsers(involvedIds, 'request:submitted', {
      requestId: requestDoc.requestId,
      type: requestDoc.type,
      targetSector,
      status: requestDoc.status,
    });

    // Optional direct coordinator audit logging when called outside requestController HTTP handler
    if (auditReq) {
      await logAudit(
        auditReq,
        'REQUEST_COORDINATED',
        'Request',
        requestDoc._id,
        {
          requestId: requestDoc.requestId,
          targetSector,
          departmentAgent: departmentAgent.agentName,
          ruleName: workflowResult.rule?.name || '',
        },
        {
          agentSuggestion: requestDoc.agentSuggestion,
          citedClause: requestDoc.citedClause,
        }
      );
    }

    return {
      targetSector,
      rule: workflowResult.rule,
      steps: workflowResult.steps,
      classification,
      departmentAgent,
      policy: policyResult,
      monitorState,
      workflowFallback: Boolean(workflowResult.fallback),
      requiresManualHandling,
      userOverrodeType,
    };
  } catch (err) {
    // Coordinator Fallback: Marks request for manual handling without dropping submission or auto-approving
    requestDoc.agentSuggestion = {
      pipelineStatus: 'manual_handling',
      requiresManualHandling: true,
      bypassedExternalAI: Boolean(requestDoc.isSensitive),
      error: err.message,
      fallbackMessage: 'Orchestrator failed; marked for manual handling.',
    };
    await requestDoc.save();

    return {
      targetSector: identifyTargetDepartment({
        type: requestDoc.type,
        sector: requestDoc.sector,
        department: requestDoc.department,
      }),
      rule: requestDoc.ruleSnapshot || { name: 'Manual Handling Required', type: requestDoc.type, chain: [] },
      steps: [],
      classification: { fallback: true, fallbackMessage: err.message },
      departmentAgent: { fallback: true, handled: false, canApprove: false },
      policy: { found: false, citedClause: 'No matching policy clause was found.' },
      monitorState: { watchStatus: 'manual_fallback' },
      workflowFallback: true,
      requiresManualHandling: true,
      userOverrodeType: false,
    };
  }
};

export const runCoordinatorPipeline = orchestrateRequestSubmission;
