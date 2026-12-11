import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Maintenance Department Agent
 * Handles classroom/lab electrical, plumbing, HVAC, network, and civil repair routing.
 */
export const runMaintenanceAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'maintenanceAgent',
      sector: 'maintenance',
      supportedTypes: ['maintenance'],
      assessDomain: async ({ details = {}, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();

        if (!details.location && !details.building && !details.room) {
          missingFields.push('location');
        }

        if (/electric|short circuit|spark|power/i.test(lower)) enrichedDetails.trade = 'electrical';
        else if (/plumb|leak|water|pipe|washroom/i.test(lower)) enrichedDetails.trade = 'plumbing';
        else if (/wifi|internet|projector|network/i.test(lower)) enrichedDetails.trade = 'av_it';

        const isUrgent = /\b(short circuit|spark|flooding|burst pipe|fire|shock)\b/i.test(lower);
        advisoryNotes.push(
          'Maintenance routes through Supervisor/Office -> Maintenance Staff/Manager -> Requester closure confirmation.'
        );

        return {
          missingFields,
          advisoryNotes,
          enrichedDetails,
          suggestedPriority: isUrgent ? 'critical' : 'medium',
        };
      },
    },
    context,
    options
  );
