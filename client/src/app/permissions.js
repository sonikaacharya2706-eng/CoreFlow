/**
 * Single Source of Truth for Roles, Designations, and Permissions (Section 3, 4, 7)
 * Pure ES module shared by both the React client and Express server RBAC middleware.
 */

export const ROLES = [
  'management',
  'principal',
  'dean',
  'hod',
  'faculty',
  'tech_staff',
  'office',
  'security',
  'maintenance',
  'student',
  'admin',
];

export const INSTITUTIONAL_DEPARTMENTS = [
  { slug: 'education', name: 'Education', sector: 'education', isOperationalSector: true },
  { slug: 'canteen', name: 'Canteen', sector: 'canteen', isOperationalSector: true },
  { slug: 'office', name: 'Office', sector: 'office', isOperationalSector: true },
  { slug: 'security', name: 'Security', sector: 'security', isOperationalSector: true },
  { slug: 'placement', name: 'Placement', sector: 'placement', isOperationalSector: true },
  { slug: 'library', name: 'Library', sector: 'library', isOperationalSector: true },
  { slug: 'hostel', name: 'Hostel', sector: 'hostel', isOperationalSector: true },
  { slug: 'maintenance', name: 'Maintenance', sector: 'maintenance', isOperationalSector: true },
  { slug: 'administration', name: 'Administration', sector: 'administration', isOperationalSector: false },
  { slug: 'management', name: 'Management', sector: 'management', isOperationalSector: false },
];

export const DEPARTMENT_SLUGS = INSTITUTIONAL_DEPARTMENTS.map((d) => d.slug);

export const MENTOR_DESIGNATIONS = ['CA', 'Class Advisor', 'TG', 'Teacher Guardian'];

export const DEPARTMENT_HEAD_DESIGNATIONS = [
  'HOD',
  'Head of Department',
  'TPO',
  'Chief Warden',
  'Chief Librarian',
  'Canteen Manager',
  'Maintenance Manager',
  'Registrar',
  'Administrative Officer',
  'Security In-charge',
];

export const SECTOR_APPROVER_DESIGNATIONS = [
  ...MENTOR_DESIGNATIONS,
  ...DEPARTMENT_HEAD_DESIGNATIONS,
  'Resident Warden',
  'Hostel Warden',
  'Hostel Supervisor',
  'Library Assistant',
  'Placement Coordinator',
  'Canteen Supervisor',
  'Maintenance Supervisor',
  'Gate Security',
  'Office Assistant',
];

export const ROLE_METADATA = {
  management: {
    label: 'Management',
    designations: ['Trust Member', 'Chairman', 'Management Representative'],
    defaultDesignation: 'Trust Member',
  },
  principal: {
    label: 'Principal',
    designations: ['Principal'],
    defaultDesignation: 'Principal',
  },
  dean: {
    label: 'Dean',
    designations: ['Dean'],
    defaultDesignation: 'Dean',
  },
  hod: {
    label: 'HOD',
    designations: [
      'Head of Department',
      'HOD',
      'TPO',
      'Chief Warden',
      'Chief Librarian',
      'Canteen Manager',
      'Maintenance Manager',
    ],
    defaultDesignation: 'Head of Department',
  },
  faculty: {
    label: 'Faculty',
    designations: [
      'Professor',
      'Associate Professor',
      'Assistant Professor',
      'CA',
      'Class Advisor',
      'TG',
      'Teacher Guardian',
      'Placement Coordinator',
    ],
    defaultDesignation: 'Assistant Professor',
  },
  tech_staff: {
    label: 'Tech Staff',
    designations: ['Lab and Technical Support', 'Library Assistant', 'Lab Technician'],
    defaultDesignation: 'Lab and Technical Support',
  },
  office: {
    label: 'Office',
    designations: [
      'Administrative Officer',
      'Registrar',
      'Office Superintendent',
      'Assistant Office Superintendent',
      'Senior FDA',
      'FDA',
      'SDA',
      'PA to Principal',
      'Office Assistant',
    ],
    defaultDesignation: 'Administrative Officer',
  },
  security: {
    label: 'Security',
    designations: ['Security In-charge', 'Security Supervisor', 'Gate Security', 'Security Staff'],
    defaultDesignation: 'Security Staff',
  },
  maintenance: {
    label: 'Maintenance',
    designations: [
      'Maintenance Manager',
      'Maintenance Supervisor',
      'Maintenance Technician',
      'Maintenance Staff',
      'Resident Warden',
      'Hostel Warden',
      'Hostel Supervisor',
      'Canteen Supervisor',
    ],
    defaultDesignation: 'Maintenance Staff',
  },
  student: {
    label: 'Student',
    designations: ['Student', 'CR'],
    defaultDesignation: 'Student',
  },
  admin: {
    label: 'System Admin',
    designations: ['System Admin'],
    defaultDesignation: 'System Admin',
  },
};

export const STAFF_REQUESTER_ROLES = [
  'faculty',
  'hod',
  'dean',
  'principal',
  'office',
  'tech_staff',
  'maintenance',
  'security',
  'management',
];

export const REQUESTER_ROLES = ['student', ...STAFF_REQUESTER_ROLES];

export const APPROVER_ROLES = [
  'faculty',
  'hod',
  'dean',
  'principal',
  'management',
  'office',
];

export const isCommitteeMember = (user) =>
  Boolean(user && Array.isArray(user.committees) && user.committees.length > 0);

/**
 * Exact permission matrix aligned with Section 4 & Section 7.
 * System Admin (`admin`) sits outside the approval/grievance chain.
 */
export const PERMISSIONS = {
  // Common to every role
  'home.view': { roles: ROLES },
  'notifications.view': { roles: ROLES },
  'profile.view': { roles: ROLES },
  'search.view': { roles: ROLES },

  // Requests (Students and staff; excludes IT admin)
  'requests.submit': { roles: REQUESTER_ROLES },
  'requests.viewOwn': { roles: REQUESTER_ROLES },
  'requests.viewDetail': { roles: REQUESTER_ROLES, allowCommittee: true },
  'requests.recommend': { roles: ['faculty'] },

  // Approvals (Faculty, HOD, Dean, Principal, Management, Office; excludes System Admin)
  'approvals.view': { roles: APPROVER_ROLES },
  'approvals.decide': { roles: APPROVER_ROLES },
  'approvals.delegate': { roles: APPROVER_ROLES },
  'approvals.escalate': { roles: ['principal'] },
  'approvals.sector': {
    roles: ['hod', 'faculty', 'office', 'tech_staff', 'security', 'maintenance'],
    allowCommittee: true,
  },

  // My Tasks (Tech staff, Maintenance, Committee members)
  'tasks.viewAssigned': { roles: ['tech_staff', 'maintenance'], allowCommittee: true },

  // Rooms & Timetable
  'rooms.statusBoard': {
    roles: ['faculty', 'hod', 'dean', 'principal', 'office', 'tech_staff', 'maintenance'],
  },
  'rooms.freeFinder': {
    roles: ['student', 'faculty', 'hod', 'dean', 'principal', 'office', 'tech_staff', 'maintenance'],
  },
  'rooms.book': {
    roles: ['faculty', 'hod', 'dean', 'principal', 'office'],
  },
  'rooms.approveBooking': {
    roles: ['hod', 'dean', 'principal', 'office'],
  },
  'rooms.manageClassrooms': {
    roles: ['admin', 'office'],
  },
  'timetable.view': {
    roles: ['student', 'faculty', 'hod', 'dean', 'principal', 'office'],
  },
  'timetable.mySchedule': {
    roles: ['student', 'faculty', 'hod'],
  },
  'timetable.manage': {
    roles: ['hod'],
  },

  // Events
  'events.view': { roles: REQUESTER_ROLES },
  'events.register': {
    roles: ['student', 'faculty', 'hod', 'tech_staff', 'maintenance', 'office', 'security'],
  },
  'events.manage': {
    roles: ['faculty', 'hod', 'dean', 'principal', 'office'],
  },
  'events.checkin': {
    roles: ['faculty', 'hod', 'office'],
  },

  // Lost & Found (Authenticated institutional users; Security moderates/verifies claims)
  'lostfound.view': { roles: REQUESTER_ROLES },
  'lostfound.report': {
    roles: ['student', 'faculty', 'hod', 'dean', 'principal', 'office', 'tech_staff', 'maintenance', 'security'],
  },
  'lostfound.claim': {
    roles: ['student', 'faculty', 'hod', 'dean', 'principal', 'office', 'tech_staff', 'maintenance'],
  },
  'lostfound.moderate': { roles: ['security'] },

  // Attendance
  'attendance.take': { roles: ['faculty', 'hod'] },
  'attendance.scan': { roles: ['student'] },
  'attendance.viewOwn': { roles: ['student', 'faculty', 'hod'] },
  'attendance.reports': { roles: ['faculty', 'hod', 'dean', 'principal'] },

  // Visitors (Requesters invite; Security scans & views On Campus)
  'visitors.invite': {
    roles: ['student', 'faculty', 'hod', 'dean', 'principal', 'office', 'tech_staff', 'maintenance', 'security'],
  },
  'visitors.viewOwn': {
    roles: ['student', 'faculty', 'hod', 'dean', 'principal', 'office', 'tech_staff', 'maintenance', 'security'],
  },
  'visitors.scan': { roles: ['security'] },
  'visitors.onCampus': { roles: ['security'] },

  // Complaints & Grievances (System Admin explicitly excluded: "Not grievance content")
  'complaints.raise': {
    roles: ['student', 'faculty', 'hod', 'dean', 'office', 'tech_staff', 'maintenance', 'security'],
  },
  'complaints.viewOwn': {
    roles: ['student', 'faculty', 'hod', 'dean', 'office', 'tech_staff', 'maintenance', 'security'],
  },
  'complaints.viewDetail': {
    roles: ['student', 'faculty', 'hod', 'dean', 'principal', 'office', 'tech_staff', 'maintenance', 'security'],
    allowCommittee: true,
  },
  'complaints.assign': { roles: ['office'] },
  'complaints.work': { roles: ['maintenance', 'tech_staff'], allowCommittee: true },
  'complaints.analytics': {
    roles: ['office', 'hod', 'dean', 'principal', 'management', 'maintenance'],
  },

  // Insights
  'insights.department': { roles: ['hod'] },
  'insights.institution': { roles: ['dean', 'principal', 'management'] },

  // Administration (System Admin only)
  'admin.users': { roles: ['admin'] },
  'admin.approvalRules': { roles: ['admin'] },
  'admin.policies': { roles: ['admin'] },
  'admin.auditLogs': { roles: ['admin'] },
};

export const ROUTE_PERMISSIONS = {
  '/home': 'home.view',
  '/dashboard': 'home.view',
  '/profile': 'profile.view',
  '/notifications': 'notifications.view',
  '/search': 'search.view',

  '/requests/new': 'requests.submit',
  '/requests/mine': 'requests.viewOwn',
  '/requests/:id': 'requests.viewDetail',

  '/approvals/pending': 'approvals.view',
  '/approvals/history': 'approvals.view',
  '/approvals/delegation': 'approvals.delegate',

  '/insights/department': 'insights.department',
  '/insights/institution': 'insights.institution',

  '/m1/rooms/status': 'rooms.statusBoard',
  '/m1/rooms/finder': 'rooms.freeFinder',
  '/m1/timetable': 'timetable.view',
  '/m1/my-schedule': 'timetable.mySchedule',
  '/m1/bookings': 'rooms.book',
  '/m1/timetable/manage': 'timetable.manage',

  '/m2/board': 'lostfound.view',
  '/m2/report': 'lostfound.report',
  '/m2/items/:id': 'lostfound.view',
  '/m2/moderation': 'lostfound.moderate',

  '/m3/faculty/live': 'attendance.take',
  '/m3/student/scan': 'attendance.scan',
  '/m3/student/my-attendance': 'attendance.viewOwn',
  '/m3/reports': 'attendance.reports',
  '/m3/visitors/register': 'visitors.invite',
  '/m3/visitors/scan': 'visitors.scan',
  '/m3/visitors/on-campus': 'visitors.onCampus',

  '/m4/raise': 'complaints.raise',
  '/m4/my-complaints': 'complaints.viewOwn',
  '/m4/complaints/:id': 'complaints.viewDetail',
  '/m4/manager': 'complaints.assign',
  '/m4/maintenance-board': 'tasks.viewAssigned',
  '/m4/analytics': 'complaints.analytics',

  '/m5/events': 'events.view',
  '/m5/events/:id': 'events.view',
  '/m5/manage': 'events.manage',
  '/m5/my-events': 'events.register',
  '/m5/events/:id/checkin': 'events.checkin',
  '/m5/checkin': 'events.checkin',

  '/admin/users': 'admin.users',
  '/admin/approval-rules': 'admin.approvalRules',
  '/admin/policies': 'admin.policies',
  '/admin/audit-logs': 'admin.auditLogs',
};

export const hasPermission = (user, permissionKey) => {
  if (!user || !user.role) return false;
  const rule = PERMISSIONS[permissionKey];
  if (!rule) return false;
  if (rule.roles.includes(user.role)) return true;
  if (rule.allowCommittee && isCommitteeMember(user)) return true;
  return false;
};

export const hasAnyPermission = (user, permissionKeys = []) =>
  permissionKeys.some((key) => hasPermission(user, key));

export const canAccessRoute = (user, routePath) => {
  const permissionKey = ROUTE_PERMISSIONS[routePath];
  if (!permissionKey) return false;
  return hasPermission(user, permissionKey);
};

export const getAllowedRoles = (permissionKey) =>
  PERMISSIONS[permissionKey]?.roles || [];

const SECTOR_ALIASES = {
  ise: 'education',
  cse: 'education',
  ece: 'education',
  me: 'education',
  academics: 'education',
  education: 'education',
  canteen: 'canteen',
  cafeteria: 'canteen',
  mess: 'canteen',
  office: 'office',
  'campus office': 'office',
  security: 'security',
  placement: 'placement',
  tpo: 'placement',
  library: 'library',
  hostel: 'hostel',
  maintenance: 'maintenance',
  'facilities maintenance': 'maintenance',
  facilities: 'maintenance',
  administration: 'administration',
  management: 'management',
  'managing trust': 'management',
};

export const normalizeSector = (deptOrSector = '') => {
  const key = String(deptOrSector || '').trim().toLowerCase();
  if (!key) return '';
  return SECTOR_ALIASES[key] || key;
};

export const isMentorUser = (user) => {
  if (!user) return false;
  const desig = String(user.designation || '').trim().toLowerCase();
  return MENTOR_DESIGNATIONS.some((d) => d.toLowerCase() === desig);
};

export const isDepartmentHeadUser = (user) => {
  if (!user) return false;
  if (user.role === 'hod') return true;
  const desig = String(user.designation || '').trim().toLowerCase();
  return DEPARTMENT_HEAD_DESIGNATIONS.some((d) => d.toLowerCase() === desig);
};

export const canMentorAccessStudent = (mentorUser, studentUser) => {
  if (!mentorUser || !studentUser) return false;
  const studentIdStr = (studentUser._id || studentUser).toString();
  if (
    Array.isArray(mentorUser.assignedStudents) &&
    mentorUser.assignedStudents.some((id) => id?.toString() === studentIdStr)
  ) {
    return true;
  }
  if (mentorUser.assignedClass && typeof studentUser === 'object') {
    const classCode = `${studentUser.department || ''}-${studentUser.year || ''}${studentUser.section || ''}`.toLowerCase();
    if (classCode && mentorUser.assignedClass.trim().toLowerCase() === classCode) {
      return true;
    }
  }
  return false;
};

export const DEMO_SWITCHER_EMAIL = 'sonikaacharya2706@gmail.com';

export const DEMO_ROLE_PRESETS = {
  student: { label: 'Student', designation: 'Student', department: 'ISE', committees: [] },
  faculty: { label: 'Faculty (CA)', designation: 'CA', department: 'ISE', committees: [] },
  hod: { label: 'HOD', designation: 'Head of Department', department: 'ISE', committees: [] },
  dean: { label: 'Dean (Grievance Committee)', designation: 'Dean', department: 'Academics', committees: ['grievance'] },
  principal: { label: 'Principal', designation: 'Principal', department: 'Administration', committees: [] },
  management: { label: 'Management', designation: 'Trust Member', department: 'Managing Trust', committees: [] },
  office: { label: 'Office', designation: 'Administrative Officer', department: 'Campus Office', committees: [] },
  tech_staff: { label: 'Tech Staff', designation: 'Lab and Technical Support', department: 'ISE', committees: [] },
  security: { label: 'Security', designation: 'Security In-charge', department: 'security', committees: [] },
  maintenance: { label: 'Maintenance', designation: 'Maintenance Supervisor', department: 'maintenance', committees: [] },
  admin: { label: 'System Admin', designation: 'System Admin', department: 'IT Operations', committees: [] },
};

export const isDemoSwitcherEmail = (email) =>
  String(email || '').trim().toLowerCase() === DEMO_SWITCHER_EMAIL;
