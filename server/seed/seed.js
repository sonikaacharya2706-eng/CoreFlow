import crypto from 'crypto';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load environment variables
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });

// Import models
import User from '../models/User.js';
import Classroom from '../models/Classroom.js';
import Timetable from '../models/Timetable.js';
import RoomBooking from '../models/RoomBooking.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Claim from '../models/Claim.js';
import AttendanceSession from '../models/AttendanceSession.js';
import AttendanceRecord from '../models/AttendanceRecord.js';
import Visitor from '../models/Visitor.js';
import Complaint from '../models/Complaint.js';
import Event from '../models/Event.js';
import EventRegistration from '../models/EventRegistration.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import TimetableImage from '../models/TimetableImage.js';
import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import WorkflowRule from '../models/WorkflowRule.js';
import Policy from '../models/Policy.js';
import Committee from '../models/Committee.js';
import Delegation from '../models/Delegation.js';
import Department from '../models/Department.js';
import MenuItem from '../models/MenuItem.js';
import CanteenOrder from '../models/CanteenOrder.js';
import Payment from '../models/Payment.js';

import File from '../models/File.js';

import { extractKeywords } from '../services/matchingService.js';
import { generateVisitorPassCode } from '../services/attendanceCrypto.js';
import { calculateSlaDueAt } from '../services/slaCron.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';
import { DEFAULT_MENU_ITEMS } from '../workflows/defaultMenuItems.js';
import { ensureDemoAccountsSeeded } from '../services/demoBootstrapService.js';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/smart_campus';

const resolveAccountPassword = (envKey) => {
  const configured = process.env[envKey];
  if (configured && configured.trim().length >= 8) {
    return configured.trim();
  }
  return crypto.randomBytes(18).toString('base64url');
};

const seedDatabase = async () => {
  try {
    console.log('[Seed] Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('[Seed] Connected.');

    // Safe to run once: check if database is already seeded
    const existingAdmin = await User.findOne({ email: 'admin@institution.edu' });
    const isForce = process.argv.includes('--force') || process.env.SEED_FORCE === 'true';

    if (existingAdmin && !isForce) {
      console.log('[Seed] Database is already initialized (admin@institution.edu exists). Skipping seed to preserve data.');
      console.log('[Seed] To refresh demo data, run npm run seed -- --force only against a demo database; this clears existing collections.');
      process.exit(0);
    }

    console.log('[Seed] Clearing existing collections...');

    // Wipe collections
    await Promise.all([
      User.deleteMany(),
      Classroom.deleteMany(),
      Timetable.deleteMany(),
      RoomBooking.deleteMany(),
      LostFoundItem.deleteMany(),
      Claim.deleteMany(),
      AttendanceSession.deleteMany(),
      AttendanceRecord.deleteMany(),
      Visitor.deleteMany(),
      Complaint.deleteMany(),
      Event.deleteMany(),
      EventRegistration.deleteMany(),
      Notification.deleteMany(),
      AuditLog.deleteMany(),
      File.deleteMany(),
      TimetableImage.deleteMany(),
      Request.deleteMany(),
      ApprovalStep.deleteMany(),
      WorkflowRule.deleteMany(),
      Policy.deleteMany(),
      Committee.deleteMany(),
      Delegation.deleteMany(),
      Department.deleteMany(),
      MenuItem.deleteMany(),
      CanteenOrder.deleteMany(),
      Payment.deleteMany(),
    ]);

    console.log('[Seed] Database wiped. Seeding new initial data...');

    // 1. ACCOUNTS (All 11 institutional roles + hierarchy + committee memberships)

    // System Admin (IT role outside approval chain)
    const admin = await User.create({
      name: 'System Administrator',
      email: 'admin@institution.edu',
      password: resolveAccountPassword('SEED_PWD_ADMIN'),
      role: 'admin',
      designation: 'System Admin',
      department: 'IT Operations',
      phone: '+91 9000000000',
    });

    // Management (Trust Member)
    const management = await User.create({
      name: 'Dr. Arthur Pendelton',
      email: 'management@institution.edu',
      password: resolveAccountPassword('SEED_PWD_MANAGEMENT'),
      role: 'management',
      designation: 'Trust Member',
      department: 'Managing Trust',
      phone: '+91 9000000010',
    });

    // Principal
    const principal = await User.create({
      name: 'Dr. Evelyn Shaw',
      email: 'principal@institution.edu',
      password: resolveAccountPassword('SEED_PWD_PRINCIPAL'),
      role: 'principal',
      designation: 'Principal',
      reportsTo: management._id,
      department: 'Administration',
      phone: '+91 9000000011',
    });

    // Dean
    const dean = await User.create({
      name: 'Dr. Vikramaditya Rao',
      email: 'dean@institution.edu',
      password: resolveAccountPassword('SEED_PWD_DEAN'),
      role: 'dean',
      designation: 'Dean',
      reportsTo: principal._id,
      committees: ['grievance'],
      department: 'Academics',
      phone: '+91 9000000012',
    });

    // HOD (Department Head - ISE)
    const hod = await User.create({
      name: 'Dr. Kiran Hegde',
      email: 'hod.ise@institution.edu',
      password: resolveAccountPassword('SEED_PWD_HOD'),
      role: 'hod',
      designation: 'Head of Department',
      reportsTo: dean._id,
      department: 'ISE',
      phone: '+91 9000000013',
    });

    // Office (Parallel office track)
    const office = await User.create({
      name: 'Suresh Deshpande',
      email: 'office@institution.edu',
      password: resolveAccountPassword('SEED_PWD_OFFICE'),
      role: 'office',
      designation: 'Administrative Officer',
      reportsTo: principal._id,
      department: 'Campus Office',
      phone: '+91 9000000014',
    });

    const officeSup = await User.create({
      name: 'Lakshmi Narayan',
      email: 'office.super@institution.edu',
      password: resolveAccountPassword('SEED_PWD_OFFICE_SUP'),
      role: 'office',
      designation: 'Office Superintendent',
      reportsTo: office._id,
      department: 'Campus Office',
      phone: '+91 9000000015',
    });

    // Faculty (Dummy Institutional Accounts; faculty2 sits on the grievance committee)
    const faculty1 = await User.create({
      name: 'Dr. Jordan Mercer',
      email: 'faculty1@institution.edu',
      password: resolveAccountPassword('SEED_PWD_FACULTY1'),
      role: 'faculty',
      designation: 'Professor',
      reportsTo: hod._id,
      department: 'ISE',
      phone: '+91 9000000001',
    });

    const faculty2 = await User.create({
      name: 'Prof. Elena Vance',
      email: 'faculty2@institution.edu',
      password: resolveAccountPassword('SEED_PWD_FACULTY2'),
      role: 'faculty',
      designation: 'Associate Professor',
      reportsTo: hod._id,
      committees: ['grievance'],
      department: 'ISE',
      phone: '+91 9000000002',
    });

    const faculty3 = await User.create({
      name: 'Prof. Marcus Cole',
      email: 'faculty3@institution.edu',
      password: resolveAccountPassword('SEED_PWD_FACULTY3'),
      role: 'faculty',
      designation: 'CA',
      reportsTo: hod._id,
      department: 'ISE',
      sector: 'education',
      assignedClass: 'ISE-3A',
      phone: '+91 9000000003',
    });

    const faculty4 = await User.create({
      name: 'Prof. Hannah Sterling',
      email: 'faculty4@institution.edu',
      password: resolveAccountPassword('SEED_PWD_FACULTY4'),
      role: 'faculty',
      designation: 'TG',
      reportsTo: hod._id,
      department: 'ISE',
      sector: 'education',
      assignedClass: 'ISE-3A',
      phone: '+91 9000000004',
    });

    // Sector Heads & Coordinators (Placement, Hostel, Library, Canteen, Office, Security, Maintenance)
    const registrar = await User.create({
      name: 'Dr. Meenakshi Rao',
      email: 'registrar@institution.edu',
      password: resolveAccountPassword('SEED_PWD_REGISTRAR'),
      role: 'office',
      designation: 'Registrar',
      reportsTo: principal._id,
      department: 'office',
      sector: 'office',
      phone: '+91 9000000020',
    });

    const officeAssistant = await User.create({
      name: 'Prakash Kulkarni',
      email: 'office.assistant@institution.edu',
      password: resolveAccountPassword('SEED_PWD_OFFICE_ASST'),
      role: 'office',
      designation: 'Office Assistant',
      reportsTo: registrar._id,
      department: 'office',
      sector: 'office',
      phone: '+91 9000000021',
    });

    const tpo = await User.create({
      name: 'Prof. Rajiv Menon',
      email: 'tpo@institution.edu',
      password: resolveAccountPassword('SEED_PWD_TPO'),
      role: 'hod',
      designation: 'TPO',
      reportsTo: principal._id,
      department: 'placement',
      sector: 'placement',
      phone: '+91 9000000022',
    });

    const placementCoordinator = await User.create({
      name: 'Prof. Sneha Kapoor',
      email: 'placement.coord@institution.edu',
      password: resolveAccountPassword('SEED_PWD_PLACEMENT_COORD'),
      role: 'faculty',
      designation: 'Placement Coordinator',
      reportsTo: tpo._id,
      department: 'placement',
      sector: 'placement',
      phone: '+91 9000000023',
    });

    const chiefWarden = await User.create({
      name: 'Dr. Arvind Shetty',
      email: 'chief.warden@institution.edu',
      password: resolveAccountPassword('SEED_PWD_CHIEF_WARDEN'),
      role: 'hod',
      designation: 'Chief Warden',
      reportsTo: principal._id,
      department: 'hostel',
      sector: 'hostel',
      phone: '+91 9000000024',
    });

    const residentWarden = await User.create({
      name: 'Nandini Verma',
      email: 'warden@institution.edu',
      password: resolveAccountPassword('SEED_PWD_RESIDENT_WARDEN'),
      role: 'maintenance',
      designation: 'Resident Warden',
      reportsTo: chiefWarden._id,
      department: 'hostel',
      sector: 'hostel',
      phone: '+91 9000000025',
    });

    const hostelSupervisor = await User.create({
      name: 'Mahesh Gowda',
      email: 'hostel.supervisor@institution.edu',
      password: resolveAccountPassword('SEED_PWD_HOSTEL_SUP'),
      role: 'maintenance',
      designation: 'Hostel Supervisor',
      reportsTo: chiefWarden._id,
      department: 'hostel',
      sector: 'hostel',
      phone: '+91 9000000026',
    });

    const chiefLibrarian = await User.create({
      name: 'Dr. Padma Iyengar',
      email: 'chief.librarian@institution.edu',
      password: resolveAccountPassword('SEED_PWD_LIBRARIAN'),
      role: 'hod',
      designation: 'Chief Librarian',
      reportsTo: dean._id,
      department: 'library',
      sector: 'library',
      phone: '+91 9000000027',
    });

    const libraryAssistant = await User.create({
      name: 'Kiran Joshi',
      email: 'library.assistant@institution.edu',
      password: resolveAccountPassword('SEED_PWD_LIB_ASST'),
      role: 'tech_staff',
      designation: 'Library Assistant',
      reportsTo: chiefLibrarian._id,
      department: 'library',
      sector: 'library',
      phone: '+91 9000000028',
    });

    const canteenManager = await User.create({
      name: 'Vikramjit Singh',
      email: 'canteen.manager@institution.edu',
      password: resolveAccountPassword('SEED_PWD_CANTEEN_MGR'),
      role: 'hod',
      designation: 'Canteen Manager',
      reportsTo: office._id,
      department: 'canteen',
      sector: 'canteen',
      phone: '+91 9000000029',
    });

    const canteenSupervisor = await User.create({
      name: 'Anita Desai',
      email: 'canteen.supervisor@institution.edu',
      password: resolveAccountPassword('SEED_PWD_CANTEEN_SUP'),
      role: 'maintenance',
      designation: 'Canteen Supervisor',
      reportsTo: canteenManager._id,
      department: 'canteen',
      sector: 'canteen',
      phone: '+91 9000000030',
    });

    const canteenCounter = await User.create({
      name: 'Ramesh Bhandari',
      email: 'canteen.counter@institution.edu',
      password: resolveAccountPassword('SEED_PWD_CANTEEN_COUNTER'),
      role: 'maintenance',
      designation: 'Counter Staff',
      reportsTo: canteenManager._id,
      department: 'canteen',
      sector: 'canteen',
      phone: '+91 9000000035',
    });

    const canteenKitchen = await User.create({
      name: 'Suresh Gowda',
      email: 'canteen.kitchen@institution.edu',
      password: resolveAccountPassword('SEED_PWD_CANTEEN_KITCHEN'),
      role: 'maintenance',
      designation: 'Kitchen Staff',
      reportsTo: canteenManager._id,
      department: 'canteen',
      sector: 'canteen',
      phone: '+91 9000000036',
    });

    const maintenanceManager = await User.create({
      name: 'Sandeep Kulkarni',
      email: 'maintenance.manager@institution.edu',
      password: resolveAccountPassword('SEED_PWD_MAINT_MGR'),
      role: 'hod',
      designation: 'Maintenance Manager',
      reportsTo: office._id,
      department: 'maintenance',
      sector: 'maintenance',
      phone: '+91 9000000031',
    });

    // Tech Staff
    const techStaff = await User.create({
      name: 'Ramesh Nair',
      email: 'techstaff@institution.edu',
      password: resolveAccountPassword('SEED_PWD_TECH_STAFF'),
      role: 'tech_staff',
      designation: 'Lab and Technical Support',
      reportsTo: hod._id,
      department: 'ISE',
      phone: '+91 9000000016',
    });

    // Students (15 Dummy Institutional Student Accounts)
    const studentData = [
      { name: 'Aarav Menon', email: 'student01@institution.edu', rollNo: 'INST26001', year: 3, phone: '+91 9000010001' },
      { name: 'Diya Nair', email: 'student02@institution.edu', rollNo: 'INST26002', year: 3, phone: '+91 9000010002' },
      { name: 'Rohan Kulkarni', email: 'student03@institution.edu', rollNo: 'INST26003', year: 3, phone: '+91 9000010003' },
      { name: 'Meera Iyer', email: 'student04@institution.edu', rollNo: 'INST26004', year: 3, phone: '+91 9000010004' },
      { name: 'Kabir Sharma', email: 'student05@institution.edu', rollNo: 'INST26005', year: 3, phone: '+91 9000010005' },
      { name: 'Ananya Verma', email: 'student06@institution.edu', rollNo: 'INST26006', year: 3, phone: '+91 9000010006' },
      { name: 'Vikram Joshi', email: 'student07@institution.edu', rollNo: 'INST26007', year: 3, phone: '+91 9000010007' },
      { name: 'Nisha Rao', email: 'student08@institution.edu', rollNo: 'INST26008', year: 3, phone: '+91 9000010008' },
      { name: 'Aditya Sen', email: 'student09@institution.edu', rollNo: 'INST26009', year: 3, phone: '+91 9000010009' },
      { name: 'Kavya Bhat', email: 'student10@institution.edu', rollNo: 'INST26010', year: 3, phone: '+91 9000010010' },
      { name: 'Siddharth Roy', email: 'student11@institution.edu', rollNo: 'INST26011', year: 3, phone: '+91 9000010011' },
      { name: 'Tara Kapoor', email: 'student12@institution.edu', rollNo: 'INST26012', year: 3, phone: '+91 9000010012' },
      { name: 'Nikhil Deshmukh', email: 'student13@institution.edu', rollNo: 'INST26013', year: 3, phone: '+91 9000010013' },
      { name: 'Pooja Hegde', email: 'student14@institution.edu', rollNo: 'INST26014', year: 3, phone: '+91 9000010014' },
      { name: 'Arjun Pillai', email: 'student15@institution.edu', rollNo: 'INST26015', year: 3, phone: '+91 9000010015' },
    ];

    const students = [];
    for (let i = 0; i < studentData.length; i++) {
      const s = studentData[i];
      const st = await User.create({
        name: s.name,
        email: s.email.trim().toLowerCase(),
        password: resolveAccountPassword(`SEED_PWD_STUDENT${i + 1}`),
        role: 'student',
        designation: i === 0 ? 'CR' : 'Student',
        reportsTo: faculty3._id,
        department: 'ISE',
        sector: 'education',
        section: 'A',
        year: s.year,
        rollNo: s.rollNo,
        phone: s.phone,
        clubs: i % 2 === 0 ? ['Coding Club', 'Robotics Club'] : ['Music Society', 'Sports Club'],
      });
      students.push(st);
    }

    // Link CA & TG mentee cohorts for class/mentee row-level RBAC scoping
    const menteeIds = students.map((st) => st._id);
    await User.findByIdAndUpdate(faculty3._id, { assignedStudents: menteeIds });
    await User.findByIdAndUpdate(faculty4._id, { assignedStudents: menteeIds.slice(0, 8) });

    // Security Gate & Security In-charge
    const security = await User.create({
      name: 'Officer Robert Vance',
      email: 'security@institution.edu',
      password: resolveAccountPassword('SEED_PWD_SECURITY'),
      role: 'security',
      designation: 'Security In-charge',
      reportsTo: office._id,
      department: 'security',
      sector: 'security',
      phone: '+91 9000000005',
    });

    const gateSecurity = await User.create({
      name: 'Guard Mohan Das',
      email: 'security.gate@institution.edu',
      password: resolveAccountPassword('SEED_PWD_SECURITY_GATE'),
      role: 'security',
      designation: 'Gate Security',
      reportsTo: security._id,
      department: 'security',
      sector: 'security',
      phone: '+91 9000000032',
    });

    // Maintenance Technicians (3)
    const maintenanceMain = await User.create({
      name: 'Campus Maintenance Desk',
      email: 'maintenance@institution.edu',
      password: resolveAccountPassword('SEED_PWD_MAINTENANCE'),
      role: 'maintenance',
      designation: 'Maintenance Supervisor',
      reportsTo: maintenanceManager._id,
      department: 'maintenance',
      sector: 'maintenance',
      phone: '+91 9000000006',
    });

    const maintenance1 = await User.create({
      name: 'Dave Electricals',
      email: 'maintenance1@institution.edu',
      password: resolveAccountPassword('SEED_PWD_MAINTENANCE1'),
      role: 'maintenance',
      designation: 'Maintenance Staff',
      reportsTo: office._id,
      department: 'Facilities Maintenance',
      phone: '+91 9000000007',
    });

    const maintenance2 = await User.create({
      name: 'Frank Plumber',
      email: 'maintenance2@institution.edu',
      password: resolveAccountPassword('SEED_PWD_MAINTENANCE2'),
      role: 'maintenance',
      designation: 'Maintenance Staff',
      reportsTo: office._id,
      department: 'Facilities Maintenance',
      phone: '+91 9000000008',
    });

    console.log('[Seed] 27 User accounts seeded across all 11 institutional roles.');

    // 2. CLASSROOMS (12 classrooms: lecture, lab, seminar)
    const classroomDefs = [
      { roomNo: 'LHC-101', building: 'Lecture Hall Complex', floor: 1, capacity: 120, type: 'lecture', facilities: ['Projector', 'Audio System', 'AC'] },
      { roomNo: 'LHC-102', building: 'Lecture Hall Complex', floor: 1, capacity: 120, type: 'lecture', facilities: ['Projector', 'Smart Board', 'AC'] },
      { roomNo: 'LHC-201', building: 'Lecture Hall Complex', floor: 2, capacity: 90, type: 'lecture', facilities: ['Projector', 'Whiteboard', 'AC'] },
      { roomNo: 'LHC-202', building: 'Lecture Hall Complex', floor: 2, capacity: 90, type: 'lecture', facilities: ['Projector', 'Whiteboard'] },
      { roomNo: 'CS-LAB-1', building: 'Computer Center', floor: 1, capacity: 45, type: 'lab', facilities: ['Workstations', 'High-speed LAN', 'AC', 'Projector'] },
      { roomNo: 'CS-LAB-2', building: 'Computer Center', floor: 1, capacity: 45, type: 'lab', facilities: ['Workstations', 'GPU Cluster', 'AC'] },
      { roomNo: 'EC-LAB-1', building: 'Electronics Block', floor: 2, capacity: 40, type: 'lab', facilities: ['Oscilloscopes', 'Breadboards', 'Soldering Stations'] },
      { roomNo: 'EC-LAB-2', building: 'Electronics Block', floor: 2, capacity: 40, type: 'lab', facilities: ['VLSI Workstations', 'FPGA Kits', 'AC'] },
      { roomNo: 'SEM-301', building: 'Administrative Tower', floor: 3, capacity: 60, type: 'seminar', facilities: ['Video Conference', 'Surround Sound', 'AC', 'Podium'] },
      { roomNo: 'SEM-302', building: 'Administrative Tower', floor: 3, capacity: 80, type: 'seminar', facilities: ['Dual Projectors', 'Recording System', 'AC'] },
      { roomNo: 'AUDI-MAIN', building: 'Main Campus Auditorium', floor: 0, capacity: 300, type: 'seminar', facilities: ['Projector', 'Stage Audio', 'Lighting', 'AC'] },
      { roomNo: 'CR-301', building: 'Science Block', floor: 3, capacity: 50, type: 'lecture', facilities: ['Whiteboard', 'Projector'] },
      { roomNo: 'CR-302', building: 'Science Block', floor: 3, capacity: 50, type: 'lecture', facilities: ['Whiteboard', 'Projector', 'AC'] },
    ];

    const classrooms = await Classroom.insertMany(classroomDefs);
    console.log(`[Seed] ${classrooms.length} Classrooms seeded (including AUDI-MAIN Auditorium).`);

    // 3. WEEKLY TIMETABLE FOR 2 CLASSES (ISE Year 2 Sec A, and ISE Year 3 Sec A)
    const timetableEntries = [
      // ISE Year 2 Sec A - Monday (Day 1) to Friday (Day 5)
      { classroom: classrooms[0]._id, subject: 'Data Structures & Algorithms', faculty: faculty1._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 1, startTime: '09:00', endTime: '10:00' },
      { classroom: classrooms[1]._id, subject: 'Computer Architecture', faculty: faculty2._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 1, startTime: '10:00', endTime: '11:00' },
      { classroom: classrooms[4]._id, subject: 'DSA Lab Practical', faculty: faculty1._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 1, startTime: '14:00', endTime: '16:00' },

      { classroom: classrooms[0]._id, subject: 'Discrete Mathematics', faculty: faculty2._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 2, startTime: '09:00', endTime: '10:00' },
      { classroom: classrooms[1]._id, subject: 'Data Structures & Algorithms', faculty: faculty1._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 2, startTime: '11:00', endTime: '12:00' },

      { classroom: classrooms[0]._id, subject: 'Digital Logic Design', faculty: faculty2._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 3, startTime: '10:00', endTime: '11:00' },
      { classroom: classrooms[4]._id, subject: 'Web Technologies Lab', faculty: faculty1._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 3, startTime: '14:00', endTime: '16:00' },

      { classroom: classrooms[1]._id, subject: 'Computer Architecture', faculty: faculty2._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 4, startTime: '09:00', endTime: '10:00' },
      { classroom: classrooms[0]._id, subject: 'Discrete Mathematics', faculty: faculty2._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 4, startTime: '11:00', endTime: '12:00' },

      { classroom: classrooms[0]._id, subject: 'Data Structures & Algorithms', faculty: faculty1._id, department: 'ISE', year: 2, section: 'A', dayOfWeek: 5, startTime: '10:00', endTime: '11:00' },

      // ISE Year 3 Sec A
      { classroom: classrooms[2]._id, subject: 'Operating Systems', faculty: faculty1._id, department: 'ISE', year: 3, section: 'A', dayOfWeek: 1, startTime: '11:00', endTime: '12:00' },
      { classroom: classrooms[5]._id, subject: 'OS Kernel Lab', faculty: faculty1._id, department: 'ISE', year: 3, section: 'A', dayOfWeek: 1, startTime: '14:00', endTime: '16:00' },
      { classroom: classrooms[2]._id, subject: 'Database Management Systems', faculty: faculty2._id, department: 'ISE', year: 3, section: 'A', dayOfWeek: 2, startTime: '10:00', endTime: '11:00' },
      { classroom: classrooms[2]._id, subject: 'Computer Networks', faculty: faculty1._id, department: 'ISE', year: 3, section: 'A', dayOfWeek: 3, startTime: '09:00', endTime: '10:00' },
      { classroom: classrooms[2]._id, subject: 'Software Engineering', faculty: faculty2._id, department: 'ISE', year: 3, section: 'A', dayOfWeek: 4, startTime: '10:00', endTime: '11:00' },
      { classroom: classrooms[5]._id, subject: 'DBMS Project Lab', faculty: faculty2._id, department: 'ISE', year: 3, section: 'A', dayOfWeek: 5, startTime: '14:00', endTime: '16:00' },
    ];

    await Timetable.insertMany(timetableEntries);
    console.log('[Seed] Weekly timetable for 2 full classes seeded.');

    // 3B. OFFICIAL TIMETABLE IMAGE SHEETS (Uploaded by Faculty for Students)
    const sampleTimetableSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="520" viewBox="0 0 900 520" style="background:#0f172a;font-family:system-ui,-apple-system,sans-serif;">
      <rect x="15" y="15" width="870" height="490" rx="14" fill="#1e293b" stroke="#0284c7" stroke-width="2"/>
      <text x="450" y="55" fill="#38bdf8" font-size="20" font-weight="bold" text-anchor="middle">DEPARTMENT OF COMPUTER SCIENCE &amp; ENGINEERING</text>
      <text x="450" y="80" fill="#94a3b8" font-size="13" text-anchor="middle">Official Weekly Lecture &amp; Lab Schedule - Odd Semester 2026</text>
      <line x1="30" y1="100" x2="870" y2="100" stroke="#334155" stroke-width="1.5"/>
      
      <!-- Day Row Headers -->
      <rect x="40" y="120" width="110" height="42" fill="#0284c7" rx="6"/>
      <text x="95" y="146" fill="#fff" font-size="13" font-weight="bold" text-anchor="middle">MONDAY</text>
      <rect x="160" y="120" width="220" height="42" fill="#334155" rx="6"/>
      <text x="270" y="146" fill="#f1f5f9" font-size="12" text-anchor="middle">09:00 - DSA (LHC-101)</text>
      <rect x="390" y="120" width="220" height="42" fill="#334155" rx="6"/>
      <text x="500" y="146" fill="#f1f5f9" font-size="12" text-anchor="middle">10:00 - COA (LHC-102)</text>
      <rect x="620" y="120" width="240" height="42" fill="#0369a1" rx="6"/>
      <text x="740" y="146" fill="#f1f5f9" font-size="12" text-anchor="middle">14:00 - DSA Lab (CS-LAB-1)</text>

      <rect x="40" y="180" width="110" height="42" fill="#0284c7" rx="6"/>
      <text x="95" y="206" fill="#fff" font-size="13" font-weight="bold" text-anchor="middle">TUESDAY</text>
      <rect x="160" y="180" width="220" height="42" fill="#334155" rx="6"/>
      <text x="270" y="206" fill="#f1f5f9" font-size="12" text-anchor="middle">09:00 - Discrete Math</text>
      <rect x="390" y="180" width="220" height="42" fill="#334155" rx="6"/>
      <text x="500" y="206" fill="#f1f5f9" font-size="12" text-anchor="middle">11:00 - DSA Review</text>
      <rect x="620" y="180" width="240" height="42" fill="#334155" rx="6"/>
      <text x="740" y="206" fill="#f1f5f9" font-size="12" text-anchor="middle">14:00 - Problem Solving</text>

      <rect x="40" y="240" width="110" height="42" fill="#0284c7" rx="6"/>
      <text x="95" y="266" fill="#fff" font-size="13" font-weight="bold" text-anchor="middle">WEDNESDAY</text>
      <rect x="160" y="240" width="220" height="42" fill="#334155" rx="6"/>
      <text x="270" y="266" fill="#f1f5f9" font-size="12" text-anchor="middle">10:00 - Digital Logic Design</text>
      <rect x="390" y="240" width="220" height="42" fill="#0369a1" rx="6"/>
      <text x="500" y="266" fill="#f1f5f9" font-size="12" text-anchor="middle">11:00 - Web Technologies</text>
      <rect x="620" y="240" width="240" height="42" fill="#334155" rx="6"/>
      <text x="740" y="266" fill="#f1f5f9" font-size="12" text-anchor="middle">15:00 - Self Study</text>

      <rect x="40" y="300" width="110" height="42" fill="#0284c7" rx="6"/>
      <text x="95" y="326" fill="#fff" font-size="13" font-weight="bold" text-anchor="middle">THURSDAY</text>
      <rect x="160" y="300" width="220" height="42" fill="#334155" rx="6"/>
      <text x="270" y="326" fill="#f1f5f9" font-size="12" text-anchor="middle">09:00 - Database Systems</text>
      <rect x="390" y="300" width="220" height="42" fill="#334155" rx="6"/>
      <text x="500" y="326" fill="#f1f5f9" font-size="12" text-anchor="middle">10:00 - Operating Systems</text>
      <rect x="620" y="300" width="240" height="42" fill="#0369a1" rx="6"/>
      <text x="740" y="326" fill="#f1f5f9" font-size="12" text-anchor="middle">14:00 - OS Hands-on Lab</text>

      <rect x="40" y="360" width="110" height="42" fill="#0284c7" rx="6"/>
      <text x="95" y="386" fill="#fff" font-size="13" font-weight="bold" text-anchor="middle">FRIDAY</text>
      <rect x="160" y="360" width="220" height="42" fill="#334155" rx="6"/>
      <text x="270" y="386" fill="#f1f5f9" font-size="12" text-anchor="middle">09:00 - Computer Networks</text>
      <rect x="390" y="360" width="220" height="42" fill="#334155" rx="6"/>
      <text x="500" y="386" fill="#f1f5f9" font-size="12" text-anchor="middle">11:00 - Technical Seminar</text>
      <rect x="620" y="360" width="240" height="42" fill="#334155" rx="6"/>
      <text x="740" y="386" fill="#f1f5f9" font-size="12" text-anchor="middle">15:00 - Sports &amp; Clubs</text>

      <text x="450" y="475" fill="#64748b" font-size="11" text-anchor="middle">Signed &amp; Approved by HOD Dr. Alan Turing &bull; Ref: ISE/2026/TT-01</text>
    </svg>`;

    const timetableFile = await File.create({
      filename: 'cse-yr2-timetable.svg',
      contentType: 'image/svg+xml',
      size: Buffer.byteLength(sampleTimetableSvg),
      data: Buffer.from(sampleTimetableSvg),
      uploadedBy: faculty1._id,
    });

    await TimetableImage.create([
      {
        title: 'ISE 2nd Year Section A Master Timetable',
        department: 'ISE',
        year: 2,
        section: 'A',
        semester: 'Odd Semester 2026',
        description: 'Official department timetable sheet approved by HOD. Effective from start of semester.',
        imageUrl: `/api/files/${timetableFile._id}`,
        uploadedBy: faculty1._id,
      },
      {
        title: 'ISE 3rd Year Section A Master Timetable',
        department: 'ISE',
        year: 3,
        section: 'A',
        semester: 'Odd Semester 2026',
        description: 'Includes revised elective schedules and lab batch allocations.',
        imageUrl: `/api/files/${timetableFile._id}`,
        uploadedBy: faculty2._id,
      },
    ]);
    console.log('[Seed] Official Timetable image sheets seeded.');

    // 4. ROOM BOOKINGS (4 bookings in mixed states)
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    const dayAfter = new Date(today.getTime() + 48 * 60 * 60 * 1000);

    await RoomBooking.create([
      {
        classroom: classrooms[8]._id, // SEM-301
        requestedBy: faculty1._id,
        date: today,
        startTime: '16:30',
        endTime: '18:00',
        purpose: 'AI/ML Guest Lecture by Industry Expert',
        expectedStrength: 50,
        status: 'approved',
        adminRemark: 'Approved by Dean Office',
      },
      {
        classroom: classrooms[9]._id, // SEM-302
        requestedBy: faculty2._id,
        date: tomorrow,
        startTime: '14:00',
        endTime: '16:00',
        purpose: 'Coding Club Technical Workshop',
        expectedStrength: 60,
        status: 'pending',
      },
      {
        classroom: classrooms[2]._id, // LHC-201
        requestedBy: faculty1._id,
        date: dayAfter,
        startTime: '15:00',
        endTime: '17:00',
        purpose: 'Departmental Faculty Council Meeting',
        expectedStrength: 30,
        status: 'approved',
        adminRemark: 'Room booked and reserved',
      },
      {
        classroom: classrooms[0]._id, // LHC-101
        requestedBy: faculty2._id,
        date: tomorrow,
        startTime: '09:00',
        endTime: '11:00',
        purpose: 'Extra Remedial Class',
        expectedStrength: 40,
        status: 'rejected',
        adminRemark: 'Clashes with regular scheduled lectures in LHC-101',
      },
    ]);
    console.log('[Seed] 4 Room bookings seeded in mixed states.');

    // 5. LOST AND FOUND ITEMS (10 items, including 2 intentionally matching pairs with score >= 50)
    // Pair 1 Match: Lost Apple iPhone vs Found Apple iPhone in Library
    // Pair 2 Match: Lost Dell Laptop Charger in CS-LAB-1 vs Found Dell Charger in Computer Center
    const lfItems = [
      // Pair 1: Lost item
      {
        type: 'lost',
        title: 'Black Apple iPhone 13 Pro',
        category: 'electronics',
        description: 'Lost my black iPhone 13 with a clear silicone case and a small scratch on camera rim.',
        dateOccurred: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), // 2 days ago
        location: 'Central Library 2nd Floor Reading Room',
        reportedBy: students[0]._id,
        status: 'reported',
        keywords: extractKeywords('Black Apple iPhone 13 Pro black iPhone clear case silicone scratch camera'),
      },
      // Pair 1: Matching Found item (Same category + high keyword overlap + same location + within 7 days -> Score ~85%)
      {
        type: 'found',
        title: 'Found Apple iPhone 13 Black Phone',
        category: 'electronics',
        description: 'Found a black iPhone 13 phone lying near reading desk in Central Library with clear case.',
        dateOccurred: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        location: 'Central Library 2nd Floor',
        reportedBy: security._id,
        status: 'reported',
        keywords: extractKeywords('Found Apple iPhone 13 Black Phone black iPhone reading desk Central Library clear case'),
      },

      // Pair 2: Lost Dell Charger
      {
        type: 'lost',
        title: 'Dell 65W Type-C Laptop Charger',
        category: 'electronics',
        description: 'Left my black Dell USB-C laptop charger plugged into the wall in Computer Lab 1.',
        dateOccurred: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        location: 'Computer Center CS-LAB-1',
        reportedBy: students[1]._id,
        status: 'reported',
        keywords: extractKeywords('Dell 65W Type-C Laptop Charger black Dell USB-C charger wall Computer Lab'),
      },
      // Pair 2: Matching Found item
      {
        type: 'found',
        title: 'Found Dell Laptop Charger 65W Adapter',
        category: 'electronics',
        description: 'A 65W Dell laptop adapter was found under a terminal table in Computer Center Lab 1.',
        dateOccurred: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        location: 'Computer Center CS-LAB-1 Lab 1',
        reportedBy: maintenance1._id,
        status: 'reported',
        keywords: extractKeywords('Found Dell Laptop Charger 65W Adapter Dell laptop adapter terminal Computer Center Lab'),
      },

      // Other varied items
      {
        type: 'lost',
        title: 'Student ID Card - 22CS004',
        category: 'id_cards',
        description: 'Lost student identity smart card with lanyard.',
        dateOccurred: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        location: 'Main Campus Cafeteria',
        reportedBy: students[3]._id,
        status: 'reported',
        keywords: extractKeywords('Student ID Card 22CS004 identity smart card lanyard Cafeteria'),
      },
      {
        type: 'found',
        title: 'Found Identity Card for Emma Watson',
        category: 'id_cards',
        description: 'Student ID card picked up from cafeteria billing counter.',
        dateOccurred: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
        location: 'Main Campus Cafeteria Billing Counter',
        reportedBy: security._id,
        status: 'claimed',
        keywords: extractKeywords('Found Identity Card Emma Watson student ID cafeteria billing counter'),
      },
      {
        type: 'lost',
        title: 'Blue Water Bottle Milton Steel',
        category: 'accessories',
        description: 'Stainless steel blue insulated flask with campus coding sticker.',
        dateOccurred: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
        location: 'Sports Ground Pavilion',
        reportedBy: students[2]._id,
        status: 'reported',
        keywords: extractKeywords('Blue Water Bottle Milton Steel stainless steel flask coding sticker Sports Ground'),
      },
      {
        type: 'found',
        title: 'Found Bicycle Key with Red Lanyard',
        category: 'keys',
        description: 'Single brass key on red Hero bicycle keychain.',
        dateOccurred: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        location: 'Main Gate Cycle Stand',
        reportedBy: security._id,
        status: 'reported',
        keywords: extractKeywords('Found Bicycle Key Red Lanyard single brass key Hero keychain Cycle Stand'),
      },
      {
        type: 'lost',
        title: 'Calculus and Linear Algebra Textbook',
        category: 'books',
        description: 'Hardcover mathematics textbook by Gilbert Strang.',
        dateOccurred: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        location: 'Lecture Hall Complex Room 101',
        reportedBy: students[4]._id,
        status: 'reported',
        keywords: extractKeywords('Calculus Linear Algebra Textbook Hardcover mathematics Gilbert Strang LHC 101'),
      },
      {
        type: 'found',
        title: 'Brown Leather Wallet with Cards',
        category: 'accessories',
        description: 'Men leather wallet found on lawn bench.',
        dateOccurred: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
        location: 'Administrative Building Lawn',
        reportedBy: students[5]._id,
        status: 'reported',
        keywords: extractKeywords('Brown Leather Wallet Cards Men leather wallet lawn bench Administrative Building'),
      },
    ];

    const seededLf = await LostFoundItem.insertMany(lfItems);
    console.log('[Seed] 10 Lost/Found items seeded (with 2 intentionally matching pairs).');

    const seededClaims = await Claim.create([
      {
        item: seededLf[1]._id,
        claimant: students[0]._id,
        proofDescription: 'The phone has my distinctive clear case and a small scratch beside the rear camera.',
        status: 'pending',
      },
      {
        item: seededLf[5]._id,
        claimant: students[3]._id,
        proofDescription: 'The name and student details on the identity card match my campus profile.',
        status: 'approved',
        verifiedBy: security._id,
        remark: 'Student identity verified; item returned at the security desk.',
      },
      {
        item: seededLf[7]._id,
        claimant: students[4]._id,
        proofDescription: 'I believe this key belongs to me, but I cannot identify the attached keychain.',
        status: 'rejected',
        verifiedBy: security._id,
        remark: 'Claimant could not provide identifying details for the key.',
      },
    ]);
    console.log('[Seed] 3 ownership claims seeded across pending, approved, and rejected states.');

    // 6. PAST ATTENDANCE SESSIONS & RECORDS for both ISE demo cohorts
    const pastSessions = [];
    const attendanceCohorts = [
      {
        year: 2,
        subject: 'Data Structures & Algorithms',
        classroom: classrooms[0]._id,
        students: [
          { student: students[1], attendedSessions: [1, 2] },
          { student: students[3], attendedSessions: [1, 2, 3] },
        ],
      },
      {
        year: 3,
        subject: 'Operating Systems',
        classroom: classrooms[2]._id,
        students: [
          { student: students[0], attendedSessions: [1, 2, 3] },
          { student: students[2], attendedSessions: [1] },
        ],
      },
    ];

    for (const cohort of attendanceCohorts) {
      for (let sIdx = 1; sIdx <= 3; sIdx++) {
        const sessDate = new Date(Date.now() - sIdx * 24 * 60 * 60 * 1000);
        const session = await AttendanceSession.create({
          faculty: faculty1._id,
          subject: cohort.subject,
          department: 'ISE',
          year: cohort.year,
          section: 'A',
          classroom: cohort.classroom,
          startedAt: sessDate,
          endsAt: new Date(sessDate.getTime() + 50 * 60 * 1000),
          isActive: false,
          qrSecret: `seed_qr_secret_year_${cohort.year}_session_${sIdx}`,
        });
        pastSessions.push(session);

        for (const studentRecord of cohort.students) {
          if (!studentRecord.attendedSessions.includes(sIdx)) continue;

          await AttendanceRecord.create({
            session: session._id,
            student: studentRecord.student._id,
            deviceId: `seed-device-${studentRecord.student._id}`,
            status: 'present',
            method: 'qr',
            markedAt: new Date(sessDate.getTime() + 5 * 60 * 1000),
          });
        }
      }
    }
    console.log('[Seed] 6 past attendance sessions seeded for ISE Years 2 and 3.');

    // 7. VISITORS (6 visitors in different states: expected, checked_in, checked_out)
    await Visitor.create([
      {
        name: 'Dr. James Anderson',
        phone: '+91 9123456780',
        email: 'j.anderson@oxford.edu',
        purpose: 'Guest Lecture on Quantum Computing',
        personToMeet: faculty1._id,
        idProofType: 'Passport',
        idProofNumber: 'P1234567',
        passCode: generateVisitorPassCode(),
        status: 'checked_in',
        checkInAt: new Date(Date.now() - 2 * 60 * 60 * 1000), // Checked in 2h ago
        registeredBy: security._id,
      },
      {
        name: 'Sarah Connor',
        phone: '+91 9123456781',
        email: 'sarah.c@techcorp.com',
        purpose: 'Campus Recruitment Drive Interviewer',
        personToMeet: faculty2._id,
        idProofType: 'National ID',
        idProofNumber: 'ID-998877',
        passCode: generateVisitorPassCode(),
        status: 'checked_in',
        checkInAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
        registeredBy: security._id,
      },
      {
        name: 'Richard Hendricks',
        phone: '+91 9123456782',
        email: 'richard@piedpiper.com',
        purpose: 'Discussion on Research Grant Collaboration',
        personToMeet: faculty1._id,
        idProofType: 'Driver License',
        idProofNumber: 'DL-887766',
        passCode: generateVisitorPassCode(),
        status: 'checked_out',
        checkInAt: new Date(Date.now() - 5 * 60 * 60 * 1000),
        checkOutAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
        registeredBy: security._id,
      },
      {
        name: 'Emily Blunt',
        phone: '+91 9123456783',
        email: 'emily@guest.com',
        purpose: 'Parent Inquiry for Admissions',
        personToMeet: office._id,
        idProofType: 'National ID',
        idProofNumber: 'ID-554433',
        passCode: generateVisitorPassCode(),
        status: 'expected',
        expectedDate: new Date(),
        registeredBy: security._id,
      },
      {
        name: 'David Attenborough',
        phone: '+91 9123456784',
        email: 'david@wildlife.org',
        purpose: 'Environmental Audit Inspection',
        personToMeet: principal._id,
        idProofType: 'Passport',
        idProofNumber: 'P7654321',
        passCode: generateVisitorPassCode(),
        status: 'expected',
        expectedDate: tomorrow,
        registeredBy: office._id,
      },
      {
        name: 'George Clark',
        phone: '+91 9123456785',
        email: 'george@furnituresupplier.com',
        purpose: 'Classroom Furniture Maintenance Inspection',
        personToMeet: maintenance1._id,
        idProofType: 'Driver License',
        idProofNumber: 'DL-223344',
        passCode: generateVisitorPassCode(),
        status: 'checked_out',
        checkInAt: new Date(Date.now() - 8 * 60 * 60 * 1000),
        checkOutAt: new Date(Date.now() - 6 * 60 * 60 * 1000),
        registeredBy: security._id,
      },
    ]);
    console.log('[Seed] 6 Visitors seeded in expected, checked_in, and checked_out states.');

    // 8. COMPLAINTS (12 complaints across statuses and priorities; one overdue and auto-escalated)
    const complaintDefs = [
      // 1: Overdue Critical Complaint (created 10h ago, SLA is 4h -> breached!)
      {
        ticketId: 'CMP-2026-0001',
        raisedBy: students[0]._id,
        category: 'electrical',
        building: 'Computer Center',
        room: 'CS-LAB-1',
        description: 'Server rack UPS sparked and main power breaker tripped. Lab computers unresponsive.',
        priority: 'critical',
        status: 'assigned',
        assignedTo: maintenance1._id,
        slaDueAt: new Date(Date.now() - 6 * 60 * 60 * 1000), // Due 6h ago!
        escalated: true,
        timeline: [
          { status: 'submitted', by: students[0]._id, remark: 'Submitted emergency ticket', at: new Date(Date.now() - 10 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned to Dave Electricals', at: new Date(Date.now() - 9 * 60 * 60 * 1000) },
          { status: 'assigned', remark: 'SYSTEM SLA BREACH: Exceeded 4h emergency window. Auto-escalated.', at: new Date(Date.now() - 6 * 60 * 60 * 1000) },
        ],
      },
      // 2: In-Progress Plumbing Ticket
      {
        ticketId: 'CMP-2026-0002',
        raisedBy: students[1]._id,
        category: 'plumbing',
        building: 'Science Block',
        room: 'Washroom 2nd Floor',
        description: 'Sink faucet continuously leaking water onto the corridor floor.',
        priority: 'high',
        status: 'in_progress',
        assignedTo: maintenance2._id,
        slaDueAt: new Date(Date.now() + 18 * 60 * 60 * 1000),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[1]._id, remark: 'Leak reported', at: new Date(Date.now() - 6 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned to Frank Plumber', at: new Date(Date.now() - 5 * 60 * 60 * 1000) },
          { status: 'in_progress', by: maintenance2._id, remark: 'Shut off isolation valve. Procuring washer replacement.', at: new Date(Date.now() - 2 * 60 * 60 * 1000) },
        ],
      },
      // 3: Resolved ticket awaiting student feedback
      {
        ticketId: 'CMP-2026-0003',
        raisedBy: students[2]._id,
        category: 'internet',
        building: 'Lecture Hall Complex',
        room: 'LHC-101',
        description: 'WiFi access point dropping connection every 5 minutes during lectures.',
        priority: 'medium',
        status: 'resolved',
        assignedTo: maintenance1._id,
        slaDueAt: new Date(Date.now() + 30 * 60 * 60 * 1000),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[2]._id, remark: 'Reported WiFi drop', at: new Date(Date.now() - 20 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned', at: new Date(Date.now() - 18 * 60 * 60 * 1000) },
          { status: 'in_progress', by: maintenance1._id, remark: 'Re-flashing firmware on Cisco AP', at: new Date(Date.now() - 8 * 60 * 60 * 1000) },
          { status: 'resolved', by: maintenance1._id, remark: 'AP firmware updated and signal tests verified at 120Mbps.', at: new Date(Date.now() - 2 * 60 * 60 * 1000) },
        ],
      },
      // 4: Closed Ticket with full 5-star feedback
      {
        ticketId: 'CMP-2026-0004',
        raisedBy: students[0]._id,
        category: 'furniture',
        building: 'Lecture Hall Complex',
        room: 'LHC-201',
        description: 'Desk 14 wooden writing flap is broken and detached.',
        priority: 'low',
        status: 'closed',
        assignedTo: maintenance1._id,
        slaDueAt: new Date(Date.now() + 80 * 60 * 60 * 1000),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[0]._id, remark: 'Reported broken desk', at: new Date(Date.now() - 40 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned', at: new Date(Date.now() - 36 * 60 * 60 * 1000) },
          { status: 'in_progress', by: maintenance1._id, remark: 'Replaced wooden bracket', at: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          { status: 'resolved', by: maintenance1._id, remark: 'Desk hinges repaired and securely tightened', at: new Date(Date.now() - 12 * 60 * 60 * 1000) },
          { status: 'closed', by: students[0]._id, remark: 'Ticket closed with 5-star feedback: Fixed properly, thanks!', at: new Date(Date.now() - 4 * 60 * 60 * 1000) },
        ],
        feedback: { rating: 5, comment: 'Great job, fixed properly and promptly!' },
      },
      // 5-12: Varied tickets across statuses
      {
        ticketId: 'CMP-2026-0005',
        raisedBy: faculty1._id,
        category: 'cleaning',
        building: 'Administrative Tower',
        room: 'SEM-301',
        description: 'Carpet needs vacuuming and whiteboard markers wiped prior to seminar.',
        priority: 'medium',
        status: 'submitted',
        slaDueAt: calculateSlaDueAt('medium'),
        escalated: false,
        timeline: [{ status: 'submitted', by: faculty1._id, remark: 'Submitted cleaning request', at: new Date() }],
      },
      {
        ticketId: 'CMP-2026-0006',
        raisedBy: faculty2._id,
        category: 'electrical',
        building: 'Science Block',
        room: 'CR-301',
        description: 'Ceiling projector lamp flicker.',
        priority: 'high',
        status: 'submitted',
        slaDueAt: calculateSlaDueAt('high'),
        escalated: false,
        timeline: [{ status: 'submitted', by: faculty2._id, remark: 'Submitted projector lamp flicker', at: new Date() }],
      },
      {
        ticketId: 'CMP-2026-0007',
        raisedBy: students[4]._id,
        category: 'plumbing',
        building: 'Computer Center',
        room: 'Ground Floor Restroom',
        description: 'Flush valve jammed.',
        priority: 'medium',
        status: 'assigned',
        assignedTo: maintenance2._id,
        slaDueAt: calculateSlaDueAt('medium'),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[4]._id, remark: 'Reported', at: new Date(Date.now() - 4 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned to Frank Plumber', at: new Date(Date.now() - 2 * 60 * 60 * 1000) },
        ],
      },
      {
        ticketId: 'CMP-2026-0008',
        raisedBy: students[5]._id,
        category: 'internet',
        building: 'Science Block',
        room: 'CR-302',
        description: 'No LAN connectivity on podium Ethernet jack.',
        priority: 'medium',
        status: 'in_progress',
        assignedTo: maintenance1._id,
        slaDueAt: calculateSlaDueAt('medium'),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[5]._id, remark: 'Reported', at: new Date(Date.now() - 10 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned', at: new Date(Date.now() - 8 * 60 * 60 * 1000) },
          { status: 'in_progress', by: maintenance1._id, remark: 'Testing patch panel termination', at: new Date(Date.now() - 1 * 60 * 60 * 1000) },
        ],
      },
      {
        ticketId: 'CMP-2026-0009',
        raisedBy: students[6]._id,
        category: 'furniture',
        building: 'Lecture Hall Complex',
        room: 'LHC-102',
        description: 'Instructor chair armrest detached.',
        priority: 'low',
        status: 'resolved',
        assignedTo: maintenance1._id,
        slaDueAt: calculateSlaDueAt('low'),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[6]._id, remark: 'Reported', at: new Date(Date.now() - 25 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned', at: new Date(Date.now() - 20 * 60 * 60 * 1000) },
          { status: 'in_progress', by: maintenance1._id, remark: 'Welding armrest', at: new Date(Date.now() - 15 * 60 * 60 * 1000) },
          { status: 'resolved', by: maintenance1._id, remark: 'Repaired and bolted', at: new Date(Date.now() - 5 * 60 * 60 * 1000) },
        ],
      },
      {
        ticketId: 'CMP-2026-0010',
        raisedBy: students[7]._id,
        category: 'cleaning',
        building: 'Electronics Block',
        room: 'EC-LAB-1',
        description: 'Dust accumulation in PCB workstation soldering extractors.',
        priority: 'low',
        status: 'submitted',
        slaDueAt: calculateSlaDueAt('low'),
        escalated: false,
        timeline: [{ status: 'submitted', by: students[7]._id, remark: 'Reported dust buildup', at: new Date() }],
      },
      {
        ticketId: 'CMP-2026-0011',
        raisedBy: students[8]._id,
        category: 'electrical',
        building: 'Lecture Hall Complex',
        room: 'LHC-202',
        description: 'Two fluorescent tubes humming loudly and strobing.',
        priority: 'medium',
        status: 'assigned',
        assignedTo: maintenance1._id,
        slaDueAt: calculateSlaDueAt('medium'),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[8]._id, remark: 'Reported strobing lights', at: new Date(Date.now() - 8 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned to Dave', at: new Date(Date.now() - 4 * 60 * 60 * 1000) },
        ],
      },
      {
        ticketId: 'CMP-2026-0012',
        raisedBy: students[9]._id,
        category: 'other',
        building: 'Central Library',
        room: 'Entrance Lobby',
        description: 'Glass turnstile RFID card swipe sensor intermittent.',
        priority: 'high',
        status: 'closed',
        assignedTo: maintenance1._id,
        slaDueAt: calculateSlaDueAt('high'),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[9]._id, remark: 'Reported', at: new Date(Date.now() - 48 * 60 * 60 * 1000) },
          { status: 'assigned', by: admin._id, remark: 'Assigned', at: new Date(Date.now() - 40 * 60 * 60 * 1000) },
          { status: 'in_progress', by: maintenance1._id, remark: 'Re-calibrated NFC sensor', at: new Date(Date.now() - 30 * 60 * 60 * 1000) },
          { status: 'resolved', by: maintenance1._id, remark: 'Replaced optical beam sensor', at: new Date(Date.now() - 20 * 60 * 60 * 1000) },
          { status: 'closed', by: admin._id, remark: 'Verified working at morning gate opening', at: new Date(Date.now() - 10 * 60 * 60 * 1000) },
        ],
        feedback: { rating: 4, comment: 'Gate working smoothly again.' },
      },
      {
        ticketId: 'CMP-2026-0013',
        raisedBy: students[0]._id,
        category: 'electrical',
        building: 'Lecture Hall Complex',
        room: 'LHC-102',
        description: 'Lecture hall projector power connection needs inspection before the next class.',
        priority: 'high',
        status: 'assigned',
        assignedTo: maintenanceMain._id,
        slaDueAt: calculateSlaDueAt('high'),
        escalated: false,
        timeline: [
          { status: 'submitted', by: students[0]._id, remark: 'Reported projector power issue.', at: new Date() },
          { status: 'assigned', by: admin._id, remark: 'Assigned to the Campus Maintenance Desk.', at: new Date() },
        ],
      },
    ];

    const seededComplaints = await Complaint.insertMany(complaintDefs);
    console.log('[Seed] 13 Complaints seeded across statuses (with CMP-2026-0001 auto-escalated for SLA breach).');

    // 9. EVENTS (8 events: past, upcoming, and ONE FULL EVENT WITH WAITLIST for testing Algorithm I)
    // Acceptance Test 8 Event: Capacity = 2, Registrants = 3 (Student 1 & 2 confirmed, Student 3 waitlisted)
    const testEventCapacity2 = await Event.create({
      title: 'Competitive Algorithmic Coding Challenge (Cap 2)',
      description: 'Exclusive 2-seat high-stakes algorithmic sprint. Designed specifically to verify waitlist promotion mechanics.',
      category: 'technical',
      venue: 'Computer Center CS-LAB-2',
      startAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      endAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000),
      organizer: faculty1._id,
      capacity: 2, // EXACTLY 2 CAPACITY FOR ACCEPTANCE TEST 8!
      registrationDeadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      qrSecret: 'event_secret_cap2',
    });

    // Student 1: Confirmed (1st seat)
    await EventRegistration.create({
      event: testEventCapacity2._id,
      user: students[0]._id,
      status: 'registered',
      createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
    });

    // Student 2: Confirmed (2nd seat -> capacity full!)
    await EventRegistration.create({
      event: testEventCapacity2._id,
      user: students[1]._id,
      status: 'registered',
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    });

    // Student 3: Waitlisted (Acceptance Test 8!)
    await EventRegistration.create({
      event: testEventCapacity2._id,
      user: students[2]._id,
      status: 'waitlisted',
      createdAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
    });

    // 7 more events (past and upcoming)
    const otherEvents = [
      {
        title: 'Smart Campus Annual Hackathon 2026',
        description: '48-hour prototype sprint across Internet of Things, Autonomous Vehicles, and Cloud Infrastructure.',
        category: 'technical',
        venue: 'Main Campus Auditorium',
        startAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        endAt: new Date(Date.now() + 9 * 24 * 60 * 60 * 1000),
        organizer: faculty1._id,
        capacity: 250,
        registrationDeadline: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
        targetDepartments: ['ISE', 'ECE'],
        qrSecret: 'hackathon_secret',
      },
      {
        title: 'Spring Inter-College Cultural Festival',
        description: 'Music competitions, drama skits, dance performances, and art showcases.',
        category: 'cultural',
        venue: 'Open Air Amphitheatre',
        startAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        endAt: new Date(Date.now() + 16 * 24 * 60 * 60 * 1000),
        organizer: faculty2._id,
        capacity: 500,
        registrationDeadline: new Date(Date.now() + 12 * 24 * 60 * 60 * 1000),
        qrSecret: 'cultural_fest_secret',
      },
      {
        title: 'Hands-on Cloud DevOps & Docker Workshop',
        description: 'Interactive container orchestration, Docker multi-stage builds, and Kubernetes pods.',
        category: 'workshop',
        venue: 'Computer Center CS-LAB-1',
        startAt: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
        endAt: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000),
        organizer: faculty1._id,
        capacity: 40,
        registrationDeadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        qrSecret: 'devops_workshop_secret',
      },
      {
        title: 'Intra-College Badminton Championship',
        description: 'Men and women singles and doubles knockout tournament.',
        category: 'sports',
        venue: 'Indoor Sports Complex Court 1',
        startAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
        endAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000),
        organizer: faculty2._id,
        capacity: 32,
        registrationDeadline: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
        qrSecret: 'badminton_secret',
      },
      {
        title: 'Guest Lecture: Modern Microservices with Node.js',
        description: 'Architecting scalable enterprise backend APIs with Express, Socket.io, and Mongoose.',
        category: 'academic',
        venue: 'Lecture Hall Complex LHC-101',
        startAt: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000), // ~24h for cron testing
        endAt: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
        organizer: faculty1._id,
        capacity: 120,
        registrationDeadline: new Date(Date.now() + 12 * 60 * 60 * 1000),
        qrSecret: 'microservices_secret',
      },
      {
        title: 'Robotics Club Quadcopter Drone Demo',
        description: 'Autonomous waypoint flight testing and computer vision target tracking demonstration.',
        category: 'club',
        venue: 'Main Football Ground',
        startAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        endAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
        organizer: faculty2._id,
        capacity: 80,
        registrationDeadline: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        targetClubs: ['Robotics Club'],
        qrSecret: 'drone_secret',
      },
      {
        title: 'PAST: Orientation and Campus Tour 2026',
        description: 'Welcoming new batch of engineering students and library onboarding.',
        category: 'academic',
        venue: 'Main Campus Auditorium',
        startAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        endAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000),
        organizer: faculty1._id,
        capacity: 300,
        registrationDeadline: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000),
        qrSecret: 'past_orientation_secret',
      },
    ];

    const seededEvents = await Event.insertMany(otherEvents);
    console.log('[Seed] 8 Events seeded (including test event with capacity 2 and active waitlist).');

    // 10. NOTIFICATIONS
    const sampleNotifications = [
      {
        user: students[0]._id,
        title: 'Welcome to Smart Campus Solutions',
        message: 'Your student account is active. Explore room availability, attendance QR, and campus events.',
        type: 'system',
        link: '/dashboard',
      },
      {
        user: students[1]._id,
        title: 'Low Attendance Warning (< 75%)',
        message: 'Your attendance in Data Structures & Algorithms is 66%. Please ensure attendance in upcoming classes.',
        type: 'attendance',
        link: '/m3/student/my-attendance',
      },
      {
        user: students[2]._id,
        title: 'Waitlist Notice: Algorithmic Coding Challenge',
        message: 'You are on the priority waitlist. If a registered attendee cancels, your seat will be automatically confirmed!',
        type: 'event',
        link: `/m5/events/${testEventCapacity2._id}`,
      },
      {
        user: office._id,
        title: '🚨 SLA Escalation Alert: CMP-2026-0001',
        message: 'Ticket CMP-2026-0001 (Server rack UPS in CS-LAB-1) breached critical 4h SLA.',
        type: 'complaint',
        link: '/m4/manager',
      },
      {
        user: faculty1._id,
        title: 'Room Booking Approved: SEM-301',
        message: 'Your room reservation for SEM-301 today (16:30 - 18:00) has been approved by the Administration.',
        type: 'room',
        link: '/m1/bookings',
      },
    ];

    await Notification.insertMany(sampleNotifications);
    console.log('[Seed] Sample notifications seeded.');

    await AuditLog.insertMany([
      {
        actor: faculty1._id,
        action: 'ATTENDANCE_SESSION_CREATED',
        entity: 'AttendanceSession',
        entityId: pastSessions[0]._id,
        meta: { subject: pastSessions[0].subject, department: pastSessions[0].department },
        ip: '127.0.0.1',
      },
      {
        actor: security._id,
        action: 'CLAIM_APPROVED',
        entity: 'Claim',
        entityId: seededClaims[1]._id,
        meta: { item: seededLf[5].title, claimant: 'Meera Iyer' },
        ip: '127.0.0.1',
      },
      {
        actor: office._id,
        action: 'COMPLAINT_ASSIGNED',
        entity: 'Complaint',
        entityId: seededComplaints.find((complaint) => complaint.ticketId === 'CMP-2026-0013')._id,
        meta: { ticketId: 'CMP-2026-0013', assignedTo: 'Campus Maintenance Desk' },
        ip: '127.0.0.1',
      },
    ]);
    console.log('[Seed] Sample audit log entries seeded.');

    // 11. WORKFLOW RULES, POLICIES & COMMITTEES (Deterministic Approval Engine & Policy Agent)
    await WorkflowRule.insertMany(
      DEFAULT_WORKFLOW_RULES.map((rule) => ({
        ...rule,
        updatedBy: admin._id,
      }))
    );

    await Policy.insertMany(
      DEFAULT_POLICIES.map((policy) => ({
        ...policy,
        uploadedBy: admin._id,
      }))
    );

    await Committee.create({
      name: 'Grievance Committee',
      slug: 'grievance',
      description: 'Institutional committee handling academic & sensitive grievances.',
      chair: dean._id,
      members: [dean._id, faculty2._id],
      isActive: true,
    });

    await Department.insertMany([
      { name: 'Education', slug: 'education', sector: 'education', isOperationalSector: true, head: hod._id, headDesignation: 'Head of Department', coordinator: faculty3._id, coordinatorDesignation: 'CA', subDepartments: ['ISE', 'CSE', 'ECE'] },
      { name: 'Canteen', slug: 'canteen', sector: 'canteen', isOperationalSector: true, head: canteenManager._id, headDesignation: 'Canteen Manager', coordinator: canteenSupervisor._id, coordinatorDesignation: 'Canteen Supervisor' },
      { name: 'Office', slug: 'office', sector: 'office', isOperationalSector: true, head: office._id, headDesignation: 'Administrative Officer', coordinator: officeAssistant._id, coordinatorDesignation: 'Office Assistant' },
      { name: 'Security', slug: 'security', sector: 'security', isOperationalSector: true, head: security._id, headDesignation: 'Security In-charge', coordinator: gateSecurity._id, coordinatorDesignation: 'Gate Security' },
      { name: 'Placement', slug: 'placement', sector: 'placement', isOperationalSector: true, head: tpo._id, headDesignation: 'TPO', coordinator: placementCoordinator._id, coordinatorDesignation: 'Placement Coordinator' },
      { name: 'Library', slug: 'library', sector: 'library', isOperationalSector: true, head: chiefLibrarian._id, headDesignation: 'Chief Librarian', coordinator: libraryAssistant._id, coordinatorDesignation: 'Library Assistant' },
      { name: 'Hostel', slug: 'hostel', sector: 'hostel', isOperationalSector: true, head: chiefWarden._id, headDesignation: 'Chief Warden', coordinator: residentWarden._id, coordinatorDesignation: 'Resident Warden' },
      { name: 'Maintenance', slug: 'maintenance', sector: 'maintenance', isOperationalSector: true, head: maintenanceManager._id, headDesignation: 'Maintenance Manager', coordinator: maintenanceMain._id, coordinatorDesignation: 'Maintenance Supervisor' },
      { name: 'Administration', slug: 'administration', sector: 'administration', isOperationalSector: false, head: principal._id, headDesignation: 'Principal', coordinator: registrar._id, coordinatorDesignation: 'Registrar' },
      { name: 'Management', slug: 'management', sector: 'management', isOperationalSector: false, head: management._id, headDesignation: 'Trust Member' },
    ]);

    const seededMenu = await MenuItem.insertMany(
      DEFAULT_MENU_ITEMS.map((item) => ({
        ...item,
        updatedBy: canteenManager._id,
      }))
    );

    // 12. DEMO WORKFLOW REQUESTS, APPROVAL STEPS & DELEGATIONS ACROSS ALL SECTORS & STATES
    const hr = 60 * 60 * 1000;
    const day = 24 * hr;

    const reqEventPending = await Request.create({
      requestId: 'REQ-2026-0001',
      type: 'student_event',
      title: 'Cloud Native DevOps Bootcamp',
      requester: students[0]._id,
      department: 'ISE',
      sector: 'education',
      risk: 'medium',
      status: 'in_review',
      currentStepOrder: 2,
      deadline: new Date(Date.now() - 4 * hr), // overdue for urgent Needs My Action
      citedClause: 'Clause 2.1: Campus Events require Faculty Coordinator endorsement, HOD clearance, and Principal sanction.',
      details: {
        description: 'Two-day hands-on Kubernetes and Docker lab for 120 ISE students.',
        venue: 'Main Campus Auditorium',
        eventDate: new Date(Date.now() + 10 * day).toISOString().slice(0, 10),
        startTime: '09:30',
        endTime: '16:30',
        capacity: 120,
        facultyCoordinatorId: faculty3._id,
      },
    });

    const reqEventApproved = await Request.create({
      requestId: 'REQ-2026-0002',
      type: 'student_event',
      title: 'Annual Tech Fest & Expo 2026',
      requester: students[1]._id,
      department: 'ISE',
      sector: 'education',
      risk: 'medium',
      status: 'approved',
      currentStepOrder: 3,
      deadline: new Date(Date.now() + 2 * day),
      citedClause: 'Clause 2.1: Campus Events approved by Coordinator, HOD, and Principal.',
      details: {
        description: 'Flagship technical expo with external industry speakers and bulk lunch catering.',
        venue: 'Main Campus Auditorium',
        eventDate: new Date(Date.now() + 7 * day).toISOString().slice(0, 10),
        startTime: '09:00',
        endTime: '17:30',
        capacity: 250,
        facultyCoordinatorId: faculty1._id,
        requiresCatering: true,
        cateringPickupTime: '12:30 PM Lunch Hall',
      },
    });

    const reqAttendance = await Request.create({
      requestId: 'REQ-2026-0003',
      type: 'attendance_correction',
      title: 'Hackathon OD Attendance Adjustment (CS-301)',
      requester: students[2]._id,
      department: 'ISE',
      sector: 'education',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() - 2 * hr), // overdue at CA step
      citedClause: 'Clause 1.4: Official OD attendance requires Class Advisor & HOD approval.',
      details: {
        subject: 'Data Structures & Algorithms',
        missedDate: new Date(Date.now() - 2 * day).toISOString().slice(0, 10),
        description: 'Represented college at Inter-University Coding Finals.',
      },
    });

    const reqPurchaseDept = await Request.create({
      requestId: 'REQ-2026-0004',
      type: 'purchase',
      title: 'Networking Patch Cables & Crimping Kits',
      requester: techStaff._id,
      department: 'ISE',
      sector: 'education',
      amount: 8500,
      status: 'approved',
      currentStepOrder: 2,
      citedClause: 'Clause 3.1: Purchases up to ₹10,000 require HOD & Office verification.',
      details: { vendorName: 'Campus IT Supplies Co.', description: '20 Cat6 patch cords + 3 crimping tools.' },
    });

    const reqPurchaseHigh = await Request.create({
      requestId: 'REQ-2026-0005',
      type: 'purchase',
      title: 'High-Density GPU AI Compute Server',
      requester: hod._id,
      department: 'ISE',
      sector: 'management',
      amount: 185000,
      risk: 'high',
      status: 'in_review',
      currentStepOrder: 4,
      deadline: new Date(Date.now() + 36 * hr),
      citedClause: 'Clause 3.3: Capital expenditure above ₹50,000 requires Management Trust sanction.',
      details: { vendorName: 'Enterprise Compute Ltd.', description: 'Shared AI research node for final-year projects.' },
    });

    const reqPurchaseRejected = await Request.create({
      requestId: 'REQ-2026-0006',
      type: 'purchase',
      title: 'Duplicate Audio Mixer Purchase',
      requester: faculty2._id,
      department: 'ISE',
      sector: 'office',
      amount: 18500,
      status: 'rejected',
      currentStepOrder: 2,
      citedClause: 'Clause 3.2: Purchases between ₹10,001 and ₹50,000 require Office financial clearance.',
      details: { vendorName: 'SoundPro', description: 'Duplicate request; existing auditorium console functional.' },
    });

    const reqGrievanceAcad = await Request.create({
      requestId: 'REQ-2026-0007',
      type: 'academic_grievance',
      title: 'Internal Lab Evaluation Re-check Request',
      requester: students[3]._id,
      department: 'ISE',
      sector: 'education',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 18 * hr),
      citedClause: 'Clause 4.1: Academic grievances start with Tutor Guardian review before HOD.',
      details: { description: 'Marks calculation discrepancy in DBMS practical test.' },
    });

    const reqGrievanceSensitive = await Request.create({
      requestId: 'REQ-2026-0008',
      type: 'sensitive_grievance',
      title: 'Confidential Harassment & Conduct Report',
      requester: students[4]._id,
      department: 'ISE',
      sector: 'grievance',
      isSensitive: true,
      assignedCommittee: 'grievance',
      risk: 'critical',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 12 * hr),
      citedClause: 'Clause 4.3: Sensitive grievances bypass AI & standard hierarchy and isolate to Grievance Committee.',
      details: { description: 'Private report strictly scoped to Grievance Committee chair and members.' },
    });

    const reqHostelLeave = await Request.create({
      requestId: 'REQ-2026-0009',
      type: 'hostel_leave',
      title: 'Weekend Home Outpass (Block-A)',
      requester: students[5]._id,
      department: 'hostel',
      sector: 'hostel',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 8 * hr),
      citedClause: 'Clause 5.1: Resident Warden endorses outpass prior to Chief Warden.',
      details: { hostelBlock: 'Block-A', roomNo: 'A-204', departureDate: 'Friday 6 PM', returnDate: 'Sunday 8 PM' },
    });

    const reqHostelComplaint = await Request.create({
      requestId: 'REQ-2026-0010',
      type: 'hostel_complaint',
      title: 'Hostel Block-A Wing 2 Solar Heater Valve Leak',
      requester: students[6]._id,
      department: 'hostel',
      sector: 'hostel',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 14 * hr),
      details: { hostelBlock: 'Block-A', location: 'Floor 2 Washroom' },
    });

    const reqMaintEscalated = await Request.create({
      requestId: 'REQ-2026-0011',
      type: 'maintenance',
      title: 'Auditorium Main UPS Battery Fault',
      requester: faculty1._id,
      department: 'maintenance',
      sector: 'maintenance',
      risk: 'high',
      escalated: true,
      status: 'escalated',
      currentStepOrder: 1,
      deadline: new Date(Date.now() - 8 * hr),
      citedClause: 'Clause 6.2: Escalated electrical/UPS faults require Maintenance Supervisor dispatch.',
      details: { location: 'Main Auditorium AV Rack', complaintId: seededComplaints[0]._id },
    });

    const reqLibrary = await Request.create({
      requestId: 'REQ-2026-0012',
      type: 'library_book',
      title: 'Designing Data-Intensive Applications (Bulk 5 Copies)',
      requester: faculty3._id,
      department: 'library',
      sector: 'library',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 20 * hr),
      details: { bookTitle: 'Designing Data-Intensive Applications', isbn: '978-1449373320', copies: 5 },
    });

    const reqCertificate = await Request.create({
      requestId: 'REQ-2026-0013',
      type: 'certificate_request',
      title: 'Bonafide & Passport Verification Certificate',
      requester: students[7]._id,
      department: 'office',
      sector: 'office',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 24 * hr),
      details: { certificateType: 'Bonafide Certificate', purpose: 'Passport Renewal' },
    });

    const reqPlacement = await Request.create({
      requestId: 'REQ-2026-0014',
      type: 'placement_activity',
      title: 'FinTech Campus Recruitment Drive Slot',
      requester: students[8]._id,
      department: 'placement',
      sector: 'placement',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 30 * hr),
      details: { company: 'FinStack Technologies', expectedStudents: 85 },
    });

    const reqVisitor = await Request.create({
      requestId: 'REQ-2026-0015',
      type: 'visitor_entry',
      title: 'Industry Accreditation Guest Gate Entry',
      requester: faculty1._id,
      department: 'security',
      sector: 'security',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 6 * hr),
      details: { guestName: 'Dr. Anand Kulkarni', gate: 'Main Gate', visitTime: '10:30 AM' },
    });

    const reqClaim = await Request.create({
      requestId: 'REQ-2026-0016',
      type: 'lost_item_claim',
      title: 'Claim Verification: OnePlus 11R Phone',
      requester: students[0]._id,
      department: 'security',
      sector: 'security',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 10 * hr),
      details: { claimId: seededClaims[0]._id, itemId: seededLf[1]._id },
    });

    const reqCanteenComplaint = await Request.create({
      requestId: 'REQ-2026-0017',
      type: 'canteen_complaint',
      title: 'Morning Counter Token Display Sync Check',
      requester: students[1]._id,
      department: 'canteen',
      sector: 'canteen',
      status: 'in_review',
      currentStepOrder: 1,
      deadline: new Date(Date.now() + 12 * hr),
      details: { description: 'Screen delay at north counter during 10:30 AM break.' },
    });

    await ApprovalStep.insertMany([
      // REQ-2026-0001 (CA approved, pending HOD overdue)
      { request: reqEventPending._id, approver: faculty3._id, approverRole: 'faculty', stepLabel: 'Class Advisor', order: 1, decision: 'approved', decidedBy: faculty3._id, decidedAt: new Date(Date.now() - 10 * hr), reason: 'Section schedule verified' },
      { request: reqEventPending._id, approver: hod._id, approverRole: 'hod', stepLabel: 'HOD ISE', order: 2, decision: 'pending', deadline: new Date(Date.now() - 4 * hr) },
      { request: reqEventPending._id, approver: principal._id, approverRole: 'principal', stepLabel: 'Principal', order: 3, decision: 'pending', deadline: new Date(Date.now() + 20 * hr) },
      // REQ-2026-0002 (Fully approved event)
      { request: reqEventApproved._id, approver: faculty1._id, approverRole: 'faculty', stepLabel: 'Faculty Coordinator', order: 1, decision: 'approved', decidedBy: faculty1._id, decidedAt: new Date(Date.now() - 3 * day), reason: 'Confirmed faculty sponsorship' },
      { request: reqEventApproved._id, approver: hod._id, approverRole: 'hod', stepLabel: 'HOD ISE', order: 2, decision: 'approved', decidedBy: hod._id, decidedAt: new Date(Date.now() - 2 * day), reason: 'Department approved' },
      { request: reqEventApproved._id, approver: principal._id, approverRole: 'principal', stepLabel: 'Principal', order: 3, decision: 'approved', decidedBy: principal._id, decidedAt: new Date(Date.now() - 1 * day), reason: 'Approved with bulk catering enabled' },
      // REQ-2026-0003 (Attendance overdue at CA)
      { request: reqAttendance._id, approver: faculty3._id, approverRole: 'faculty', stepLabel: 'Class Advisor', order: 1, decision: 'pending', deadline: new Date(Date.now() - 2 * hr) },
      { request: reqAttendance._id, approver: hod._id, approverRole: 'hod', stepLabel: 'HOD ISE', order: 2, decision: 'pending' },
      // REQ-2026-0004 (Approved purchase)
      { request: reqPurchaseDept._id, approver: hod._id, approverRole: 'hod', stepLabel: 'HOD', order: 1, decision: 'approved', decidedBy: hod._id, decidedAt: new Date(Date.now() - 2 * day), reason: 'Within dept lab budget' },
      { request: reqPurchaseDept._id, approver: office._id, approverRole: 'office', stepLabel: 'Office Verification', order: 2, decision: 'approved', decidedBy: office._id, decidedAt: new Date(Date.now() - 1 * day), reason: 'Invoice verified' },
      // REQ-2026-0005 (High-value purchase awaiting Management)
      { request: reqPurchaseHigh._id, approver: hod._id, approverRole: 'hod', stepLabel: 'HOD', order: 1, decision: 'approved', decidedBy: hod._id, decidedAt: new Date(Date.now() - 3 * day), reason: 'Research priority' },
      { request: reqPurchaseHigh._id, approver: office._id, approverRole: 'office', stepLabel: 'Administrative Officer', order: 2, decision: 'approved', decidedBy: office._id, decidedAt: new Date(Date.now() - 2 * day), reason: 'Quotations checked' },
      { request: reqPurchaseHigh._id, approver: principal._id, approverRole: 'principal', stepLabel: 'Principal', order: 3, decision: 'approved', decidedBy: principal._id, decidedAt: new Date(Date.now() - 1 * day), reason: 'Recommended for Trust sanction' },
      { request: reqPurchaseHigh._id, approver: management._id, approverRole: 'management', stepLabel: 'Management Trust', order: 4, decision: 'pending', deadline: new Date(Date.now() + 36 * hr) },
      // REQ-2026-0006 (Rejected purchase)
      { request: reqPurchaseRejected._id, approver: hod._id, approverRole: 'hod', stepLabel: 'HOD', order: 1, decision: 'approved', decidedBy: hod._id, decidedAt: new Date(Date.now() - 2 * day), reason: 'Forwarded for stock check' },
      { request: reqPurchaseRejected._id, approver: office._id, approverRole: 'office', stepLabel: 'Office Verification', order: 2, decision: 'rejected', decidedBy: office._id, decidedAt: new Date(Date.now() - 1 * day), reason: 'Auditorium already holds a spare mixer unit in inventory.' },
      // REQ-2026-0007 (Academic grievance awaiting TG)
      { request: reqGrievanceAcad._id, approver: faculty4._id, approverRole: 'faculty', stepLabel: 'Tutor Guardian', order: 1, decision: 'pending', deadline: new Date(Date.now() + 18 * hr) },
      // REQ-2026-0008 (Sensitive grievance strictly isolated to Dean / Grievance Committee)
      { request: reqGrievanceSensitive._id, approver: dean._id, approverRole: 'dean', stepLabel: 'Grievance Committee Chair', order: 1, decision: 'pending', deadline: new Date(Date.now() + 12 * hr) },
      // REQ-2026-0009 & 0010 (Hostel)
      { request: reqHostelLeave._id, approver: residentWarden._id, approverRole: 'maintenance', stepLabel: 'Resident Warden', order: 1, decision: 'pending', deadline: new Date(Date.now() + 8 * hr) },
      { request: reqHostelLeave._id, approver: chiefWarden._id, approverRole: 'hod', stepLabel: 'Chief Warden', order: 2, decision: 'pending' },
      { request: reqHostelComplaint._id, approver: hostelSupervisor._id, approverRole: 'maintenance', stepLabel: 'Hostel Supervisor', order: 1, decision: 'pending', deadline: new Date(Date.now() + 14 * hr) },
      // REQ-2026-0011 (Escalated Maintenance)
      { request: reqMaintEscalated._id, approver: maintenanceMain._id, approverRole: 'maintenance', stepLabel: 'Maintenance Supervisor', order: 1, decision: 'pending', deadline: new Date(Date.now() - 8 * hr), escalated: true },
      // REQ-2026-0012..0017 (Library, Office, Placement, Security, Canteen)
      { request: reqLibrary._id, approver: libraryAssistant._id, approverRole: 'tech_staff', stepLabel: 'Library Assistant', order: 1, decision: 'pending', deadline: new Date(Date.now() + 20 * hr) },
      { request: reqLibrary._id, approver: chiefLibrarian._id, approverRole: 'hod', stepLabel: 'Chief Librarian', order: 2, decision: 'pending' },
      { request: reqCertificate._id, approver: officeAssistant._id, approverRole: 'office', stepLabel: 'Office Assistant', order: 1, decision: 'pending', deadline: new Date(Date.now() + 24 * hr) },
      { request: reqCertificate._id, approver: registrar._id, approverRole: 'office', stepLabel: 'Registrar', order: 2, decision: 'pending' },
      { request: reqPlacement._id, approver: placementCoordinator._id, approverRole: 'faculty', stepLabel: 'Placement Coordinator', order: 1, decision: 'pending', deadline: new Date(Date.now() + 30 * hr) },
      { request: reqPlacement._id, approver: tpo._id, approverRole: 'hod', stepLabel: 'TPO', order: 2, decision: 'pending' },
      { request: reqVisitor._id, approver: gateSecurity._id, approverRole: 'security', stepLabel: 'Gate Security', order: 1, decision: 'pending', deadline: new Date(Date.now() + 6 * hr) },
      { request: reqClaim._id, approver: security._id, approverRole: 'security', stepLabel: 'Security In-charge', order: 1, decision: 'pending', deadline: new Date(Date.now() + 10 * hr) },
      { request: reqCanteenComplaint._id, approver: canteenSupervisor._id, approverRole: 'maintenance', stepLabel: 'Canteen Supervisor', order: 1, decision: 'pending', deadline: new Date(Date.now() + 12 * hr) },
      { request: reqCanteenComplaint._id, approver: canteenManager._id, approverRole: 'hod', stepLabel: 'Canteen Manager', order: 2, decision: 'pending' },
    ]);

    await Delegation.create({
      delegator: principal._id,
      delegate: dean._id,
      role: 'principal',
      startAt: new Date(Date.now() + 3 * day),
      endAt: new Date(Date.now() + 5 * day),
      reason: 'Scheduled academic accreditation conference travel',
      isActive: true,
    });

    // 13. CANTEEN DEMO ORDERS & PAYMENTS (Active + Collected + Bulk Event Catering)
    const dosaItem = seededMenu.find((m) => m.name.includes('Dosa')) || seededMenu[0];
    const comboItem = seededMenu.find((m) => m.name.includes('Thali') || m.name.includes('Tiffin')) || seededMenu[1];
    const mealBoxItem = seededMenu.find((m) => m.name.includes('Group Meal Box')) || seededMenu[seededMenu.length - 1];
    const coffeeItem = seededMenu.find((m) => m.name.includes('Coffee')) || seededMenu[2];

    const cOrders = await CanteenOrder.insertMany([
      {
        user: students[1]._id,
        orderType: 'event_catering',
        linkedRequest: reqEventApproved._id,
        linkedEvent: seededEvents[0]?._id || null,
        eventTitle: reqEventApproved.title,
        routedTo: canteenManager._id,
        expectedHeadcount: 250,
        items: [{ menuItem: mealBoxItem._id, name: mealBoxItem.name, price: mealBoxItem.price, quantity: 3, subtotal: mealBoxItem.price * 3 }],
        total: mealBoxItem.price * 3,
        pickupTime: '12:30 PM Lunch Hall',
        token: 'EVT-001',
        status: 'Accepted',
        paymentMethod: 'online',
        paymentStatus: 'Paid',
        notes: 'Bulk order auto-raised from approved Annual Tech Fest & Expo 2026',
        statusHistory: [
          { status: 'Placed', by: students[1]._id, remark: 'Auto-raised on event approval' },
          { status: 'Accepted', by: canteenManager._id, remark: 'Kitchen prep scheduled' },
        ],
      },
      {
        user: students[0]._id,
        items: [{ menuItem: dosaItem._id, name: dosaItem.name, price: dosaItem.price, quantity: 1, subtotal: dosaItem.price }],
        total: dosaItem.price,
        pickupTime: '10:30 AM - 10:45 AM',
        token: 'CNT-001',
        status: 'Collected',
        paymentMethod: 'cash',
        paymentStatus: 'Paid',
        feedback: { rating: 5, comment: 'Crisp masala dosa and zero counter wait!', submittedAt: new Date() },
        statusHistory: [
          { status: 'Placed', by: students[0]._id, remark: 'Order placed (cash)' },
          { status: 'Ready', by: canteenKitchen._id, remark: 'Ready at counter' },
          { status: 'Collected', by: canteenCounter._id, remark: 'Collected by student' },
        ],
      },
      {
        user: faculty1._id,
        items: [{ menuItem: comboItem._id, name: comboItem.name, price: comboItem.price, quantity: 2, subtotal: comboItem.price * 2 }],
        total: comboItem.price * 2,
        pickupTime: '01:00 PM - 01:15 PM',
        token: 'CNT-002',
        status: 'Ready',
        paymentMethod: 'online',
        paymentStatus: 'Paid',
        statusHistory: [
          { status: 'Placed', by: faculty1._id, remark: 'Online Razorpay sandbox' },
          { status: 'Preparing', by: canteenKitchen._id, remark: 'Cooking' },
          { status: 'Ready', by: canteenKitchen._id, remark: 'Ready for pickup' },
        ],
      },
      {
        user: students[2]._id,
        items: [{ menuItem: coffeeItem._id, name: coffeeItem.name, price: coffeeItem.price, quantity: 2, subtotal: coffeeItem.price * 2 }],
        total: coffeeItem.price * 2,
        pickupTime: '03:30 PM - 03:45 PM',
        token: 'CNT-003',
        status: 'Preparing',
        paymentMethod: 'online',
        paymentStatus: 'Paid',
        statusHistory: [
          { status: 'Placed', by: students[2]._id, remark: 'Online Cashfree sandbox' },
          { status: 'Preparing', by: canteenKitchen._id, remark: 'Brewing fresh' },
        ],
      },
      {
        user: students[3]._id,
        items: [{ menuItem: dosaItem._id, name: dosaItem.name, price: dosaItem.price, quantity: 1, subtotal: dosaItem.price }],
        total: dosaItem.price,
        pickupTime: 'ASAP (10-15 mins)',
        token: 'CNT-004',
        status: 'Accepted',
        paymentMethod: 'cash',
        paymentStatus: 'Pending',
        statusHistory: [{ status: 'Placed', by: students[3]._id, remark: 'Cash at counter' }],
      },
      {
        user: office._id,
        items: [{ menuItem: coffeeItem._id, name: coffeeItem.name, price: coffeeItem.price, quantity: 1, subtotal: coffeeItem.price }],
        total: coffeeItem.price,
        pickupTime: 'ASAP (10-15 mins)',
        token: 'CNT-005',
        status: 'Placed',
        paymentMethod: 'cash',
        paymentStatus: 'Pending',
        statusHistory: [{ status: 'Placed', by: office._id, remark: 'Cash at counter' }],
      },
    ]);

    await Payment.insertMany([
      {
        order: cOrders[0]._id,
        user: students[1]._id,
        method: 'online',
        amount: cOrders[0].total,
        status: 'Paid',
        provider: 'razorpay',
        mode: 'sandbox',
        providerOrderId: 'qr_rzp_EVT001_demo',
        providerPaymentId: 'pay_rzp_EVT001_demo',
        transactionId: 'pay_rzp_EVT001_demo',
        confirmationSource: 'qr_sandbox',
        confirmedBy: canteenManager._id,
        paidAt: new Date(),
      },
      {
        order: cOrders[1]._id,
        user: students[0]._id,
        method: 'cash',
        amount: cOrders[1].total,
        status: 'Paid',
        provider: 'manual',
        mode: 'sandbox',
        transactionId: 'CSH-DEMO-001',
        confirmationSource: 'direct',
        confirmedBy: canteenCounter._id,
        paidAt: new Date(),
      },
      {
        order: cOrders[2]._id,
        user: faculty1._id,
        method: 'online',
        amount: cOrders[2].total,
        status: 'Paid',
        provider: 'razorpay',
        mode: 'sandbox',
        providerOrderId: 'qr_rzp_CNT002_demo',
        providerPaymentId: 'pay_rzp_CNT002_demo',
        transactionId: 'pay_rzp_CNT002_demo',
        confirmationSource: 'qr_sandbox',
        confirmedBy: faculty1._id,
        paidAt: new Date(),
      },
      {
        order: cOrders[3]._id,
        user: students[2]._id,
        method: 'online',
        amount: cOrders[3].total,
        status: 'Paid',
        provider: 'cashfree',
        mode: 'sandbox',
        providerOrderId: 'cf_qr_CNT003_demo',
        providerPaymentId: 'cfpay_CNT003_demo',
        transactionId: 'cfpay_CNT003_demo',
        confirmationSource: 'qr_sandbox',
        confirmedBy: students[2]._id,
        paidAt: new Date(),
      },
      {
        order: cOrders[4]._id,
        user: students[3]._id,
        method: 'cash',
        amount: cOrders[4].total,
        status: 'Pending',
        provider: 'sandbox',
        mode: 'sandbox',
      },
      {
        order: cOrders[5]._id,
        user: office._id,
        method: 'cash',
        amount: cOrders[5].total,
        status: 'Pending',
        provider: 'sandbox',
        mode: 'sandbox',
      },
    ]);

    // Provision the 4 authorized Google demo jury accounts idempotently
    await ensureDemoAccountsSeeded();

    console.log('[Seed] Deterministic WorkflowRules, Policies, 17 Multi-Sector Requests, ApprovalSteps, Delegation, 10 Departments, Canteen Menu & 6 Orders/Payments seeded.');

    console.log('\n============================================================');
    console.log('PEERPULSE: DATABASE SEEDING COMPLETED!');
    console.log('============================================================');
    console.log('Seeded Accounts (all 11 institutional roles; individual passwords via SEED_PWD_* env vars or random per-account generation):');
    console.log('  [MANAGEMENT]  : management@institution.edu (Trust Member)');
    console.log('  [PRINCIPAL]   : principal@institution.edu (Principal)');
    console.log('  [DEAN]        : dean@institution.edu (Dean, committees: [grievance])');
    console.log('  [HOD]         : hod.ise@institution.edu (Head of Department - ISE)');
    console.log('  [OFFICE]      : office@institution.edu, office.super@institution.edu');
    console.log('  [FACULTY]     : faculty1@institution.edu .. faculty4@institution.edu (faculty2 committees: [grievance])');
    console.log('  [TECH_STAFF]  : techstaff@institution.edu (Lab & Technical Support)');
    console.log('  [STUDENTS]    : student01@institution.edu .. student15@institution.edu');
    console.log('  [SECURITY]    : security@institution.edu');
    console.log('  [MAINTENANCE] : maintenance@institution.edu, maintenance1@institution.edu, maintenance2@institution.edu');
    console.log('  [ADMIN]       : admin@institution.edu (System Admin - IT & settings only)');
    console.log('  [HINT]        : Use Forgot Password or SEED_PWD_* env vars for local testing.');
    console.log('============================================================\n');

    process.exit(0);
  } catch (err) {
    console.error('[Seed Error]:', err);
    process.exit(1);
  }
};

seedDatabase();
