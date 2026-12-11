import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Library Department Agent
 * Handles book reservations/acquisition requests, overdue/fine advisories, and library procurement.
 */
export const runLibraryAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'libraryAgent',
      sector: 'library',
      supportedTypes: ['library_book', 'purchase'],
      assessDomain: async ({ type, details = {}, amount = 0, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();

        if (type === 'library_book') {
          if (!details.bookTitle && !details.isbn && !details.title) missingFields.push('bookTitle');
          if (/overdue|fine|penalty|renewal/i.test(lower)) {
            enrichedDetails.checkOverdueOrFine = true;
            advisoryNotes.push('Overdue/fine check flagged for Library Assistant before Chief Librarian approval.');
          } else {
            advisoryNotes.push('Book request routes from Library Assistant to Chief Librarian.');
          }
        } else if (type === 'purchase') {
          if (!amount || Number(amount) <= 0) missingFields.push('amount');
          enrichedDetails.procurementSector = 'library';
          advisoryNotes.push('Library acquisition routed via Library Assistant -> Chief Librarian -> Office.');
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
