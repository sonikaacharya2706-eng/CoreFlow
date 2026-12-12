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

export const CAMPUS_DEPARTMENTS = [
  'ISE',
  'CSE',
  'ECE',
  'ME',
  'Education',
  'Academics',
  'Campus Office',
  'Administration',
  'Managing Trust',
  'IT Operations',
  'Canteen',
  'Office',
  'Security',
  'Placement',
  'Library',
  'Hostel',
  'Maintenance',
];

export const CAMPUS_SECTIONS = ['A', 'B', 'C', 'D'];

export const FALLBACK_STAFF_DIRECTORY = [
  { _id: 'fallback-principal', name: 'Dr. Evelyn Shaw', role: 'principal', designation: 'Principal', department: 'Administration', sector: 'administration' },
  { _id: 'fallback-registrar', name: 'Dr. Meenakshi Rao', role: 'office', designation: 'Registrar', department: 'Campus Office', sector: 'office' },
  { _id: 'fallback-hod', name: 'Dr. Kiran Hegde', role: 'hod', designation: 'Head of Department', department: 'ISE', sector: 'education' },
  { _id: 'fallback-dean', name: 'Dr. Vikramaditya Rao', role: 'dean', designation: 'Dean', department: 'Academics', sector: 'education' },
  { _id: 'fallback-tpo', name: 'Prof. Rajiv Menon', role: 'hod', designation: 'TPO', department: 'Placement', sector: 'placement' },
  { _id: 'fallback-warden', name: 'Dr. Arvind Shetty', role: 'hod', designation: 'Chief Warden', department: 'Hostel', sector: 'hostel' },
  { _id: 'fallback-librarian', name: 'Dr. Padma Iyengar', role: 'hod', designation: 'Chief Librarian', department: 'Library', sector: 'library' },
  { _id: 'fallback-canteen', name: 'Vikramjit Singh', role: 'hod', designation: 'Canteen Manager', department: 'Canteen', sector: 'canteen' },
  { _id: 'fallback-maint', name: 'Sandeep Kulkarni', role: 'maintenance', designation: 'Maintenance Manager', department: 'Maintenance', sector: 'maintenance' },
  { _id: 'fallback-security', name: 'Capt. Arjun Verma', role: 'security', designation: 'Security Officer', department: 'Security', sector: 'security' },
  { _id: 'fallback-ca', name: 'Prof. Marcus Cole', role: 'faculty', designation: 'CA', department: 'ISE', sector: 'education' },
  { _id: 'fallback-tg', name: 'Prof. Hannah Sterling', role: 'faculty', designation: 'TG', department: 'ISE', sector: 'education' },
  { _id: 'fallback-faculty', name: 'Dr. Jordan Mercer', role: 'faculty', designation: 'Assistant Professor', department: 'ISE', sector: 'education' },
];

export const MENTOR_DESIGNATIONS = ['CA', 'Class Advisor', 'TG', 'Teacher Guardian', 'Tutor Guardian'];

export const DEPARTMENT_HEAD_DESIGNATIONS = [
  'HOD',
  'Head of Department',
  'TPO',
  'Chief Warden',
  'Chief Librarian',
  'Librarian',
  'Canteen Manager',
  'Maintenance Manager',
  'Registrar',
  'Administrative Officer',
  'Security In-charge',
  'Security Officer',
];

export const SECTOR_APPROVER_DESIGNATIONS = [
  ...MENTOR_DESIGNATIONS,
  ...DEPARTMENT_HEAD_DESIGNATIONS,
  'Resident Warden',
  'Hostel Warden',
  'Warden',
  'Hostel Supervisor',
  'Hostel Office Staff',
  'Library Assistant',
  'Library Staff',
  'Placement Coordinator',
  'Department Placement Coordinator',
  'Canteen Supervisor',
  'Counter Staff',
  'Kitchen Staff',
  'Maintenance Supervisor',
  'Maintenance Worker',
  'IT Support',
  'Gate Security',
  'Guard',
  'Office Assistant',
  'Office Superintendent',
  'Assistant Office Superintendent',
  'Senior FDA',
  'FDA',
  'SDA',
  'PA to Principal',
];

export const ROLE_METADATA = {
  management: {
    label: 'Management',
    designations: ['Trust Member', 'Managing Trust Member', 'Chairman', 'Management Representative'],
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
      'Librarian',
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
      'Tutor Guardian',
      'Placement Coordinator',
      'Department Placement Coordinator',
      'Grievance Committee Member',
    ],
    defaultDesignation: 'Assistant Professor',
  },
  tech_staff: {
    label: 'Tech Staff',
    designations: ['Lab and Technical Support', 'IT Support', 'Library Assistant', 'Library Staff', 'Lab Technician'],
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
    designations: ['Security Officer', 'Security In-charge', 'Security Supervisor', 'Gate Security', 'Guard', 'Security Staff'],
    defaultDesignation: 'Security Staff',
  },
  maintenance: {
    label: 'Maintenance',
    designations: [
      'Maintenance Manager',
      'Maintenance Supervisor',
      'Maintenance Worker',
      'Maintenance Technician',
      'Maintenance Staff',
      'Resident Warden',
      'Hostel Warden',
      'Warden',
      'Hostel Supervisor',
      'Hostel Office Staff',
      'Canteen Supervisor',
      'Counter Staff',
      'Kitchen Staff',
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

export const CANTEEN_STAFF_DESIGNATIONS = [
  'Canteen Manager',
  'Counter Staff',
  'Kitchen Staff',
  'Canteen Supervisor',
];

export const isCanteenStaff = (user) => {
  if (!user) return false;
  const desig = String(user.designation || '').trim().toLowerCase();
  if (CANTEEN_STAFF_DESIGNATIONS.some((d) => d.toLowerCase() === desig)) return true;
  const sector = normalizeSector(user.sector || user.department || '');
  return sector === 'canteen' && user.role !== 'student';
};

export const canViewCanteenSalesReport = (user) => {
  if (!user) return false;
  const desig = String(user.designation || '').trim().toLowerCase();
  if (desig === 'canteen manager' || desig === 'administrative officer') return true;
  const sector = normalizeSector(user.sector || user.department || '');
  return sector === 'canteen' && user.role === 'hod';
};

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

  // Canteen Ordering (Universal across every authenticated role; Canteen staff manage)
  'canteen.browse': { roles: ROLES },
  'canteen.order': { roles: ROLES },
  'canteen.manage': { roles: [], allowCanteen: true },
  'canteen.reports': { roles: [], allowCanteenReport: true },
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

  '/canteen': 'canteen.browse',
  '/canteen/order': 'canteen.order',
  '/canteen/menu': 'canteen.browse',
  '/canteen/my-orders': 'canteen.order',
  '/canteen/manage': 'canteen.manage',
  '/canteen/reports': 'canteen.reports',
};

export const hasPermission = (user, permissionKey) => {
  if (!user || !user.role) return false;
  const rule = PERMISSIONS[permissionKey];
  if (!rule) return false;
  if (rule.roles.includes(user.role)) return true;
  if (rule.allowCommittee && isCommitteeMember(user)) return true;
  if (rule.allowCanteen && isCanteenStaff(user)) return true;
  if (rule.allowCanteenReport && canViewCanteenSalesReport(user)) return true;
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

export const DEMO_SWITCHER_EMAILS = [
  'sonikaacharya2706@gmail.com',
  'shreyagouda722@gmail.com',
  'mgssp3014@gmail.com',
  'spoorthijgatty2@gmail.com',
];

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
  DEMO_SWITCHER_EMAILS.includes(String(email || '').trim().toLowerCase());

/**
 * Resolve exact dashboard key & full/light layout variant from user's role, designation, and department.
 */
export const resolveDashboardProfile = (user = {}) => {
  const role = user?.role || 'student';
  const desig = String(user?.designation || '').trim().toLowerCase();
  const sector = normalizeSector(user?.sector || user?.department || '');
  const committees = Array.isArray(user?.committees) ? user.committees : [];

  if (role === 'admin') return { dashboardKey: 'admin', variant: 'full' };
  if (role === 'principal') return { dashboardKey: 'principal', variant: 'full' };
  if (role === 'dean') return { dashboardKey: 'dean', variant: 'full' };
  if (role === 'management') return { dashboardKey: 'management', variant: 'light' };
  if (role === 'student') return { dashboardKey: 'student', variant: 'full' };

  if (desig === 'grievance committee member' || (committees.includes('grievance') && role !== 'dean' && desig.includes('grievance'))) {
    return { dashboardKey: 'grievance_member', variant: 'full' };
  }

  // Education & Placement teaching/mentor posts
  if (role === 'faculty') {
    if (desig === 'ca' || desig === 'class advisor') return { dashboardKey: 'ca', variant: 'full' };
    if (desig === 'tg' || desig === 'tutor guardian' || desig === 'teacher guardian') {
      return { dashboardKey: 'tg', variant: 'full' };
    }
    if (desig.includes('placement') || sector === 'placement') {
      return { dashboardKey: 'placement_coordinator', variant: 'light' };
    }
    return { dashboardKey: 'faculty', variant: 'full' };
  }

  // HOD / Department & Sector Heads
  if (role === 'hod') {
    if (desig === 'canteen manager' || sector === 'canteen') {
      return { dashboardKey: 'canteen_manager', variant: 'full' };
    }
    if (desig === 'maintenance manager' || sector === 'maintenance') {
      return { dashboardKey: 'maintenance_supervisor', variant: 'full' };
    }
    if (desig === 'chief librarian' || desig === 'librarian' || sector === 'library') {
      return { dashboardKey: 'librarian', variant: 'light' };
    }
    if (desig === 'tpo' || sector === 'placement') {
      return { dashboardKey: 'tpo', variant: 'light' };
    }
    if (desig === 'chief warden' || sector === 'hostel') {
      return { dashboardKey: 'chief_warden', variant: 'light' };
    }
    return { dashboardKey: 'hod', variant: 'full' };
  }

  // Office posts
  if (role === 'office') {
    if (desig === 'pa to principal') return { dashboardKey: 'pa_principal', variant: 'full' };
    if (desig.includes('superintendent')) return { dashboardKey: 'office_superintendent', variant: 'full' };
    if (['senior fda', 'fda', 'sda', 'office assistant', 'registrar'].includes(desig)) {
      return { dashboardKey: 'office_clerk', variant: 'full' };
    }
    return { dashboardKey: 'admin_officer', variant: 'full' };
  }

  // Security posts
  if (role === 'security') {
    if (desig.includes('gate') || desig === 'guard') return { dashboardKey: 'guard', variant: 'full' };
    return { dashboardKey: 'security_officer', variant: 'full' };
  }

  // Library / IT Support
  if (role === 'tech_staff') {
    if (desig.includes('library') || sector === 'library') {
      return { dashboardKey: 'library_staff', variant: 'light' };
    }
    return { dashboardKey: 'maintenance_worker', variant: 'full' };
  }

  // Maintenance / Canteen / Hostel operational posts
  if (role === 'maintenance') {
    if (desig === 'canteen manager') return { dashboardKey: 'canteen_manager', variant: 'full' };
    if (desig === 'counter staff') return { dashboardKey: 'counter_staff', variant: 'full' };
    if (desig === 'kitchen staff' || desig === 'canteen supervisor') {
      return { dashboardKey: 'kitchen_staff', variant: 'full' };
    }
    if (desig === 'resident warden' || desig === 'hostel warden' || desig === 'warden') {
      return { dashboardKey: 'warden', variant: 'light' };
    }
    if (desig === 'hostel office staff' || desig === 'hostel supervisor' || sector === 'hostel') {
      return { dashboardKey: 'hostel_office', variant: 'light' };
    }
    if (desig === 'maintenance supervisor' || desig === 'maintenance manager') {
      return { dashboardKey: 'maintenance_supervisor', variant: 'full' };
    }
    return { dashboardKey: 'maintenance_worker', variant: 'full' };
  }

  return { dashboardKey: 'student', variant: 'full' };
};

export const DEMO_POST_PRESETS = [
  { key: 'student', label: 'Student', role: 'student', designation: 'Student', department: 'ISE', committees: [] },
  { key: 'ca', label: 'Class Advisor (CA)', role: 'faculty', designation: 'CA', department: 'ISE', committees: [] },
  { key: 'tg', label: 'Tutor Guardian (TG)', role: 'faculty', designation: 'TG', department: 'ISE', committees: [] },
  { key: 'faculty', label: 'Faculty', role: 'faculty', designation: 'Assistant Professor', department: 'ISE', committees: [] },
  { key: 'hod', label: 'HOD', role: 'hod', designation: 'Head of Department', department: 'ISE', committees: [] },
  { key: 'dean', label: 'Dean', role: 'dean', designation: 'Dean', department: 'Academics', committees: ['grievance'] },
  { key: 'principal', label: 'Principal', role: 'principal', designation: 'Principal', department: 'Administration', committees: [] },
  { key: 'admin_officer', label: 'Administrative Officer', role: 'office', designation: 'Administrative Officer', department: 'Campus Office', committees: [] },
  { key: 'office_superintendent', label: 'Office Superintendent', role: 'office', designation: 'Office Superintendent', department: 'Campus Office', committees: [] },
  { key: 'office_clerk', label: 'Senior FDA / Office Assistant', role: 'office', designation: 'Senior FDA', department: 'Campus Office', committees: [] },
  { key: 'pa_principal', label: 'PA to Principal', role: 'office', designation: 'PA to Principal', department: 'Administration', committees: [] },
  { key: 'grievance_member', label: 'Grievance Committee Member', role: 'faculty', designation: 'Grievance Committee Member', department: 'ISE', committees: ['grievance'] },
  { key: 'admin', label: 'System Admin', role: 'admin', designation: 'System Admin', department: 'IT Operations', committees: [] },
  { key: 'canteen_manager', label: 'Canteen Manager', role: 'hod', designation: 'Canteen Manager', department: 'canteen', committees: [] },
  { key: 'counter_staff', label: 'Counter Staff (Canteen)', role: 'maintenance', designation: 'Counter Staff', department: 'canteen', committees: [] },
  { key: 'kitchen_staff', label: 'Kitchen Staff (Canteen)', role: 'maintenance', designation: 'Kitchen Staff', department: 'canteen', committees: [] },
  { key: 'security_officer', label: 'Security Officer', role: 'security', designation: 'Security Officer', department: 'security', committees: [] },
  { key: 'guard', label: 'Guard (Gate Security)', role: 'security', designation: 'Guard', department: 'security', committees: [] },
  { key: 'maintenance_supervisor', label: 'Maintenance Supervisor', role: 'maintenance', designation: 'Maintenance Supervisor', department: 'maintenance', committees: [] },
  { key: 'maintenance_worker', label: 'Maintenance Worker / IT Support', role: 'tech_staff', designation: 'IT Support', department: 'maintenance', committees: [] },
  { key: 'librarian', label: 'Librarian (Light)', role: 'hod', designation: 'Chief Librarian', department: 'library', committees: [] },
  { key: 'library_staff', label: 'Library Staff (Light)', role: 'tech_staff', designation: 'Library Staff', department: 'library', committees: [] },
  { key: 'tpo', label: 'TPO (Light)', role: 'hod', designation: 'TPO', department: 'placement', committees: [] },
  { key: 'placement_coordinator', label: 'Dept Placement Coordinator (Light)', role: 'faculty', designation: 'Department Placement Coordinator', department: 'placement', committees: [] },
  { key: 'chief_warden', label: 'Chief Warden (Light)', role: 'hod', designation: 'Chief Warden', department: 'hostel', committees: [] },
  { key: 'warden', label: 'Warden (Light)', role: 'maintenance', designation: 'Resident Warden', department: 'hostel', committees: [] },
  { key: 'hostel_office', label: 'Hostel Office Staff (Light)', role: 'maintenance', designation: 'Hostel Office Staff', department: 'hostel', committees: [] },
  { key: 'management', label: 'Managing Trust Member (Light)', role: 'management', designation: 'Managing Trust Member', department: 'Managing Trust', committees: [] },
];
