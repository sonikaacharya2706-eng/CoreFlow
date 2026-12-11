import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../server.js';
import User from '../models/User.js';
import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import WorkflowRule from '../models/WorkflowRule.js';
import Policy from '../models/Policy.js';
import Delegation from '../models/Delegation.js';
import Committee from '../models/Committee.js';
import AuditLog from '../models/AuditLog.js';
import Notification from '../models/Notification.js';
import Classroom from '../models/Classroom.js';
import Timetable from '../models/Timetable.js';
import RoomBooking from '../models/RoomBooking.js';
import Event from '../models/Event.js';
import Visitor from '../models/Visitor.js';
import Claim from '../models/Claim.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Complaint from '../models/Complaint.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';
import { classifyRequest } from '../agents/classifier.js';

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

describe('Step 8 Integration Suite: Auth Bypass, RBAC Boundaries, Purchase Tiers, Privacy Isolation & Consecutive Demo Runs', () => {
  let student;
  let faculty1;
  let hod;
  let office;
  let principal;
  let management;
  let dean;
  let security;
  let admin;
  let auditorium;

  let usersById;
  let requestsStore;
  let stepsStore;
  let bookingsStore;
  let eventsStore;
  let visitorsStore;
  let timetablesStore;
  let auditStore;
  let originalSecret;

  const signToken = (user, secretOverride) =>
    jwt.sign(
      { id: user._id, role: user.role },
      secretOverride || process.env.JWT_SECRET || 'test_jwt_secret',
      { expiresIn: '1h' }
    );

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

    student = { _id: makeId(), name: 'Demo Student', email: 'student01@institution.edu', role: 'student', designation: 'Student', department: 'ISE', isActive: true };
    faculty1 = { _id: makeId(), name: 'Prof. Coordinator', email: 'faculty1@institution.edu', role: 'faculty', designation: 'Professor', department: 'ISE', isActive: true };
    hod = { _id: makeId(), name: 'Dr. HOD ISE', email: 'hod.ise@institution.edu', role: 'hod', designation: 'Head of Department', department: 'ISE', isActive: true };
    office = { _id: makeId(), name: 'Office Officer', email: 'office@institution.edu', role: 'office', designation: 'Administrative Officer', department: 'Campus Office', isActive: true };
    principal = { _id: makeId(), name: 'Dr. Principal', email: 'principal@institution.edu', role: 'principal', designation: 'Principal', department: 'Administration', isActive: true };
    management = { _id: makeId(), name: 'Trust Member', email: 'management@institution.edu', role: 'management', designation: 'Trust Member', department: 'Managing Trust', isActive: true };
    dean = { _id: makeId(), name: 'Dr. Dean', email: 'dean@institution.edu', role: 'dean', designation: 'Dean', department: 'Academics', committees: ['grievance'], isActive: true };
    security = { _id: makeId(), name: 'Security Lead', email: 'security@institution.edu', role: 'security', designation: 'Security Staff', department: 'Security', isActive: true };
    admin = { _id: makeId(), name: 'Sys Admin', email: 'admin@institution.edu', role: 'admin', designation: 'System Admin', department: 'IT Operations', isActive: true };

    auditorium = {
      _id: makeId(),
      roomNo: 'AUDI-MAIN',
      building: 'Main Campus Auditorium',
      floor: 0,
      capacity: 300,
      type: 'seminar',
      isActive: true,
    };

    const allUsers = [student, faculty1, hod, office, principal, management, dean, security, admin];
    usersById = new Map(allUsers.map((u) => [u._id, u]));

    requestsStore = [];
    stepsStore = [];
    bookingsStore = [];
    eventsStore = [];
    visitorsStore = [];
    timetablesStore = [];
    auditStore = [];

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById.get(id?.toString()) || null)
    );
    vi.spyOn(User, 'findOne').mockImplementation((filter = {}) => {
      if (filter.email) {
        return makeQuery(allUsers.find((u) => u.email === filter.email) || null);
      }
      if (filter.role === 'office') return makeQuery(office);
      if (filter.role === 'principal') return makeQuery(principal);
      return makeQuery(office);
    });
    vi.spyOn(User, 'find').mockImplementation((filter = {}) => {
      let matches = allUsers.filter((u) => u.isActive);
      if (filter.role === 'faculty') matches = matches.filter((u) => u.role === 'faculty');
      else if (filter.role?.$in) matches = matches.filter((u) => filter.role.$in.includes(u.role));
      else if (filter.role?.$ne === 'admin') matches = matches.filter((u) => u.role !== 'admin');
      return makeQuery(matches);
    });

    vi.spyOn(WorkflowRule, 'find').mockReturnValue(makeQuery(DEFAULT_WORKFLOW_RULES));
    vi.spyOn(Policy, 'find').mockReturnValue(makeQuery(DEFAULT_POLICIES));
    vi.spyOn(Delegation, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Committee, 'find').mockReturnValue(
      makeQuery([{ _id: makeId(), slug: 'grievance', name: 'Grievance Committee', members: [dean._id], isActive: true }])
    );

    vi.spyOn(Classroom, 'findById').mockImplementation((id) =>
      makeQuery(id?.toString() === auditorium._id ? auditorium : null)
    );
    vi.spyOn(Classroom, 'findOne').mockReturnValue(makeQuery(auditorium));
    vi.spyOn(Classroom, 'find').mockReturnValue(makeQuery([auditorium]));

    vi.spyOn(Timetable, 'find').mockReturnValue(makeQuery(timetablesStore));
    vi.spyOn(RoomBooking, 'find').mockImplementation(() => makeQuery(bookingsStore));
    vi.spyOn(RoomBooking, 'create').mockImplementation(async (payload) => {
      const doc = hydrateDoc({ ...payload, _id: makeId(), createdAt: new Date() });
      bookingsStore.push(doc);
      return doc;
    });

    vi.spyOn(Event, 'create').mockImplementation(async (payload) => {
      const doc = hydrateDoc({ ...payload, _id: makeId(), createdAt: new Date() });
      eventsStore.push(doc);
      return doc;
    });

    vi.spyOn(Visitor, 'find').mockReturnValue(makeQuery(visitorsStore));
    vi.spyOn(Visitor, 'findById').mockImplementation((id) =>
      makeQuery(visitorsStore.find((v) => v._id === id?.toString()) || null)
    );
    vi.spyOn(Visitor, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(Visitor, 'create').mockImplementation(async (payload) => {
      const doc = hydrateDoc({ ...payload, _id: makeId(), createdAt: new Date() });
      visitorsStore.push(doc);
      return doc;
    });

    vi.spyOn(LostFoundItem, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Claim, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Complaint, 'find').mockReturnValue(makeQuery([]));

    vi.spyOn(Request, 'findOne').mockImplementation(() => {
      const last = requestsStore.length > 0 ? requestsStore[requestsStore.length - 1] : null;
      return makeQuery(last);
    });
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
            if (clause.requester && r.requester?.toString() === clause.requester?.toString()) return true;
            if (clause._id?.$in) return clause._id.$in.map((x) => x.toString()).includes(r._id);
            if (clause.isSensitive?.$ne === true && !r.isSensitive) {
              if (!clause.department || r.department === clause.department) return true;
            }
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
    vi.spyOn(ApprovalStep, 'find').mockImplementation((filter = {}) => {
      const list = stepsStore
        .filter((s) => {
          if (filter.request && s.request?.toString() !== filter.request?.toString()) return false;
          if (filter.decision && s.decision !== filter.decision) return false;
          if (filter.$or) {
            return filter.$or.some((clause) => {
              if (clause.approver?.$in) {
                return clause.approver.$in.map((x) => x.toString()).includes(s.approver?.toString());
              }
              if (clause.approver && s.approver?.toString() === clause.approver?.toString()) return true;
              if (clause.originalApprover && s.originalApprover?.toString() === clause.originalApprover?.toString()) {
                return true;
              }
              return false;
            });
          }
          return true;
        })
        .sort((a, b) => a.order - b.order)
        .map((s) => ({
          ...s,
          request: (() => {
            const rq = requestsStore.find((r) => r._id === s.request?.toString());
            return rq ? { ...rq, requester: usersById.get(rq.requester?.toString()) || rq.requester } : s.request;
          })(),
          approver: usersById.get(s.approver?.toString()) || s.approver,
          save: s.save,
        }));
      return makeQuery(list);
    });
    vi.spyOn(ApprovalStep, 'findById').mockImplementation((id) =>
      makeQuery(stepsStore.find((s) => s._id === id?.toString()) || null)
    );
    vi.spyOn(ApprovalStep, 'findByIdAndUpdate').mockResolvedValue(null);

    vi.spyOn(AuditLog, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(AuditLog, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(AuditLog, 'create').mockImplementation(async (entry) => {
      auditStore.push(entry);
      return { _id: makeId(), ...entry };
    });
    vi.spyOn(Notification, 'insertMany').mockResolvedValue([]);
    vi.spyOn(Notification, 'create').mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete mongoose.connection.readyState;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  it('blocks unauthorized auth bypass attempts (missing/forged JWT, typed-email Google login, /set-password, duplicate email takeover)', async () => {
    // 1. Missing or forged Bearer tokens rejected
    expect((await request(app).get('/api/requests')).status).toBe(401);
    expect(
      (await request(app).get('/api/requests').set('Authorization', 'Bearer malformed.token.value')).status
    ).toBe(401);
    expect(
      (await request(app).get('/api/requests').set('Authorization', `Bearer ${signToken(admin, 'wrong_secret')}`)).status
    ).toBe(401);

    // 2. Legacy Google email-only bypass rejected
    const googleBypass = await request(app)
      .post('/api/auth/google')
      .send({ email: 'admin@institution.edu', name: 'Attacker' });
    expect([400, 401]).toContain(googleBypass.status);

    // 3. Legacy /api/auth/set-password endpoint deleted
    const setPwd = await request(app)
      .post('/api/auth/set-password')
      .send({ email: 'admin@institution.edu', password: 'NewPassword123!' });
    expect([404, 410]).toContain(setPwd.status);

    // 4. Registration with existing email fails (no takeover)
    const dupReg = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Hijacker', email: 'student01@institution.edu', password: 'StrongPassword123!' });
    expect([400, 409]).toContain(dupReg.status);
  });

  it('enforces strict RBAC role permission boundaries across Admin, Student, Security, and Approver endpoints', async () => {
    // Student cannot read audit logs, users, visitors on campus, or moderate claims
    expect((await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${signToken(student)}`)).status).toBe(403);
    expect((await request(app).get('/api/users').set('Authorization', `Bearer ${signToken(student)}`)).status).toBe(403);
    expect((await request(app).get('/api/visitors/on-campus').set('Authorization', `Bearer ${signToken(student)}`)).status).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/claims/${makeId()}/decision`)
          .set('Authorization', `Bearer ${signToken(student)}`)
          .send({ status: 'approved' })
      ).status
    ).toBe(403);

    // Faculty cannot access Security's on-campus visitor registry
    expect((await request(app).get('/api/visitors/on-campus').set('Authorization', `Bearer ${signToken(faculty1)}`)).status).toBe(403);

    // Security CAN access on-campus visitors
    expect((await request(app).get('/api/visitors/on-campus').set('Authorization', `Bearer ${signToken(security)}`)).status).toBe(200);

    // System Admin cannot view or submit institutional requests/grievances or approve steps
    expect((await request(app).get('/api/requests').set('Authorization', `Bearer ${signToken(admin)}`)).status).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/requests')
          .set('Authorization', `Bearer ${signToken(admin)}`)
          .send({ type: 'student_event', title: 'Disallowed Admin Request' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/approvals/${makeId()}/decide`)
          .set('Authorization', `Bearer ${signToken(admin)}`)
          .send({ decision: 'approved' })
      ).status
    ).toBe(403);
  });

  it('enforces purchase thresholds and sensitive grievance PII bypass + visibility isolation', async () => {
    // 1. Purchase threshold routing: high value (> 100,000) goes to Management
    const highPurchase = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({ type: 'purchase', title: '3D Bioprinter Lab Unit', amount: 220000, department: 'ISE' });
    expect(highPurchase.status).toBe(201);
    expect(highPurchase.body.data.steps.map((s) => s.approverRole)).toEqual([
      'faculty',
      'hod',
      'office',
      'principal',
      'management',
    ]);

    // 2. Sensitive grievance bypasses external AI and strips PII while isolating visibility from Principal & Admin
    const externalAiSpy = vi.fn();
    const sensitiveClassify = await classifyRequest(
      {
        rawText: 'Confidential harassment report by Demo Student (student01@institution.edu, 9876543210)',
        isSensitive: true,
        knownNames: ['Demo Student'],
      },
      { llmClient: externalAiSpy }
    );
    expect(externalAiSpy).not.toHaveBeenCalled();
    expect(sensitiveClassify.bypassedExternalAI).toBe(true);
    expect(sensitiveClassify.redactedText).not.toContain('Demo Student');
    expect(sensitiveClassify.redactedText).not.toContain('student01@institution.edu');

    const sensitiveReq = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'academic_grievance',
        title: 'Sensitive Safety Report',
        rawText: 'Confidential bullying incident involving Demo Student (9876543210)',
        isSensitive: true,
        department: 'ISE',
      });
    expect(sensitiveReq.status).toBe(201);
    const reqId = sensitiveReq.body.data.request._id;

    expect(
      (await request(app).get(`/api/requests/${reqId}`).set('Authorization', `Bearer ${signToken(principal)}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/requests/${reqId}`).set('Authorization', `Bearer ${signToken(admin)}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/requests/${reqId}`).set('Authorization', `Bearer ${signToken(dean)}`)).status
    ).toBe(200);
  });

  it('executes the complete multi-agent workflow demo twice consecutively with auto room booking, event publication, guest pass, and audit trail', async () => {
    const runFullDemo = async (runNumber, eventDate, startTime, endTime) => {
      // Phase 1: Free-text classification & policy check
      const analyzeRes = await request(app)
        .post('/api/requests/analyze')
        .set('Authorization', `Bearer ${signToken(student)}`)
        .send({
          rawText: `Demo Student (student01@institution.edu) proposes AI Summit Run ${runNumber} in AUDI-MAIN for 160 students.`,
        });
      expect(analyzeRes.status).toBe(200);
      expect(analyzeRes.body.data.classification.suggestedType).toBe('student_event');
      expect(analyzeRes.body.data.policy.clauseId).toMatch(/^POL-EVT-/);

      // Phase 2: Submit Student Event request targeting Auditorium
      const createRes = await request(app)
        .post('/api/requests')
        .set('Authorization', `Bearer ${signToken(student)}`)
        .send({
          rawText: `Host AI Summit Run ${runNumber} in AUDI-MAIN on ${eventDate} from ${startTime} to ${endTime} for 160 students.`,
          title: `Campus AI Summit Run ${runNumber}`,
          department: 'ISE',
          details: {
            classroomId: auditorium._id,
            venue: 'AUDI-MAIN',
            eventDate,
            startTime,
            endTime,
            capacity: 160,
            facultyCoordinatorId: faculty1._id,
          },
        });
      expect(createRes.status).toBe(201);
      const reqDoc = createRes.body.data.request;
      const steps = createRes.body.data.steps;
      expect(reqDoc.requestId).toBe(`REQ-${new Date().getFullYear()}-000${runNumber}`);
      expect(steps.map((s) => s.approverRole)).toEqual(['faculty', 'hod', 'principal']);

      // Phase 3: Human approval chain (Faculty -> HOD -> Principal)
      const facRes = await request(app)
        .post(`/api/approvals/${steps[0]._id}/decide`)
        .set('Authorization', `Bearer ${signToken(faculty1)}`)
        .send({ decision: 'approved', reason: `Coordinator endorsed Run ${runNumber}` });
      expect(facRes.status).toBe(200);

      const hodRes = await request(app)
        .post(`/api/approvals/${steps[1]._id}/decide`)
        .set('Authorization', `Bearer ${signToken(hod)}`)
        .send({ decision: 'approved', reason: `HOD cleared Run ${runNumber}` });
      expect(hodRes.status).toBe(200);

      const priRes = await request(app)
        .post(`/api/approvals/${steps[2]._id}/decide`)
        .set('Authorization', `Bearer ${signToken(principal)}`)
        .send({ decision: 'approved', reason: `Principal approved Run ${runNumber}` });
      expect(priRes.status).toBe(200);
      expect(priRes.body.data.isFinalApproval).toBe(true);
      expect(priRes.body.data.executionResult.guestPassesEnabled).toBe(true);

      // Phase 4: Guest Visitor Pass issued for approved event
      const visitorRes = await request(app)
        .post('/api/visitors')
        .set('Authorization', `Bearer ${signToken(faculty1)}`)
        .send({
          name: `Keynote Guest ${runNumber}`,
          phone: `987654321${runNumber}`,
          purpose: `Speaker for AI Summit Run ${runNumber}`,
          personToMeet: faculty1._id,
          eventRequestId: reqDoc._id,
        });
      expect(visitorRes.status).toBe(201);

      return reqDoc;
    };

    await runFullDemo(1, '2026-12-23', '09:00', '12:00');
    await runFullDemo(2, '2026-12-24', '14:00', '17:00');

    expect(requestsStore).toHaveLength(2);
    expect(bookingsStore).toHaveLength(2);
    expect(eventsStore).toHaveLength(2);
    expect(visitorsStore).toHaveLength(2);
    // 2 submissions + 6 approvals = 8 Request audit records (+ 2 REGISTER_VISITOR logs = 10 total)
    expect(auditStore.filter((a) => a.entity === 'Request')).toHaveLength(8);
    expect(auditStore).toHaveLength(10);
  });
});
