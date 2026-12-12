import crypto from 'crypto';
import User from '../models/User.js';
import Department from '../models/Department.js';
import WorkflowRule from '../models/WorkflowRule.js';
import Policy from '../models/Policy.js';
import Committee from '../models/Committee.js';
import Classroom from '../models/Classroom.js';
import Timetable from '../models/Timetable.js';
import Event from '../models/Event.js';
import Visitor from '../models/Visitor.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Complaint from '../models/Complaint.js';
import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';
import { INSTITUTIONAL_DEPARTMENTS } from '../../client/src/app/permissions.js';
import { calculateSlaDueAt } from './slaCron.js';

export const DEMO_JURY_ACCOUNTS = [
  {
    name: 'Sonika Acharya',
    email: 'sonikaacharya2706@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO1',
    clubs: ['Coding Club', 'Robotics Club'],
  },
  {
    name: 'Shreya Gouda',
    email: 'shreyagouda722@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO2',
    clubs: ['Coding Club', 'IEEE Student Chapter'],
  },
  {
    name: 'MGSSP Demo Presenter',
    email: 'mgssp3014@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO3',
    clubs: ['Innovation Cell'],
  },
  {
    name: 'Spoorthi J Gatty',
    email: 'spoorthijgatty2@gmail.com',
    role: 'student',
    designation: 'Student',
    department: 'ISE',
    sector: 'education',
    section: 'A',
    year: 3,
    rollNo: 'INST26DEMO4',
    clubs: ['Cultural Committee', 'Tech Club'],
  },
];

export const INSTITUTIONAL_STAFF_ACCOUNTS = [
  {
    key: 'admin',
    name: 'System Administrator',
    email: 'admin@institution.edu',
    role: 'admin',
    designation: 'System Admin',
    department: 'IT Operations',
    sector: 'administration',
  },
  {
    key: 'management',
    name: 'Dr. Arthur Pendelton',
    email: 'management@institution.edu',
    role: 'management',
    designation: 'Managing Trust Member',
    department: 'Managing Trust',
    sector: 'management',
  },
  {
    key: 'principal',
    name: 'Dr. Evelyn Shaw',
    email: 'principal@institution.edu',
    role: 'principal',
    designation: 'Principal',
    department: 'Administration',
    sector: 'administration',
  },
  {
    key: 'dean',
    name: 'Dr. Vikramaditya Rao',
    email: 'dean@institution.edu',
    role: 'dean',
    designation: 'Dean',
    department: 'Academics',
    sector: 'education',
    committees: ['grievance'],
  },
  {
    key: 'hod',
    name: 'Dr. Kiran Hegde',
    email: 'hod.ise@institution.edu',
    role: 'hod',
    designation: 'Head of Department',
    department: 'ISE',
    sector: 'education',
  },
  {
    key: 'office',
    name: 'Suresh Deshpande',
    email: 'office@institution.edu',
    role: 'office',
    designation: 'Administrative Officer',
    department: 'Campus Office',
    sector: 'office',
  },
  {
    key: 'officeSup',
    name: 'Lakshmi Narayan',
    email: 'office.super@institution.edu',
    role: 'office',
    designation: 'Office Superintendent',
    department: 'Campus Office',
    sector: 'office',
  },
  {
    key: 'seniorFda',
    name: 'Kavitha Shetty',
    email: 'senior.fda@institution.edu',
    role: 'office',
    designation: 'Senior FDA',
    department: 'Campus Office',
    sector: 'office',
  },
  {
    key: 'paPrincipal',
    name: 'Deepak Hegde',
    email: 'pa.principal@institution.edu',
    role: 'office',
    designation: 'PA to Principal',
    department: 'Administration',
    sector: 'office',
  },
  {
    key: 'registrar',
    name: 'Dr. Meenakshi Rao',
    email: 'registrar@institution.edu',
    role: 'office',
    designation: 'Registrar',
    department: 'office',
    sector: 'office',
  },
  {
    key: 'faculty1',
    name: 'Dr. Jordan Mercer',
    email: 'faculty1@institution.edu',
    role: 'faculty',
    designation: 'Assistant Professor',
    department: 'ISE',
    sector: 'education',
  },
  {
    key: 'faculty2',
    name: 'Prof. Elena Vance',
    email: 'faculty2@institution.edu',
    role: 'faculty',
    designation: 'Grievance Committee Member',
    department: 'ISE',
    sector: 'education',
    committees: ['grievance'],
  },
  {
    key: 'caIse',
    name: 'Prof. Marcus Cole',
    email: 'faculty3@institution.edu',
    role: 'faculty',
    designation: 'CA',
    department: 'ISE',
    sector: 'education',
    assignedClass: 'ISE-3A',
  },
  {
    key: 'tgIse',
    name: 'Prof. Hannah Sterling',
    email: 'faculty4@institution.edu',
    role: 'faculty',
    designation: 'TG',
    department: 'ISE',
    sector: 'education',
    assignedClass: 'ISE-3A',
  },
  {
    key: 'techStaff',
    name: 'Ramesh Nair',
    email: 'techstaff@institution.edu',
    role: 'tech_staff',
    designation: 'IT Support',
    department: 'maintenance',
    sector: 'maintenance',
  },
  {
    key: 'security',
    name: 'Capt. Arjun Verma',
    email: 'security@institution.edu',
    role: 'security',
    designation: 'Security Officer',
    department: 'security',
    sector: 'security',
  },
  {
    key: 'guard',
    name: 'Manjunath Naik',
    email: 'guard@institution.edu',
    role: 'security',
    designation: 'Guard',
    department: 'security',
    sector: 'security',
  },
  {
    key: 'maintSup',
    name: 'Sandeep Kulkarni',
    email: 'maintenance.manager@institution.edu',
    role: 'maintenance',
    designation: 'Maintenance Supervisor',
    department: 'maintenance',
    sector: 'maintenance',
  },
  {
    key: 'maintWorker',
    name: 'Karthik Poojary',
    email: 'maintenance.worker@institution.edu',
    role: 'maintenance',
    designation: 'Maintenance Worker',
    department: 'maintenance',
    sector: 'maintenance',
  },
  {
    key: 'tpo',
    name: 'Prof. Rajiv Menon',
    email: 'tpo@institution.edu',
    role: 'hod',
    designation: 'TPO',
    department: 'placement',
    sector: 'placement',
  },
  {
    key: 'placementCoord',
    name: 'Prof. Sneha Kapoor',
    email: 'placement.coord@institution.edu',
    role: 'faculty',
    designation: 'Department Placement Coordinator',
    department: 'placement',
    sector: 'placement',
  },
  {
    key: 'chiefWarden',
    name: 'Dr. Arvind Shetty',
    email: 'chief.warden@institution.edu',
    role: 'hod',
    designation: 'Chief Warden',
    department: 'hostel',
    sector: 'hostel',
  },
  {
    key: 'warden',
    name: 'Nandini Verma',
    email: 'warden@institution.edu',
    role: 'maintenance',
    designation: 'Resident Warden',
    department: 'hostel',
    sector: 'hostel',
    assignedClass: 'Block-A',
  },
  {
    key: 'hostelOffice',
    name: 'Mahesh Gowda',
    email: 'hostel.supervisor@institution.edu',
    role: 'maintenance',
    designation: 'Hostel Office Staff',
    department: 'hostel',
    sector: 'hostel',
  },
  {
    key: 'chiefLibrarian',
    name: 'Dr. Padma Iyengar',
    email: 'chief.librarian@institution.edu',
    role: 'hod',
    designation: 'Chief Librarian',
    department: 'library',
    sector: 'library',
  },
  {
    key: 'libraryStaff',
    name: 'Kiran Joshi',
    email: 'library.assistant@institution.edu',
    role: 'tech_staff',
    designation: 'Library Staff',
    department: 'library',
    sector: 'library',
  },
  {
    key: 'canteenManager',
    name: 'Vikramjit Singh',
    email: 'canteen.manager@institution.edu',
    role: 'hod',
    designation: 'Canteen Manager',
    department: 'canteen',
    sector: 'canteen',
  },
  {
    key: 'canteenCounter',
    name: 'Ramesh Bhandari',
    email: 'canteen.counter@institution.edu',
    role: 'maintenance',
    designation: 'Counter Staff',
    department: 'canteen',
    sector: 'canteen',
  },
  {
    key: 'canteenKitchen',
    name: 'Suresh Gowda',
    email: 'canteen.kitchen@institution.edu',
    role: 'maintenance',
    designation: 'Kitchen Staff',
    department: 'canteen',
    sector: 'canteen',
  },
];

/**
 * Idempotently guarantees the 4 authorized Google demo jury accounts exist in MongoDB
 * with populated ISE/Section-A student profiles and Google OAuth enabled.
 */
export const ensureDemoAccountsSeeded = async () => {
  try {
    let createdCount = 0;
    const accountIds = [];

    for (const acc of DEMO_JURY_ACCOUNTS) {
      const normalizedEmail = acc.email.toLowerCase().trim();
      let doc = await User.findOne({ email: normalizedEmail });
      if (!doc) {
        doc = await User.create({
          ...acc,
          email: normalizedEmail,
          authProvider: 'google',
          emailVerified: true,
          isActive: true,
        });
        createdCount += 1;
      } else if (!doc.department || !doc.year || !doc.section) {
        doc.department = doc.department || acc.department;
        doc.sector = doc.sector || acc.sector;
        doc.section = doc.section || acc.section;
        doc.year = doc.year || acc.year;
        doc.rollNo = doc.rollNo || acc.rollNo;
        doc.authProvider = 'google';
        doc.emailVerified = true;
        await doc.save();
      }
      accountIds.push(doc._id);
    }

    if (createdCount > 0) {
      console.log(`[Bootstrap] Provisioned ${createdCount} authorized demo Gmail account(s).`);
    }
    return accountIds;
  } catch (err) {
    console.error('[Demo Accounts Bootstrap Error]:', err.message);
    return [];
  }
};

/**
 * Idempotently ensures the full institutional staff directory, workflow rules,
 * policies, classrooms, timetable, upcoming events, visitors, tickets, and sample
 * multi-sector workflows exist in MongoDB so no UI dropdown or role dashboard renders empty.
 */
export const ensureInstitutionalDemoEnvironment = async () => {
  try {
    const demoStudentIds = await ensureDemoAccountsSeeded();

    // 1. Ensure institutional role/directory user accounts exist without overwriting existing accounts
    const staffMap = {};
    let staffCreated = 0;

    for (const item of INSTITUTIONAL_STAFF_ACCOUNTS) {
      const normalizedEmail = item.email.toLowerCase().trim();
      let existing = await User.findOne({ email: normalizedEmail });
      if (!existing) {
        existing = await User.create({
          name: item.name,
          email: normalizedEmail,
          password: crypto.randomBytes(18).toString('hex'),
          role: item.role,
          designation: item.designation,
          department: item.department,
          sector: item.sector,
          committees: item.committees || [],
          assignedClass: item.assignedClass || '',
          isActive: true,
        });
        staffCreated += 1;
      } else {
        // Keep designation/sector/committees complete if previously empty
        let changed = false;
        if (!existing.designation && item.designation) {
          existing.designation = item.designation;
          changed = true;
        }
        if (!existing.sector && item.sector) {
          existing.sector = item.sector;
          changed = true;
        }
        if (item.committees?.length && (!existing.committees || existing.committees.length === 0)) {
          existing.committees = item.committees;
          changed = true;
        }
        if (changed) await existing.save();
      }
      staffMap[item.key] = existing;
    }

    if (staffCreated > 0) {
      console.log(`[Bootstrap] Ensured ${staffCreated} institutional staff directory/persona user(s).`);
    }

    // Link CA / TG accounts to demo students so mentee queues populate cleanly
    if (demoStudentIds.length > 0) {
      for (const mentorKey of ['caIse', 'tgIse']) {
        const mentor = staffMap[mentorKey];
        if (mentor) {
          const existingStrs = new Set((mentor.assignedStudents || []).map((id) => id.toString()));
          const additions = demoStudentIds.filter((id) => !existingStrs.has(id.toString()));
          if (additions.length > 0) {
            mentor.assignedStudents = [...(mentor.assignedStudents || []), ...additions];
            await mentor.save();
          }
        }
      }
    }

    const adminUser = staffMap.admin || staffMap.principal;
    const primaryStudentId = demoStudentIds[0] || staffMap.faculty1?._id;

    // 2. Departments
    for (const dept of INSTITUTIONAL_DEPARTMENTS) {
      const exists = await Department.exists({ slug: dept.slug });
      if (!exists) {
        await Department.create({
          ...dept,
          head: staffMap.hod?._id || null,
          headDesignation: 'Head of Department',
        }).catch(() => {});
      }
    }

    // 3. WorkflowRules & Policies & Grievance Committee
    for (const rule of DEFAULT_WORKFLOW_RULES) {
      const exists = await WorkflowRule.exists({ name: rule.name });
      if (!exists) {
        await WorkflowRule.create({ ...rule, updatedBy: adminUser?._id }).catch(() => {});
      }
    }

    if ((await Policy.countDocuments()) === 0) {
      await Policy.insertMany(
        DEFAULT_POLICIES.map((p) => ({ ...p, uploadedBy: adminUser?._id }))
      ).catch(() => {});
    }

    if (staffMap.dean && staffMap.faculty2) {
      const commExists = await Committee.exists({ slug: 'grievance' });
      if (!commExists) {
        await Committee.create({
          name: 'Grievance Committee',
          slug: 'grievance',
          description: 'Confidential committee for academic & sensitive grievances.',
          chair: staffMap.dean._id,
          members: [staffMap.dean._id, staffMap.faculty2._id],
          isActive: true,
        }).catch(() => {});
      }
    }

    // 4. Classrooms & Timetable
    let classrooms = await Classroom.find().limit(10);
    if (classrooms.length === 0) {
      classrooms = await Classroom.insertMany([
        {
          roomNo: 'LH-101',
          building: 'Lecture Hall Complex',
          floor: 1,
          capacity: 120,
          type: 'lecture',
          facilities: ['Projector', 'AC', 'Smart Board'],
        },
        {
          roomNo: 'LH-105',
          building: 'Lecture Hall Complex',
          floor: 1,
          capacity: 90,
          type: 'lecture',
          facilities: ['Projector', 'Wi-Fi', 'Microphone'],
        },
        {
          roomNo: 'ISE-LAB-1',
          building: 'ISE Academic Block',
          floor: 2,
          capacity: 60,
          type: 'lab',
          facilities: ['60 Workstations', 'Projector', 'AC'],
        },
        {
          roomNo: 'MAIN-AUDI',
          building: 'Auditorium',
          floor: 0,
          capacity: 500,
          type: 'seminar',
          facilities: ['Stage Audio', 'Projector', 'AC'],
        },
      ]);
    }

    if ((await Timetable.countDocuments()) === 0 && classrooms.length > 0 && staffMap.faculty1) {
      const mainRoom = classrooms[0]._id;
      const labRoom = classrooms[Math.min(2, classrooms.length - 1)]._id;
      const slots = [
        { dayOfWeek: 1, subject: 'Cloud Computing & Distributed Systems', startTime: '09:00', endTime: '10:30', faculty: staffMap.faculty1._id, classroom: mainRoom },
        { dayOfWeek: 2, subject: 'Software Engineering & Workflows', startTime: '10:45', endTime: '12:15', faculty: (staffMap.caIse || staffMap.faculty1)._id, classroom: mainRoom },
        { dayOfWeek: 3, subject: 'Full-Stack Lab Practice', startTime: '14:00', endTime: '16:00', faculty: (staffMap.tgIse || staffMap.faculty1)._id, classroom: labRoom },
        { dayOfWeek: 4, subject: 'Data & Security Governance', startTime: '09:00', endTime: '10:30', faculty: staffMap.faculty1._id, classroom: mainRoom },
        { dayOfWeek: 5, subject: 'Placement Readiness Seminar', startTime: '11:00', endTime: '12:30', faculty: (staffMap.placementCoord || staffMap.faculty1)._id, classroom: mainRoom },
        { dayOfWeek: 6, subject: 'Project Review Clinic', startTime: '10:00', endTime: '11:30', faculty: (staffMap.caIse || staffMap.faculty1)._id, classroom: mainRoom },
      ];
      await Timetable.insertMany(
        slots.map((s) => ({
          ...s,
          department: 'ISE',
          year: 3,
          section: 'A',
          status: 'active',
        }))
      ).catch(() => {});
    }

    // 5. Upcoming Campus Events (guarantee future-dated events exist for announcements & Events pages)
    const upcomingCount = await Event.countDocuments({
      isCancelled: false,
      startAt: { $gte: new Date() },
    });
    if (upcomingCount === 0 && staffMap.faculty1) {
      await Event.insertMany([
        {
          title: 'CoreFlow AI & Cloud Summit 2026',
          description: 'Department symposium covering institutional AI workflows, cloud architecture, and systems security.',
          category: 'technical',
          venue: 'Main Campus Auditorium',
          startAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          endAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000),
          organizer: staffMap.faculty1._id,
          capacity: 250,
          registrationDeadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          targetDepartments: ['ISE', 'CSE'],
          qrSecret: 'cf_summit_demo_2026',
        },
        {
          title: 'Placement Drive Briefing: Acme Cloud Systems',
          description: 'Pre-placement talk, eligibility check, and coding round orientation for final and pre-final students.',
          category: 'academic',
          venue: 'LH-101 · Lecture Hall Complex',
          startAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
          endAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
          organizer: (staffMap.tpo || staffMap.faculty1)._id,
          capacity: 150,
          registrationDeadline: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
          targetDepartments: ['ISE', 'CSE', 'ECE'],
          qrSecret: 'cf_tpo_drive_2026',
        },
        {
          title: 'BuildForCampus 24h Hackathon Workshop',
          description: 'Hands-on mentoring sprint on smart-campus automation, IoT energy monitoring, and accessibility.',
          category: 'workshop',
          venue: 'ISE-LAB-1 · ISE Academic Block',
          startAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          endAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 5 * 60 * 60 * 1000),
          organizer: (staffMap.caIse || staffMap.faculty1)._id,
          capacity: 80,
          registrationDeadline: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000),
          targetDepartments: ['ISE'],
          qrSecret: 'cf_hackathon_2026',
        },
      ]).catch(() => {});
    }

    // 6. Visitors & LostFoundItems (Gate & Campus Security)
    if ((await Visitor.countDocuments()) === 0 && staffMap.hod && staffMap.security) {
      await Visitor.insertMany([
        {
          name: 'Rohan Malhotra (Industry Speaker)',
          phone: '+91 9845011223',
          email: 'rohan.speaker@example.com',
          purpose: 'Cloud Summit Keynote Guest Lecture',
          personToMeet: staffMap.hod._id,
          idProofType: 'National ID',
          idProofNumber: 'IND-8841-2201',
          passCode: 'VIS-DEMO-101',
          preRegistered: true,
          expectedDate: new Date(),
          status: 'expected',
          registeredBy: staffMap.faculty1?._id || staffMap.security._id,
        },
        {
          name: 'Anjali Deshmukh (Recruiter)',
          phone: '+91 9845099887',
          email: 'anjali.hr@example.com',
          purpose: 'Campus Placement Coordinator Meeting',
          personToMeet: (staffMap.tpo || staffMap.hod)._id,
          idProofType: 'Driver License',
          idProofNumber: 'DL-04-99321',
          passCode: 'VIS-DEMO-102',
          preRegistered: true,
          expectedDate: new Date(),
          status: 'checked_in',
          checkInTime: new Date(Date.now() - 45 * 60 * 1000),
          registeredBy: staffMap.security._id,
        },
      ]).catch(() => {});
    }

    if ((await LostFoundItem.countDocuments()) === 0 && primaryStudentId) {
      await LostFoundItem.insertMany([
        {
          type: 'found',
          title: 'Campus Smart ID Card (ISE Dept)',
          category: 'id_cards',
          description: 'Found near Lecture Hall Complex staircase.',
          dateOccurred: new Date(Date.now() - 24 * 60 * 60 * 1000),
          location: 'Lecture Hall Complex',
          reportedBy: staffMap.guard?._id || primaryStudentId,
          status: 'reported',
          keywords: ['id', 'card', 'ise', 'lhc'],
        },
        {
          type: 'lost',
          title: '65W USB-C Laptop Charger',
          category: 'electronics',
          description: 'Black Lenovo USB-C adapter left in ISE-LAB-1 Desk 12.',
          dateOccurred: new Date(Date.now() - 12 * 60 * 60 * 1000),
          location: 'ISE Academic Block — LAB 1',
          reportedBy: primaryStudentId,
          status: 'reported',
          keywords: ['charger', 'usb-c', 'laptop', 'lab'],
        },
      ]).catch(() => {});
    }

    // 7. Maintenance / IT Complaints
    if ((await Complaint.countDocuments()) === 0 && primaryStudentId && staffMap.techStaff) {
      await Complaint.insertMany([
        {
          ticketId: 'CMP-DEMO-101',
          raisedBy: primaryStudentId,
          category: 'internet',
          building: 'ISE Academic Block',
          room: 'ISE-LAB-1',
          description: 'Rack switch port 14-18 showing intermittent packet loss.',
          priority: 'high',
          status: 'assigned',
          assignedTo: staffMap.techStaff._id,
          slaDueAt: calculateSlaDueAt('high'),
          escalated: false,
          timeline: [{ status: 'assigned', by: staffMap.office?._id || adminUser?._id, remark: 'Assigned to IT Support', at: new Date() }],
        },
        {
          ticketId: 'CMP-DEMO-102',
          raisedBy: staffMap.faculty1?._id || primaryStudentId,
          category: 'electrical',
          building: 'Lecture Hall Complex',
          room: 'LH-105',
          description: 'Overhead projector HDMI splitter requires replacement.',
          priority: 'medium',
          status: 'in_progress',
          assignedTo: (staffMap.maintWorker || staffMap.techStaff)._id,
          slaDueAt: calculateSlaDueAt('medium'),
          escalated: false,
          timeline: [{ status: 'in_progress', by: (staffMap.maintWorker || staffMap.techStaff)._id, remark: 'Inspecting ceiling junction', at: new Date() }],
        },
        {
          ticketId: 'CMP-DEMO-103',
          raisedBy: primaryStudentId,
          category: 'plumbing',
          building: 'Boys Hostel Block A',
          room: 'Floor 2 Washroom',
          description: 'Slow cold-water tap leak near sink #2.',
          priority: 'low',
          status: 'submitted',
          slaDueAt: calculateSlaDueAt('low'),
          escalated: false,
          timeline: [{ status: 'submitted', by: primaryStudentId, remark: 'Submitted from hostel', at: new Date() }],
        },
      ]).catch(() => {});
    }

    // 8. Multi-Sector Sample Requests & ApprovalSteps (gives every role rich workflow items)
    if ((await Request.countDocuments()) === 0 && primaryStudentId && staffMap.hod) {
      const demoWorkflowSeeds = [
        {
          requestId: 'REQ-DEMO-EVT1',
          type: 'student_event',
          title: 'Open-Source Cloud Hackathon 2026',
          department: 'ISE',
          sector: 'education',
          requester: primaryStudentId,
          approver: staffMap.caIse || staffMap.faculty1,
          approverRole: 'faculty',
          stepLabel: 'Class Advisor / Faculty Endorsement',
          order: 1,
          details: { venue: 'Main Campus Auditorium', capacity: 200 },
        },
        {
          requestId: 'REQ-DEMO-EVT2',
          type: 'student_event',
          title: 'Department Robotics Workshop',
          department: 'ISE',
          sector: 'education',
          requester: primaryStudentId,
          approver: staffMap.hod,
          approverRole: 'hod',
          stepLabel: 'HOD Approval',
          order: 2,
          details: { venue: 'ISE-LAB-1', capacity: 60 },
        },
        {
          requestId: 'REQ-DEMO-ATT1',
          type: 'attendance_correction',
          title: 'Hackathon Duty Attendance Credit (ISE-3A)',
          department: 'ISE',
          sector: 'education',
          requester: primaryStudentId,
          approver: staffMap.caIse || staffMap.faculty1,
          approverRole: 'faculty',
          stepLabel: 'Class Advisor Verification',
          order: 1,
          details: { subject: 'Cloud Computing', missedDate: new Date().toISOString().slice(0, 10) },
        },
        {
          requestId: 'REQ-DEMO-PUR1',
          type: 'purchase',
          title: 'Server Rack & GPU Workstations Expansion',
          department: 'ISE',
          sector: 'administration',
          amount: 145000,
          requester: staffMap.hod._id,
          approver: staffMap.management,
          approverRole: 'management',
          stepLabel: 'Managing Trust Sanction (> ₹100,000)',
          order: 5,
          escalated: true,
          details: { vendorName: 'NextGen Compute Labs' },
        },
        {
          requestId: 'REQ-DEMO-PUR2',
          type: 'purchase',
          title: 'Department IoT Sensor Kits Procurement',
          department: 'ISE',
          sector: 'office',
          amount: 42000,
          requester: staffMap.faculty1._id,
          approver: staffMap.principal,
          approverRole: 'principal',
          stepLabel: 'Principal Approval',
          order: 4,
          details: { vendorName: 'Campus Electronics Co.' },
        },
        {
          requestId: 'REQ-DEMO-CERT1',
          type: 'certificate_request',
          title: 'Bonafide & Passport Verification Certificate',
          department: 'office',
          sector: 'office',
          requester: primaryStudentId,
          approver: staffMap.registrar || staffMap.office,
          approverRole: 'office',
          stepLabel: 'Registrar / Office Superintendent Issuance',
          order: 1,
          details: { certificateType: 'Bonafide Certificate' },
        },
        {
          requestId: 'REQ-DEMO-LIB1',
          type: 'library_book',
          title: 'Designing Data-Intensive Applications (10 Copies)',
          department: 'library',
          sector: 'library',
          requester: staffMap.faculty1._id,
          approver: staffMap.chiefLibrarian || staffMap.hod,
          approverRole: 'hod',
          stepLabel: 'Chief Librarian Acquisition Review',
          order: 2,
          details: { bookTitle: 'Designing Data-Intensive Applications', copies: 10 },
        },
        {
          requestId: 'REQ-DEMO-PLC1',
          type: 'placement_activity',
          title: 'Acme Cloud Pre-Placement Drive & Coding Test',
          department: 'placement',
          sector: 'placement',
          requester: (staffMap.placementCoord || staffMap.faculty1)._id,
          approver: staffMap.tpo || staffMap.hod,
          approverRole: 'hod',
          stepLabel: 'TPO Drive Approval',
          order: 2,
          details: { companyName: 'Acme Cloud Systems', expectedStudents: 140 },
        },
        {
          requestId: 'REQ-DEMO-HST1',
          type: 'hostel_leave',
          title: 'Weekend Outstation Home Leave (Block-A)',
          department: 'hostel',
          sector: 'hostel',
          requester: primaryStudentId,
          approver: staffMap.warden || staffMap.chiefWarden,
          approverRole: 'maintenance',
          stepLabel: 'Resident Warden Verification',
          order: 1,
          details: { hostelBlock: 'Block-A', roomNumber: 'A-204' },
        },
        {
          requestId: 'REQ-DEMO-HST2',
          type: 'hostel_leave',
          title: 'Internship Relocation Outpass Extension',
          department: 'hostel',
          sector: 'hostel',
          requester: primaryStudentId,
          approver: staffMap.chiefWarden || staffMap.hod,
          approverRole: 'hod',
          stepLabel: 'Chief Warden Approval',
          order: 2,
          details: { hostelBlock: 'Block-B', roomNumber: 'B-112' },
        },
        {
          requestId: 'REQ-DEMO-VIS1',
          type: 'visitor_entry',
          title: 'External Accreditation Auditor Entry Pass',
          department: 'security',
          sector: 'security',
          requester: staffMap.hod._id,
          approver: staffMap.security,
          approverRole: 'security',
          stepLabel: 'Security Officer Gate Clearance',
          order: 1,
          details: { visitorName: 'Dr. Ramesh Rao (NAAC Peer Team)', personToMeet: 'Dr. Evelyn Shaw (Principal)' },
        },
        {
          requestId: 'REQ-DEMO-CAN1',
          type: 'canteen_complaint',
          title: 'Catering Prep Check: Tech Summit 150 Lunch Boxes',
          department: 'canteen',
          sector: 'canteen',
          requester: staffMap.faculty1._id,
          approver: staffMap.canteenManager || staffMap.hod,
          approverRole: 'hod',
          stepLabel: 'Canteen Manager Catering Schedule Approval',
          order: 2,
          details: { headcount: 150, pickupTime: '12:30 PM - 01:15 PM' },
        },
        {
          requestId: 'REQ-DEMO-GRV1',
          type: 'sensitive_grievance',
          title: 'Confidential Evaluation Review Grievance',
          department: 'ISE',
          sector: 'education',
          isSensitive: true,
          requester: primaryStudentId,
          approver: staffMap.faculty2 || staffMap.dean,
          approverRole: 'faculty',
          stepLabel: 'Grievance Committee Confidential Review',
          order: 1,
          details: { confidentialSummary: 'Restricted strictly to Grievance Committee.' },
        },
      ];

      for (const wf of demoWorkflowSeeds) {
        if (!wf.approver?._id || !wf.requester) continue;
        const reqDoc = await Request.create({
          requestId: wf.requestId,
          type: wf.type,
          title: wf.title,
          rawText: wf.title,
          requester: wf.requester,
          department: wf.department,
          sector: wf.sector,
          amount: wf.amount || 0,
          isSensitive: Boolean(wf.isSensitive),
          status: wf.escalated ? 'escalated' : 'in_review',
          currentStepOrder: wf.order,
          escalated: Boolean(wf.escalated),
          deadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
          details: wf.details || {},
        });

        await ApprovalStep.create({
          request: reqDoc._id,
          approver: wf.approver._id,
          approverRole: wf.approverRole,
          stepLabel: wf.stepLabel,
          order: wf.order,
          decision: 'pending',
          escalated: Boolean(wf.escalated),
          deadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
      }
    }

    // 9. Notifications & AuditLogs
    if ((await Notification.countDocuments()) === 0 && primaryStudentId) {
      await Notification.insertMany([
        {
          user: primaryStudentId,
          title: 'Welcome to CoreFlow Institutional Workspace',
          message: 'Your campus workflows, attendance, events, and Order Food portal are active.',
          type: 'system',
          link: '/home',
        },
        {
          user: staffMap.hod?._id || primaryStudentId,
          title: 'Pending HOD Review: Robotics Workshop',
          message: 'REQ-DEMO-EVT2 requires department endorsement.',
          type: 'approval',
          link: '/approvals/pending',
        },
      ]).catch(() => {});
    }

    if ((await AuditLog.countDocuments()) === 0 && adminUser) {
      await AuditLog.insertMany([
        {
          actor: adminUser._id,
          action: 'SYSTEM_BOOTSTRAP_READY',
          entity: 'WorkflowRule',
          meta: { message: 'CoreFlow deterministic rules and institutional directory verified.' },
          ip: '127.0.0.1',
        },
      ]).catch(() => {});
    }
  } catch (err) {
    console.error('[Institutional Demo Bootstrap Error]:', err.message);
  }
};
