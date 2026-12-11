import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Security Department Agent
 * Handles visitor passes, gate entry approvals, incident/SOS alerts, and lost-item handovers.
 */
export const runSecurityAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'securityAgent',
      sector: 'security',
      supportedTypes: ['visitor_entry', 'lost_item_claim'],
      assessDomain: async ({ type, details = {}, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();
        const isEmergency = /\b(sos|emergency|intruder|trespass|theft|threat|fire)\b/i.test(lower);

        if (type === 'visitor_entry') {
          if (!details.visitorName && !details.name) missingFields.push('visitorName');
          if (!details.idProofType) missingFields.push('idProofType');
          advisoryNotes.push('Gate entry requires Gate Security screening and Security In-charge clearance.');
        } else if (type === 'lost_item_claim') {
          if (!details.proofDescription && !details.description) missingFields.push('proofDescription');
          advisoryNotes.push('Ownership verification routed to Campus Security.');
        }

        if (isEmergency) {
          enrichedDetails.sosFlagged = true;
          advisoryNotes.push('Urgent security/SOS keywords detected; marked high priority for Security In-charge.');
        }

        return {
          missingFields,
          advisoryNotes,
          enrichedDetails,
          suggestedPriority: isEmergency ? 'critical' : 'medium',
        };
      },
    },
    context,
    options
  );
