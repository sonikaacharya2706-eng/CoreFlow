import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Canteen Department Agent
 * Handles menu updates, pre-orders, ingredient/stock purchases, and hygiene complaints.
 */
export const runCanteenAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'canteenAgent',
      sector: 'canteen',
      supportedTypes: ['canteen_complaint', 'purchase'],
      assessDomain: async ({ type, details = {}, amount = 0, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();

        if (type === 'canteen_complaint') {
          if (/hygiene|spoil|sick|contamination|pest/i.test(lower)) {
            enrichedDetails.category = 'food_safety';
            advisoryNotes.push('Food safety alert flagged; escalate review to Canteen Supervisor & Canteen Manager.');
          } else {
            enrichedDetails.category = details.category || 'service_quality';
            advisoryNotes.push('Canteen complaint routes from Canteen Supervisor to Canteen Manager.');
          }
        } else if (type === 'purchase') {
          if (!amount || Number(amount) <= 0) missingFields.push('amount');
          enrichedDetails.procurementSector = 'canteen';
          advisoryNotes.push('Canteen stock/ingredient purchase routed via Canteen Supervisor -> Canteen Manager -> Office.');
        }

        return {
          missingFields,
          advisoryNotes,
          enrichedDetails,
          suggestedPriority: /hygiene|spoil|sick|contamination/i.test(lower) ? 'high' : 'medium',
        };
      },
    },
    context,
    options
  );
