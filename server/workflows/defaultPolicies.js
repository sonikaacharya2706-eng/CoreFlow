/**
 * Default Institutional Policies & Clauses (Section 9 & Section 10)
 * Used to seed the Policy collection and provide deterministic fallback clauses.
 */

export const DEFAULT_POLICIES = [
  {
    title: 'Student Events & Campus Gathering Policy',
    category: 'events',
    version: '2026.1',
    isActive: true,
    document:
      'All student-organized academic, technical, cultural, and sports events must be endorsed by a Faculty Coordinator, approved by the HOD, and sanctioned by the Principal prior to booking campus auditoriums or inviting external guests.',
    clauses: [
      {
        clauseId: 'POL-EVT-01',
        title: 'Student Event Three-Tier Authorization',
        text: 'Student-led campus events require Faculty Coordinator endorsement, HOD review, and Principal sanction at least 3 days before the event date.',
        tags: ['event', 'hackathon', 'workshop', 'seminar', 'cultural', 'auditorium', 'fest', 'club', 'guest lecture'],
        requestTypes: ['student_event'],
      },
      {
        clauseId: 'POL-EVT-02',
        title: 'Auditorium & Capacity Safety Clause',
        text: 'Events exceeding 100 attendees must declare venue capacity, start/end schedule, and faculty supervision details before room allocation.',
        tags: ['capacity', 'auditorium', 'venue', 'crowd', 'safety'],
        requestTypes: ['student_event', 'room_booking'],
      },
    ],
  },
  {
    title: 'Institutional Procurement & Purchase Policy',
    category: 'finance',
    version: '2026.1',
    isActive: true,
    document:
      'Departmental purchases follow tiered authorization based on expenditure value: up to ₹25,000 (Faculty → HOD → Office verification), ₹25,001–₹100,000 (includes Principal), and above ₹100,000 (requires Managing Trust approval).',
    clauses: [
      {
        clauseId: 'POL-PUR-01',
        title: 'Departmental Purchase Limit (Up to ₹25,000)',
        text: 'Purchases up to ₹25,000 fall within department delegation and require Faculty request, HOD endorsement, and Office verification.',
        tags: ['purchase', 'procurement', 'equipment', 'supplies', 'vendor', 'department limit'],
        requestTypes: ['purchase'],
      },
      {
        clauseId: 'POL-PUR-02',
        title: 'Mid-Tier Institutional Purchase (₹25,001–₹100,000)',
        text: 'Capital or consumable purchases exceeding ₹25,000 and up to ₹100,000 require Office financial check and Principal approval.',
        tags: ['purchase', 'above limit', 'principal', 'equipment', 'lab'],
        requestTypes: ['purchase'],
      },
      {
        clauseId: 'POL-PUR-03',
        title: 'High-Value Capital Expenditure (Above ₹100,000)',
        text: 'High-value purchases exceeding ₹100,000 require multi-stage scrutiny culminating in Managing Trust sanction.',
        tags: ['high-value', 'trust', 'management', 'capital', 'purchase'],
        requestTypes: ['purchase'],
      },
    ],
  },
  {
    title: 'Academic & Confidential Grievance Redressal Policy',
    category: 'grievance',
    version: '2026.1',
    isActive: true,
    document:
      'Academic grievances route through HOD, Dean, and Principal. Sensitive grievances involving harassment, discrimination, or personal safety bypass external AI and general department visibility and route exclusively to the Grievance Committee.',
    clauses: [
      {
        clauseId: 'POL-GRV-01',
        title: 'Standard Academic Grievance Escalation',
        text: 'Academic grievances concerning grading, attendance, lab schedules, or coursework route sequentially through HOD, Dean, and Principal.',
        tags: ['academic', 'grievance', 'attendance', 'exam', 'evaluation', 'grading', 'lab'],
        requestTypes: ['academic_grievance'],
      },
      {
        clauseId: 'POL-GRV-02',
        title: 'Confidential Sensitive Grievance Protection',
        text: 'Sensitive grievances bypass external AI services, redact personal exposure, and are handled strictly by the Grievance Committee.',
        tags: ['sensitive', 'confidential', 'harassment', 'discrimination', 'ragging', 'safety', 'committee'],
        requestTypes: ['sensitive_grievance'],
      },
    ],
  },
  {
    title: 'Facility Maintenance & SLA Policy',
    category: 'operations',
    version: '2026.1',
    isActive: true,
    document:
      'Campus facility defects are triaged by Office staff, executed by Maintenance personnel, and closed only after requester confirmation.',
    clauses: [
      {
        clauseId: 'POL-MNT-01',
        title: 'Maintenance Dispatch & Closure Confirmation',
        text: 'Facility repair requests are assigned by Office to Maintenance Staff and require requester closure verification upon repair completion.',
        tags: ['maintenance', 'repair', 'electrical', 'plumbing', 'wifi', 'ac', 'projector', 'broken'],
        requestTypes: ['maintenance'],
      },
    ],
  },
  {
    title: 'Campus Security & Lost Property Policy',
    category: 'security',
    version: '2026.1',
    isActive: true,
    document:
      'Lost-and-found ownership claims must be verified by Campus Security against physical possession records before release.',
    clauses: [
      {
        clauseId: 'POL-LNF-01',
        title: 'Security Verification for Lost Item Claims',
        text: 'All claims for found campus property must undergo identity and proof-of-ownership verification by Campus Security.',
        tags: ['lost', 'found', 'claim', 'security', 'property', 'id card', 'wallet'],
        requestTypes: ['lost_item_claim'],
      },
    ],
  },
];
