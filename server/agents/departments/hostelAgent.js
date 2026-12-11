import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Hostel Department Agent
 * Handles hostel leave/outpass, room allocations, mess concerns, and hostel complaints.
 */
export const runHostelAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'hostelAgent',
      sector: 'hostel',
      supportedTypes: ['hostel_leave', 'hostel_complaint'],
      assessDomain: async ({ type, details = {}, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();

        if (type === 'hostel_leave') {
          if (!details.fromDate && !details.leaveDate) missingFields.push('fromDate');
          if (!details.toDate && !details.returnDate) missingFields.push('toDate');
          advisoryNotes.push('Hostel leave / outpass routes through Resident Warden to Chief Warden.');
        } else if (type === 'hostel_complaint') {
          if (!details.hostelBlock && !details.room && !details.location) missingFields.push('room');
          if (/mess|food|dining/i.test(lower)) enrichedDetails.hostelArea = 'mess';
          advisoryNotes.push('Hostel complaint routes from Hostel Supervisor to Chief Warden.');
        }

        return {
          missingFields,
          advisoryNotes,
          enrichedDetails,
          suggestedPriority: /medical|emergency|security/i.test(lower) ? 'high' : 'medium',
        };
      },
    },
    context,
    options
  );
