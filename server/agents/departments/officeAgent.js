import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Office / Administration Department Agent
 * Handles bonafide/study certificates, ID cards, student records, and fee/admin routing.
 */
export const runOfficeAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'officeAgent',
      sector: 'office',
      supportedTypes: ['certificate_request', 'purchase', 'general'],
      assessDomain: async ({ type, details = {}, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();

        if (type === 'certificate_request') {
          if (!details.certificateType) {
            if (/bonafide/i.test(lower)) enrichedDetails.certificateType = 'bonafide';
            else if (/transfer|tc\b/i.test(lower)) enrichedDetails.certificateType = 'transfer_certificate';
            else if (/transcript/i.test(lower)) enrichedDetails.certificateType = 'transcript';
            else missingFields.push('certificateType');
          }
          advisoryNotes.push('Certificate issuance routes from Office Assistant to Registrar / Administrative Officer.');
        } else {
          advisoryNotes.push('Administrative office queue verification applied.');
        }

        return {
          missingFields,
          advisoryNotes,
          enrichedDetails,
          suggestedPriority: 'low',
        };
      },
    },
    context,
    options
  );
