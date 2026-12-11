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
import * as socketService from '../services/socket.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';

const makeId = () => new mongoose.Types.ObjectId().toString();

const makeQuery = (result) => {
  const q = {
    select: () => q,
    populate: () => q,
    sort: () => q,
    limit: () => q,
    lean: () => q,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
};

describe('Steps 6 & 7: Purchase Tiers, Sensitive Privacy & Existing Module Hooks', () => {
  let student;
  let faculty1;
  let hod;
  let office;
  let principal;
  let management;
  let dean;
  let security;
  let maintenance;
  let admin;
  let classroom;

  let usersById;
  let requestsStore;
  let stepsStore;
  let bookingsStore;
  let eventsStore;
  let visitorsStore;
  let timetablesStore;
  let claimsStore;
  let itemsStore;
  let complaintsStore;
  let auditStore;
  let originalSecret;

  const signToken = (user) =>
    jwt.sign({ id: user._id }, process.env.JWT_SECRET || 'test_jwt_secret', { expiresIn: '1h' });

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

    student = { _id: makeId(), name: 'Student 1', email: 's1@institution.edu', role: 'student', department: 'ISE', isActive: true };
    faculty1 = { _id: makeId(), name: 'Faculty 1', email: 'f1@institution.edu', role: 'faculty', department: 'ISE', isActive: true };
    hod = { _id: makeId(), name: 'HOD ISE', email: 'hod@institution.edu', role: 'hod', department: 'ISE', isActive: true };
    office = { _id: makeId(), name: 'Office Admin', email: 'office@institution.edu', role: 'office', department: 'Administration', isActive: true };
    principal = { _id: makeId(), name: 'Principal', email: 'principal@institution.edu', role: 'principal', department: 'Administration', isActive: true };
    management = { _id: makeId(), name: 'Trust Member', email: 'mgmt@institution.edu', role: 'management', department: 'Trust', isActive: true };
    dean = { _id: makeId(), name: 'Dean', email: 'dean@institution.edu', role: 'dean', department: 'Administration', committees: ['grievance'], isActive: true };
    security = { _id: makeId(), name: 'Security Chief', email: 'security@institution.edu', role: 'security', department: 'Security', isActive: true };
    maintenance = { _id: makeId(), name: 'Maint Staff', email: 'maint@institution.edu', role: 'maintenance', department: 'Facilities', isActive: true };
    admin = { _id: makeId(), name: 'Sys Admin', email: 'admin@institution.edu', role: 'admin', department: 'IT', isActive: true };

    classroom = { _id: makeId(), roomNo: 'AUDI-101', building: 'Main Block', floor: 1, capacity: 300, type: 'seminar', isActive: true };

    const allUsers = [student, faculty1, hod, office, principal, management, dean, security, maintenance, admin];
    usersById = new Map(allUsers.map((u) => [u._id, u]));

    requestsStore = [];
    stepsStore = [];
    bookingsStore = [];
    eventsStore = [];
    visitorsStore = [];
    timetablesStore = [];
    claimsStore = [];
    itemsStore = [];
    complaintsStore = [];
    auditStore = [];

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById.get(id?.toString()) || null)
    );
    vi.spyOn(User, 'findOne').mockImplementation((filter = {}) => {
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
      makeQuery(id?.toString() === classroom._id ? classroom : null)
    );
    vi.spyOn(Classroom, 'findOne').mockReturnValue(makeQuery(classroom));
    vi.spyOn(Classroom, 'find').mockReturnValue(makeQuery([classroom]));

    vi.spyOn(Timetable, 'find').mockImplementation((filter = {}) => {
      const list = timetablesStore.filter((t) => {
        if (filter.classroom && t.classroom?.toString() !== filter.classroom?.toString()) return false;
        if (filter.dayOfWeek !== undefined && t.dayOfWeek !== filter.dayOfWeek) return false;
        if (filter.status && t.status !== filter.status) return false;
        return true;
      });
      return makeQuery(list);
    });

    vi.spyOn(RoomBooking, 'find').mockImplementation((filter = {}) => {
      const list = bookingsStore.filter((b) => {
        if (filter.classroom && b.classroom?.toString() !== filter.classroom?.toString()) return false;
        if (filter.status && b.status !== filter.status) return false;
        return true;
      });
      return makeQuery(list);
    });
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

    vi.spyOn(Visitor, 'create').mockImplementation(async (payload) => {
      const doc = hydrateDoc({ ...payload, _id: makeId(), createdAt: new Date() });
      visitorsStore.push(doc);
      return doc;
    });
    vi.spyOn(Visitor, 'findById').mockImplementation((id) =>
      makeQuery(visitorsStore.find((v) => v._id === id?.toString()) || null)
    );

    vi.spyOn(Claim, 'findById').mockImplementation((id) =>
      makeQuery(claimsStore.find((c) => c._id === id?.toString()) || null)
    );
    vi.spyOn(LostFoundItem, 'findByIdAndUpdate').mockImplementation(async (id, patch) => {
      const item = itemsStore.find((it) => it._id === id?.toString());
      if (item) Object.assign(item, patch);
      return item || null;
    });

    vi.spyOn(Complaint, 'findById').mockImplementation((id) =>
      makeQuery(complaintsStore.find((c) => c._id === id?.toString()) || null)
    );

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
            if (clause.requester && r.requester?.toString() === clause.requester?.toString()) return true;
            if (clause._id?.$in) {
              return clause._id.$in.map((x) => x.toString()).includes(r._id);
            }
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
        .sort((a, b) => a.order - b.order)
        .map((s) => ({
          ...s,
          approver: usersById.get(s.approver?.toString()) || s.approver,
          save: s.save,
        }));
      return makeQuery(list);
    });
    vi.spyOn(ApprovalStep, 'findById').mockImplementation((id) =>
      makeQuery(stepsStore.find((s) => s._id === id?.toString()) || null)
    );
    vi.spyOn(ApprovalStep, 'findByIdAndUpdate').mockResolvedValue(null);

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

  it('routes purchase amounts across all 3 institutional tiers and scopes Management visibility to assigned high-value cases', async () => {
    // 1. Within dept limit (<= 25,000)
    const lowRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({ type: 'purchase', title: 'Lab HDMI Cables', amount: 15000, department: 'ISE' });
    expect(lowRes.status).toBe(201);
    expect(lowRes.body.data.steps.map((s) => s.approverRole)).toEqual(['faculty', 'hod', 'office']);

    // 2. Above dept limit (25,001 - 100,000)
    const midRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({ type: 'purchase', title: 'GPU Workstation', amount: 75000, department: 'ISE' });
    expect(midRes.status).toBe(201);
    expect(midRes.body.data.steps.map((s) => s.approverRole)).toEqual([
      'faculty',
      'hod',
      'office',
      'principal',
    ]);

    // 3. High-value (> 100,000) -> includes Management
    const highRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({ type: 'purchase', title: 'Campus Server Rack', amount: 180000, department: 'ISE' });
    expect(highRes.status).toBe(201);
    expect(highRes.body.data.steps.map((s) => s.approverRole)).toEqual([
      'faculty',
      'hod',
      'office',
      'principal',
      'management',
    ]);

    // Management sees only the high-value case routed to them, NOT the low/mid purchases
    const mgmtList = await request(app)
      .get('/api/requests')
      .set('Authorization', `Bearer ${signToken(management)}`);
    expect(mgmtList.status).toBe(200);
    expect(mgmtList.body.data).toHaveLength(1);
    expect(mgmtList.body.data[0].title).toBe('Campus Server Rack');
  });

  it('hides sensitive grievances from Principal, HOD, and Admin unless explicitly assigned', async () => {
    const res = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'academic_grievance',
        title: 'Confidential Discrimination Report',
        isSensitive: true,
        department: 'ISE',
      });
    expect(res.status).toBe(201);
    const reqId = res.body.data.request._id;

    // Principal cannot view detail or list entry when unassigned
    const priDetail = await request(app)
      .get(`/api/requests/${reqId}`)
      .set('Authorization', `Bearer ${signToken(principal)}`);
    expect(priDetail.status).toBe(403);

    const priList = await request(app)
      .get('/api/requests')
      .set('Authorization', `Bearer ${signToken(principal)}`);
    expect(priList.status).toBe(200);
    expect(priList.body.data.some((r) => r._id === reqId)).toBe(false);

    // Admin & HOD get 403
    expect(
      (await request(app).get(`/api/requests/${reqId}`).set('Authorization', `Bearer ${signToken(admin)}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/requests/${reqId}`).set('Authorization', `Bearer ${signToken(hod)}`)).status
    ).toBe(403);

    // Assigned Grievance Committee member (Dean) & Requester get 200
    expect(
      (await request(app).get(`/api/requests/${reqId}`).set('Authorization', `Bearer ${signToken(dean)}`)).status
    ).toBe(200);
    expect(
      (await request(app).get(`/api/requests/${reqId}`).set('Authorization', `Bearer ${signToken(student)}`)).status
    ).toBe(200);
  });

  it('checks room clashes on event submission, auto-creates RoomBooking + Event + enables Guest Passes on final approval, and never broadcasts globally', async () => {
    const emitSpy = vi.spyOn(socketService, 'emitToUsers');
    const eventDate = '2026-12-22'; // Tuesday (dayOfWeek = 2)
    const dayOfWeek = new Date(eventDate).getDay();

    // Seed an active timetable clash 10:00 - 12:00 in AUDI-101
    timetablesStore.push({
      _id: makeId(),
      classroom: classroom._id,
      dayOfWeek,
      startTime: '10:00',
      endTime: '12:00',
      subject: 'Operating Systems',
      status: 'active',
    });

    // Clashing submission (11:00 - 13:00) must fail with 409
    const clashRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'student_event',
        title: 'Clashing Tech Talk',
        department: 'ISE',
        details: {
          classroomId: classroom._id,
          venue: 'AUDI-101',
          eventDate,
          startTime: '11:00',
          endTime: '13:00',
          capacity: 150,
          facultyCoordinatorId: faculty1._id,
        },
      });
    expect(clashRes.status).toBe(409);

    // Non-clashing slot (14:00 - 17:00) succeeds
    const okRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'student_event',
        title: 'Annual Tech Summit',
        department: 'ISE',
        details: {
          classroomId: classroom._id,
          venue: 'AUDI-101',
          eventDate,
          startTime: '14:00',
          endTime: '17:00',
          capacity: 200,
          facultyCoordinatorId: faculty1._id,
        },
      });
    expect(okRes.status).toBe(201);
    const reqDoc = okRes.body.data.request;
    const steps = okRes.body.data.steps;

    // Guest pass cannot be issued before final approval
    const prematureGuest = await request(app)
      .post('/api/visitors')
      .set('Authorization', `Bearer ${signToken(faculty1)}`)
      .send({
        name: 'External Speaker',
        phone: '9876543210',
        purpose: 'Keynote Speaker',
        personToMeet: faculty1._id,
        eventRequestId: reqDoc._id,
      });
    expect(prematureGuest.status).toBe(400);

    // Route through Faculty -> HOD -> Principal
    await request(app)
      .post(`/api/approvals/${steps[0]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(faculty1)}`)
      .send({ decision: 'approved' });
    await request(app)
      .post(`/api/approvals/${steps[1]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(hod)}`)
      .send({ decision: 'approved' });
    const finalRes = await request(app)
      .post(`/api/approvals/${steps[2]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(principal)}`)
      .send({ decision: 'approved' });

    expect(finalRes.status).toBe(200);
    expect(finalRes.body.data.isFinalApproval).toBe(true);
    expect(bookingsStore).toHaveLength(1);
    expect(bookingsStore[0].status).toBe('approved');
    expect(bookingsStore[0].classroom).toBe(classroom._id);
    expect(eventsStore).toHaveLength(1);
    expect(eventsStore[0].title).toBe('Annual Tech Summit');
    expect(finalRes.body.data.executionResult.guestPassesEnabled).toBe(true);
    expect(emitSpy).toHaveBeenCalled();

    // Guest pass succeeds once event request is approved
    const guestPass = await request(app)
      .post('/api/visitors')
      .set('Authorization', `Bearer ${signToken(faculty1)}`)
      .send({
        name: 'External Speaker',
        phone: '9876543210',
        purpose: 'Keynote Speaker',
        personToMeet: faculty1._id,
        eventRequestId: reqDoc._id,
      });
    expect(guestPass.status).toBe(201);
    expect(visitorsStore).toHaveLength(1);
  });

  it('routes lost_item_claim to Security verification and maintenance through requester closure confirmation', async () => {
    const item = { _id: makeId(), title: 'Blue Backpack', status: 'reported' };
    const claim = hydrateDoc({ _id: makeId(), item: item._id, claimant: student._id, status: 'pending' });
    itemsStore.push(item);
    claimsStore.push(claim);

    const claimReqRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'lost_item_claim',
        title: 'Claim Blue Backpack',
        details: { claimId: claim._id, itemId: item._id },
      });
    expect(claimReqRes.status).toBe(201);
    expect(claimReqRes.body.data.steps.map((s) => s.approverRole)).toEqual(['security']);

    const secDecide = await request(app)
      .post(`/api/approvals/${claimReqRes.body.data.steps[0]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(security)}`)
      .send({ decision: 'approved', reason: 'Verified serial number' });
    expect(secDecide.status).toBe(200);
    expect(claim.status).toBe('approved');
    expect(item.status).toBe('claimed');

    // Maintenance: Office -> Maintenance -> Requester confirm
    const complaint = hydrateDoc({
      _id: makeId(),
      ticketId: 'CMP-2026-0050',
      raisedBy: student._id,
      status: 'submitted',
      timeline: [],
    });
    complaintsStore.push(complaint);

    const maintReqRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'maintenance',
        title: 'Projector Bulb Replacement',
        details: { complaintId: complaint._id, location: 'LHC-101' },
      });
    expect(maintReqRes.status).toBe(201);
    const mSteps = maintReqRes.body.data.steps;
    expect(mSteps.map((s) => s.approverRole)).toEqual(['office', 'maintenance', 'requester']);

    await request(app)
      .post(`/api/approvals/${mSteps[0]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(office)}`)
      .send({ decision: 'approved' });
    expect(complaint.status).toBe('assigned');

    await request(app)
      .post(`/api/approvals/${mSteps[1]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(maintenance)}`)
      .send({ decision: 'approved', reason: 'Replaced bulb' });
    expect(complaint.status).toBe('resolved');

    // Only requester can confirm step 3
    const nonRequesterConfirm = await request(app)
      .post(`/api/approvals/${mSteps[2]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(maintenance)}`)
      .send({ decision: 'approved' });
    expect(nonRequesterConfirm.status).toBe(403);

    const requesterConfirm = await request(app)
      .post(`/api/approvals/${mSteps[2]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({ decision: 'approved', reason: 'Working cleanly' });
    expect(requesterConfirm.status).toBe(200);
    expect(complaint.status).toBe('closed');
  });
});
