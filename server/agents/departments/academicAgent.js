import { runDepartmentAgent } from './baseDepartmentAgent.js';

/**
 * Education / Academic Department Agent
 * Handles classes, attendance corrections, student events, and academic/mentor grievances.
 */
export const runAcademicAgent = (context = {}, options = {}) =>
  runDepartmentAgent(
    {
      agentName: 'academicAgent',
      sector: 'education',
      supportedTypes: [
        'student_event',
        'attendance_correction',
        'academic_grievance',
        'student_grievance',
        'room_booking',
      ],
      assessDomain: async ({ type, details = {}, redactedText = '' }) => {
        const missingFields = [];
        const advisoryNotes = [];
        const enrichedDetails = {};
        const lower = (redactedText || '').toLowerCase();

        if (type === 'student_event') {
          if (!details.venue && !details.classroomId) missingFields.push('venue');
          if (!details.eventDate) missingFields.push('eventDate');
          if (!details.facultyCoordinatorId) missingFields.push('facultyCoordinatorId');
          advisoryNotes.push('Academic routing: CA / Faculty Coordinator -> HOD -> Principal.');
        } else if (type === 'attendance_correction') {
          if (!details.date && !details.sessionDate) missingFields.push('sessionDate');
          if (!details.subject && !details.courseCode) missingFields.push('subject');
          advisoryNotes.push('Attendance correction routes from Class Advisor (CA) to HOD.');
        } else if (type === 'student_grievance' || type === 'academic_grievance') {
          advisoryNotes.push('Academic/student grievance routes to Teacher Guardian (TG) / HOD / Dean.');
          if (/exam|revaluation|marks/i.test(lower)) {
            enrichedDetails.academicArea = 'examination';
          }
        }

        return {
          missingFields,
          advisoryNotes,
          enrichedDetails,
          suggestedPriority: details.capacity > 150 ? 'medium' : 'low',
        };
      },
    },
    context,
    options
  );
