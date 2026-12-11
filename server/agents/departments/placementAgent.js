import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Placement Department Agent
 * Handles internships, campus recruitment drives, eligibility verification, and TPO routing.
 */
export const runPlacementAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'placementAgent',
      sector: 'placement',
      supportedTypes: ['placement_activity'],
      assessDomain: async ({ details = {}, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();

        if (!details.companyName && !details.organization) missingFields.push('companyName');
        if (!details.driveDate && !details.eventDate) missingFields.push('driveDate');
        if (/intern/i.test(lower)) enrichedDetails.activityMode = 'internship';
        else enrichedDetails.activityMode = details.activityMode || 'campus_drive';

        advisoryNotes.push('Placement activities route from Placement Coordinator to TPO.');

        return {
          missingFields,
          advisoryNotes,
          enrichedDetails,
          suggestedPriority: 'medium',
        };
      },
    },
    context,
    options
  );
