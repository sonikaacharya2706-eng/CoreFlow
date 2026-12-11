/**
 * Shared Base Runner for Specialized Department Agents (Human-in-the-Loop)
 * Department agents ONLY read, classify sub-domain metadata, detect missing fields,
 * and suggest routing hints. They NEVER approve or reject requests.
 */

export const runDepartmentAgent = async (config, context = {}, options = {}) => {
  const {
    agentName,
    sector,
    supportedTypes = [],
    assessDomain = null,
  } = config;

  try {
    if (options.forceDepartmentError || options.forceErrorTarget === sector) {
      throw new Error(`${agentName} unavailable`);
    }

    // Sensitive grievances never expose content to external AI or broad sector queues
    if (context.isSensitive || context.type === 'sensitive_grievance') {
      return {
        agentName,
        sector,
        handled: true,
        fallback: false,
        requiresManualHandling: false,
        bypassedExternalAI: true,
        canApprove: false,
        autoApproved: false,
        advisoryNotes: ['Sensitive grievance isolated from external AI; routed strictly to Grievance Committee.'],
        missingFields: [],
        enrichedDetails: {},
        suggestedPriority: 'high',
      };
    }

    const baseAssessment =
      typeof assessDomain === 'function' ? await assessDomain(context) : {};

    const missingFields = Array.isArray(baseAssessment.missingFields)
      ? [...new Set(baseAssessment.missingFields)]
      : [];
    const uncertain = Boolean(baseAssessment.uncertain);

    return {
      agentName,
      sector,
      supportedTypes,
      handled: !uncertain,
      fallback: uncertain,
      requiresManualHandling: uncertain,
      bypassedExternalAI: false,
      canApprove: false,
      autoApproved: false,
      advisoryNotes: baseAssessment.advisoryNotes || [],
      missingFields,
      enrichedDetails: baseAssessment.enrichedDetails || {},
      suggestedPriority: baseAssessment.suggestedPriority || context.risk || 'low',
      suggestedSubType: baseAssessment.suggestedSubType || '',
      requiresHumanApproval: true,
    };
  } catch (error) {
    return {
      agentName,
      sector,
      handled: false,
      fallback: true,
      requiresManualHandling: true,
      bypassedExternalAI: Boolean(context.isSensitive),
      canApprove: false,
      autoApproved: false,
      advisoryNotes: [
        `${agentName} degraded gracefully (${error.message}); falling back to deterministic rules/manual handling.`,
      ],
      missingFields: [],
      enrichedDetails: {},
      suggestedPriority: context.risk || 'low',
      error: error.message,
    };
  }
};
