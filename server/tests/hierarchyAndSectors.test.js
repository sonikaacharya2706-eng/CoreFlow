import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../server.js';
import User from '../models/User.js';
import Department from '../models/Department.js';
import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import WorkflowRule from '../models/WorkflowRule.js';
import Policy from '../models/Policy.js';
import Delegation from '../models/Delegation.js';
import Committee from '../models/Committee.js';
import AuditLog from '../models/AuditLog.js';
import Notification from '../models/Notification.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';
import { buildChainPayloads, matchWorkflowRule } from '../workflows/approvalEngine.js';
import { computeHierarchyScope } from '../middleware/rbac.js';
import { INSTITUTIONAL_DEPARTMENTS, ROLE_METADATA } from '../../client/src/app/permissions.js';

const makeId = () => new mongoose.Types.ObjectId().toString();

const makeQuery = (result) => {
  const q = {
    select: () => q,
    populate: () => q,
    sort: () => q,
    skip: () => q,
    limit: () => q,
    lean: () => q,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
};

describe('Institutional Hierarchy Schema, Sectors & Extended Designations', () => {
  it('supports all 8 operational sectors + Administration/Management in Department model and ROLE_METADATA', () => {
    const operational = INSTITUTIONAL_DEPARTMENTS.filter((d) => d.isOperationalSector).map((d) => d.slug);
    expect(operational).toEqual([
      'education',
      'canteen',
      'office',
      'security',
      'placement',
      'library',
      'hostel',
      'maintenance',
    ]);

    expect(ROLE_METADATA.faculty.designations).toEqual(expect.arrayContaining(['CA', 'TG', 'Placement Coordinator']));
    expect(ROLE_METADATA.hod.designations).toEqual(
      expect.arrayContaining(['TPO', 'Chief Warden', 'Chief Librarian', 'Canteen Manager', 'Maintenance Manager'])
    );
    expect(ROLE_METADATA.office.designations).toEqual(
      expect.arrayContaining(['Administrative Officer', 'Registrar', 'Office Assistant'])
    );
    expect(ROLE_METADATA.maintenance.designations).toEqual(
      expect.arrayContaining(['Resident Warden', 'Hostel Supervisor', 'Canteen Supervisor'])
    );
    expect(ROLE_METADATA.security.designations).toEqual(
      expect.arrayContaining(['Gate Security', 'Security In-charge'])
    );
    expect(ROLE_METADATA.student.designations).toEqual(expect.arrayContaining(['Student', 'CR']));

    for (const d of INSTITUTIONAL_DEPARTMENTS) {
      const doc = new Department(d);
      expect(doc.validateSync()).toBeUndefined();
    }

    const mentor = new User({
      name: 'Class Advisor',
      email: 'ca.ise@institution.edu',
      password: 'StrongPassword123!',
      role: 'faculty',
      designation: 'CA',
      department: 'ISE',
      sector: 'education',
      assignedClass: 'ISE-3A',
      assignedStudents: [new mongoose.Types.ObjectId()],
    });
    expect(mentor.validateSync()).toBeUndefined();
    expect(mentor.assignedStudents).toHaveLength(1);
    expect(mentor.assignedClass).toBe('ISE-3A');
  });

  it('routes every institutional sector & cross-department workflow to exact designated approvers', () => {
    const s1 = { _id: makeId(), name: 'Mentee A', role: 'student', department: 'ISE', year: 3, section: 'A', isActive: true };
    const ca = { _id: makeId(), name: 'CA ISE', role: 'faculty', designation: 'CA', department: 'ISE', sector: 'education', assignedStudents: [s1._id], isActive: true };
    const tg = { _id: makeId(), name: 'TG ISE', role: 'faculty', designation: 'TG', department: 'ISE', sector: 'education', assignedStudents: [s1._id], isActive: true };
    const hod = { _id: makeId(), name: 'HOD ISE', role: 'hod', designation: 'Head of Department', department: 'ISE', sector: 'education', isActive: true };
    const residentWarden = { _id: makeId(), name: 'Res Warden', role: 'maintenance', designation: 'Resident Warden', department: 'hostel', sector: 'hostel', isActive: true };
    const hostelSup = { _id: makeId(), name: 'Hostel Sup', role: 'maintenance', designation: 'Hostel Supervisor', department: 'hostel', sector: 'hostel', isActive: true };
    const chiefWarden = { _id: makeId(), name: 'Chief Warden', role: 'hod', designation: 'Chief Warden', department: 'hostel', sector: 'hostel', isActive: true };
    const libAsst = { _id: makeId(), name: 'Lib Asst', role: 'tech_staff', designation: 'Library Assistant', department: 'library', sector: 'library', isActive: true };
    const chiefLibrarian = { _id: makeId(), name: 'Chief Lib', role: 'hod', designation: 'Chief Librarian', department: 'library', sector: 'library', isActive: true };
    const gateSec = { _id: makeId(), name: 'Gate Guard', role: 'security', designation: 'Gate Security', department: 'security', sector: 'security', isActive: true };
    const secIncharge = { _id: makeId(), name: 'Sec Incharge', role: 'security', designation: 'Security In-charge', department: 'security', sector: 'security', isActive: true };
    const placeCoord = { _id: makeId(), name: 'Place Coord', role: 'faculty', designation: 'Placement Coordinator', department: 'placement', sector: 'placement', isActive: true };
    const tpo = { _id: makeId(), name: 'TPO Head', role: 'hod', designation: 'TPO', department: 'placement', sector: 'placement', isActive: true };
    const officeAsst = { _id: makeId(), name: 'Office Asst', role: 'office', designation: 'Office Assistant', department: 'office', sector: 'office', isActive: true };
    const registrar = { _id: makeId(), name: 'Registrar', role: 'office', designation: 'Registrar', department: 'office', sector: 'office', isActive: true };
    const canteenSup = { _id: makeId(), name: 'Canteen Sup', role: 'maintenance', designation: 'Canteen Supervisor', department: 'canteen', sector: 'canteen', isActive: true };
    const canteenMgr = { _id: makeId(), name: 'Canteen Mgr', role: 'hod', designation: 'Canteen Manager', department: 'canteen', sector: 'canteen', isActive: true };

    const users = [
      s1, ca, tg, hod, residentWarden, hostelSup, chiefWarden, libAsst, chiefLibrarian,
      gateSec, secIncharge, placeCoord, tpo, officeAsst, registrar, canteenSup, canteenMgr,
    ];

    const resolveChainIds = (type, ctx = {}) => {
      const rule = matchWorkflowRule(type, ctx, DEFAULT_WORKFLOW_RULES);
      const payloads = buildChainPayloads({
        requestDoc: { _id: makeId(), details: {} },
        requester: s1,
        rule,
        users,
        activeDelegations: [],
        committees: [],
      });
      return payloads.map((p) => p.approver);
    };

    expect(resolveChainIds('attendance_correction')).toEqual([ca._id, hod._id]);
    expect(resolveChainIds('student_grievance')).toEqual([tg._id, hod._id]);
    expect(resolveChainIds('hostel_leave')).toEqual([residentWarden._id, chiefWarden._id]);
    expect(resolveChainIds('hostel_complaint')).toEqual([hostelSup._id, chiefWarden._id]);
    expect(resolveChainIds('library_book')).toEqual([libAsst._id, chiefLibrarian._id]);
    expect(resolveChainIds('visitor_entry')).toEqual([gateSec._id, secIncharge._id]);
    expect(resolveChainIds('placement_activity')).toEqual([placeCoord._id, tpo._id]);
    expect(resolveChainIds('certificate_request')).toEqual([officeAsst._id, registrar._id]);
    expect(resolveChainIds('canteen_complaint')).toEqual([canteenSup._id, canteenMgr._id]);
    expect(resolveChainIds('purchase', { amount: 12000, sector: 'library' })).toEqual([
      libAsst._id,
      chiefLibrarian._id,
      officeAsst._id,
    ]);
    expect(resolveChainIds('purchase', { amount: 18000, sector: 'canteen' })).toEqual([
      canteenSup._id,
      canteenMgr._id,
      officeAsst._id,
    ]);
  });
});

describe('Hierarchy RBAC Data Scoping (CA/TG Mentees, Sector Heads, Students)', () => {
  let student1;
  let student2;
  let caMentor;
  let hostelHead;
  let libraryHead;
  let registrar;
  let gateSec;
  let secIncharge;
  let usersById;
  let requestsStore;
  let stepsStore;
  let originalSecret;

  const signToken = (user) =>
    jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET || 'test_jwt_secret', {
      expiresIn: '1h',
    });

  const hydrateDoc = (raw) => {
    const doc = { ...raw };
    doc.save = vi.fn(async function save() {
      const { requester, ...rest } = this;
      Object.assign(doc, rest);
      if (requester && typeof requester === 'object' && requester._id) {
        doc.requester = requester._id;
      }
      return doc;
    });
    return doc;
  };

  beforeEach(() => {
    originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';

    student1 = { _id: makeId(), name: 'Student One', email: 's1@institution.edu', role: 'student', designation: 'CR', department: 'ISE', year: 3, section: 'A', isActive: true };
    student2 = { _id: makeId(), name: 'Student Two', email: 's2@institution.edu', role: 'student', designation: 'Student', department: 'CSE', year: 2, section: 'B', isActive: true };
    caMentor = {
      _id: makeId(),
      name: 'CA Mentor',
      email: 'ca@institution.edu',
      role: 'faculty',
      designation: 'CA',
      department: 'ISE',
      sector: 'education',
      assignedClass: 'ISE-3A',
      assignedStudents: [student1._id],
      isActive: true,
    };
    hostelHead = {
      _id: makeId(),
      name: 'Chief Warden',
      email: 'cw@institution.edu',
      role: 'hod',
      designation: 'Chief Warden',
      department: 'hostel',
      sector: 'hostel',
      isActive: true,
    };
    libraryHead = {
      _id: makeId(),
      name: 'Chief Librarian',
      email: 'lib@institution.edu',
      role: 'hod',
      designation: 'Chief Librarian',
      department: 'library',
      sector: 'library',
      isActive: true,
    };
    registrar = {
      _id: makeId(),
      name: 'Registrar',
      email: 'registrar@institution.edu',
      role: 'office',
      designation: 'Registrar',
      department: 'office',
      sector: 'office',
      isActive: true,
    };
    gateSec = {
      _id: makeId(),
      name: 'Gate Security',
      email: 'gate@institution.edu',
      role: 'security',
      designation: 'Gate Security',
      department: 'security',
      sector: 'security',
      isActive: true,
    };
    secIncharge = {
      _id: makeId(),
      name: 'Security In-charge',
      email: 'sec@institution.edu',
      role: 'security',
      designation: 'Security In-charge',
      department: 'security',
      sector: 'security',
      isActive: true,
    };

    const allUsers = [student1, student2, caMentor, hostelHead, libraryHead, registrar, gateSec, secIncharge];
    usersById = new Map(allUsers.map((u) => [u._id, u]));
    requestsStore = [];
    stepsStore = [];

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById.get(id?.toString()) || null)
    );
    vi.spyOn(User, 'findOne').mockReturnValue(makeQuery(registrar));
    vi.spyOn(User, 'find').mockReturnValue(makeQuery(allUsers));
    vi.spyOn(WorkflowRule, 'find').mockReturnValue(makeQuery(DEFAULT_WORKFLOW_RULES));
    vi.spyOn(Policy, 'find').mockReturnValue(makeQuery(DEFAULT_POLICIES));
    vi.spyOn(Delegation, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Committee, 'find').mockReturnValue(makeQuery([]));

    vi.spyOn(Request, 'findOne').mockImplementation(() => makeQuery(requestsStore[requestsStore.length - 1] || null));
    vi.spyOn(Request, 'create').mockImplementation(async (payload) => {
      const doc = hydrateDoc({ ...payload, _id: makeId(), createdAt: new Date() });
      requestsStore.push(doc);
      return doc;
    });
    vi.spyOn(Request, 'find').mockImplementation((filter = {}) => {
      const list = requestsStore.filter((r) => {
        if (filter.requester && r.requester?.toString() !== filter.requester?.toString()) return false;
        if (filter.$or) {
          return filter.$or.some((clause) => {
            if (clause.requester?.$in) {
              return clause.requester.$in.map((x) => x.toString()).includes(r.requester?.toString()) &&
                (!clause.isSensitive || !r.isSensitive);
            }
            if (clause.requester && r.requester?.toString() === clause.requester?.toString()) return true;
            if (clause._id?.$in) return clause._id.$in.map((x) => x.toString()).includes(r._id);
            if (clause.sector && clause.sector === r.sector && (!clause.isSensitive || !r.isSensitive)) return true;
            if (clause.department && clause.department === r.department && (!clause.isSensitive || !r.isSensitive)) return true;
            return false;
          });
        }
        return true;
      });
      return makeQuery(list);
    });
    vi.spyOn(Request, 'findById').mockImplementation((id) => {
      const doc = requestsStore.find((r) => r._id === id?.toString()) || null;
      if (!doc) return makeQuery(null);
      return makeQuery({
        ...doc,
        requester: usersById.get(doc.requester?.toString()) || doc.requester,
        save: doc.save,
      });
    });

    vi.spyOn(ApprovalStep, 'insertMany').mockImplementation(async (payloads) => {
      const inserted = payloads.map((p) => hydrateDoc({ ...p, _id: makeId(), createdAt: new Date() }));
      stepsStore.push(...inserted);
      return inserted;
    });
    vi.spyOn(ApprovalStep, 'findByIdAndUpdate').mockResolvedValue(null);
    vi.spyOn(ApprovalStep, 'find').mockImplementation((filter = {}) => {
      const list = stepsStore
        .filter((s) => {
          if (filter.request && s.request?.toString() !== filter.request?.toString()) return false;
          if (filter.$or) {
            return filter.$or.some((clause) => {
              if (clause.approver && s.approver?.toString() === clause.approver?.toString()) return true;
              if (clause.originalApprover && s.originalApprover?.toString() === clause.originalApprover?.toString()) {
                return true;
              }
              return false;
            });
          }
          return true;
        })
        .map((s) => ({
          ...s,
          approver: usersById.get(s.approver?.toString()) || s.approver,
          save: s.save,
        }));
      return makeQuery(list);
    });

    vi.spyOn(AuditLog, 'create').mockResolvedValue({});
    vi.spyOn(Notification, 'insertMany').mockResolvedValue([]);
    vi.spyOn(Notification, 'create').mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete mongoose.connection.readyState;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  it('scopes CA/TG to assigned mentees, sector heads to own department queue, and students to own records only', async () => {
    expect(computeHierarchyScope(caMentor).scopeType).toBe('mentees');
    expect(computeHierarchyScope(hostelHead).scopeType).toBe('department');
    expect(computeHierarchyScope(student1).scopeType).toBe('self');

    // Mentee (student1) submits a hostel leave request (department: hostel)
    const hostelLeave = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student1)}`)
      .send({
        type: 'hostel_leave',
        title: 'Weekend Home Leave',
        department: 'hostel',
        sector: 'hostel',
      });
    expect(hostelLeave.status).toBe(201);
    const s1ReqId = hostelLeave.body.data.request._id;

    // Non-mentee (student2) submits a library book request (department: library)
    const libBook = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student2)}`)
      .send({
        type: 'library_book',
        title: 'Operating Systems Reference Copy',
        department: 'library',
        sector: 'library',
      });
    expect(libBook.status).toBe(201);
    const s2ReqId = libBook.body.data.request._id;

    // CA Mentor sees student1's request (mentee) in list & detail, NOT student2's request (403)
    const caList = await request(app).get('/api/requests').set('Authorization', `Bearer ${signToken(caMentor)}`);
    expect(caList.status).toBe(200);
    expect(caList.body.data.map((r) => r._id)).toContain(s1ReqId);
    expect(caList.body.data.map((r) => r._id)).not.toContain(s2ReqId);
    expect((await request(app).get(`/api/requests/${s1ReqId}`).set('Authorization', `Bearer ${signToken(caMentor)}`)).status).toBe(200);
    expect((await request(app).get(`/api/requests/${s2ReqId}`).set('Authorization', `Bearer ${signToken(caMentor)}`)).status).toBe(403);

    // Chief Warden (hostel) sees hostel queue ONLY, NOT library request
    const cwList = await request(app).get('/api/requests').set('Authorization', `Bearer ${signToken(hostelHead)}`);
    expect(cwList.status).toBe(200);
    expect(cwList.body.data.map((r) => r._id)).toEqual([s1ReqId]);
    expect((await request(app).get(`/api/requests/${s2ReqId}`).set('Authorization', `Bearer ${signToken(hostelHead)}`)).status).toBe(403);

    // Chief Librarian (library) sees library queue ONLY
    const libList = await request(app).get('/api/requests').set('Authorization', `Bearer ${signToken(libraryHead)}`);
    expect(libList.status).toBe(200);
    expect(libList.body.data.map((r) => r._id)).toEqual([s2ReqId]);

    // Student1 sees ONLY own request; cannot open Student2's request (403)
    const s1List = await request(app).get('/api/requests').set('Authorization', `Bearer ${signToken(student1)}`);
    expect(s1List.status).toBe(200);
    expect(s1List.body.data.map((r) => r._id)).toEqual([s1ReqId]);
    expect((await request(app).get(`/api/requests/${s2ReqId}`).set('Authorization', `Bearer ${signToken(student1)}`)).status).toBe(403);
  });
});
