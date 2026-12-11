/**
 * Deterministic Default Approval Chains (Section 5)
 * AI agents NEVER decide these chains; deterministic rules do.
 */

export const DEFAULT_DEPARTMENT_PURCHASE_LIMIT = 25000;
export const DEFAULT_HIGH_VALUE_PURCHASE_LIMIT = 100000;

export const DEFAULT_WORKFLOW_RULES = [
  {
    name: 'Student Event Approval Chain',
    type: 'student_event',
    description: 'Student events require Faculty coordinator, HOD, and Principal approval.',
    conditions: { minAmount: null, maxAmount: null, isSensitive: null, departmentScope: true },
    slaHours: 48,
    priority: 10,
    isActive: true,
    chain: [
      { order: 1, role: 'faculty', label: 'Faculty coordinator', slaHours: 24 },
      { order: 2, role: 'hod', label: 'HOD', slaHours: 24 },
      { order: 3, role: 'principal', label: 'Principal', slaHours: 48 },
    ],
  },
  {
    name: 'Purchase Within Department Limit',
    type: 'purchase',
    description: 'Purchases up to ₹25,000 require Faculty, HOD, and Office verification.',
    conditions: { minAmount: 0, maxAmount: DEFAULT_DEPARTMENT_PURCHASE_LIMIT, isSensitive: null, departmentScope: true },
    slaHours: 48,
    priority: 10,
    isActive: true,
    chain: [
      { order: 1, role: 'faculty', label: 'Faculty', slaHours: 24 },
      { order: 2, role: 'hod', label: 'HOD', slaHours: 24 },
      { order: 3, role: 'office', label: 'Office verification', slaHours: 48 },
    ],
  },
  {
    name: 'Purchase Above Department Limit',
    type: 'purchase',
    description: 'Purchases from ₹25,001 to ₹100,000 require Faculty, HOD, Office, and Principal approval.',
    conditions: {
      minAmount: DEFAULT_DEPARTMENT_PURCHASE_LIMIT + 1,
      maxAmount: DEFAULT_HIGH_VALUE_PURCHASE_LIMIT,
      isSensitive: null,
      departmentScope: true,
    },
    slaHours: 72,
    priority: 20,
    isActive: true,
    chain: [
      { order: 1, role: 'faculty', label: 'Faculty', slaHours: 24 },
      { order: 2, role: 'hod', label: 'HOD', slaHours: 24 },
      { order: 3, role: 'office', label: 'Office', slaHours: 48 },
      { order: 4, role: 'principal', label: 'Principal', slaHours: 48 },
    ],
  },
  {
    name: 'High-Value Purchase',
    type: 'purchase',
    description: 'Purchases above ₹100,000 require Faculty, HOD, Office, Principal, and Management approval.',
    conditions: {
      minAmount: DEFAULT_HIGH_VALUE_PURCHASE_LIMIT + 1,
      maxAmount: null,
      isSensitive: null,
      departmentScope: true,
    },
    slaHours: 96,
    priority: 30,
    isActive: true,
    chain: [
      { order: 1, role: 'faculty', label: 'Faculty', slaHours: 24 },
      { order: 2, role: 'hod', label: 'HOD', slaHours: 24 },
      { order: 3, role: 'office', label: 'Office', slaHours: 48 },
      { order: 4, role: 'principal', label: 'Principal', slaHours: 48 },
      { order: 5, role: 'management', label: 'Management', slaHours: 72 },
    ],
  },
  {
    name: 'Academic Grievance Chain',
    type: 'academic_grievance',
    description: 'Non-sensitive academic grievances route through HOD, Dean, and Principal.',
    conditions: { minAmount: null, maxAmount: null, isSensitive: false, departmentScope: true },
    slaHours: 48,
    priority: 10,
    isActive: true,
    chain: [
      { order: 1, role: 'hod', label: 'HOD', slaHours: 24 },
      { order: 2, role: 'dean', label: 'Dean', slaHours: 24 },
      { order: 3, role: 'principal', label: 'Principal', slaHours: 48 },
    ],
  },
  {
    name: 'Sensitive Grievance Chain',
    type: 'sensitive_grievance',
    description: 'Sensitive grievances route exclusively to the Grievance Committee.',
    conditions: { minAmount: null, maxAmount: null, isSensitive: true, departmentScope: false },
    slaHours: 24,
    priority: 5,
    isActive: true,
    chain: [
      {
        order: 1,
        role: 'committee',
        committeeSlug: 'grievance',
        label: 'Grievance committee',
        slaHours: 24,
      },
    ],
  },
  {
    name: 'Maintenance Workflow',
    type: 'maintenance',
    description: 'Office assigns, Maintenance completes repair, and Requester confirms completion.',
    conditions: { minAmount: null, maxAmount: null, isSensitive: null, departmentScope: false },
    slaHours: 72,
    priority: 10,
    isActive: true,
    chain: [
      { order: 1, role: 'office', label: 'Office assigns', slaHours: 24 },
      { order: 2, role: 'maintenance', label: 'Maintenance', slaHours: 48 },
      { order: 3, role: 'requester', label: 'Requester confirms', slaHours: 48 },
    ],
  },
  {
    name: 'Lost Item Claim Verification',
    type: 'lost_item_claim',
    description: 'Lost item ownership claims are verified by Campus Security.',
    conditions: { minAmount: null, maxAmount: null, isSensitive: null, departmentScope: false },
    slaHours: 48,
    priority: 10,
    isActive: true,
    chain: [{ order: 1, role: 'security', label: 'Security verifies', slaHours: 48 }],
  },
];
