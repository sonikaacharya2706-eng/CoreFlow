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
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import {
  matchWorkflowRule,
  resolveApproverForStep,
  buildChainPayloads,
  validateAndComputeDecision,
  escalateOverdueApprovalSteps,
  WorkflowError,
} from '../workflows/approvalEngine.js';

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

describe('Deterministic Workflow Rules & Chain Matching', () => {
  it('routes student_event to Faculty coordinator -> HOD -> Principal', () => {
    const rule = matchWorkflowRule('student_event', {}, DEFAULT_WORKFLOW_RULES);
    expect(rule.chain.map((s) => s.role)).toEqual(['faculty', 'hod', 'principal']);
    expect(rule.chain.map((s) => s.label)).toEqual(['Faculty coordinator', 'HOD', 'Principal']);
  });

  it('routes purchase tiers accurately by amount thresholds', () => {
    const withinDept = matchWorkflowRule('purchase', { amount: 25000 }, DEFAULT_WORKFLOW_RULES);
    expect(withinDept.chain.map((s) => s.role)).toEqual(['faculty', 'hod', 'office']);

    const aboveDept = matchWorkflowRule('purchase', { amount: 50000 }, DEFAULT_WORKFLOW_RULES);
    expect(aboveDept.chain.map((s) => s.role)).toEqual(['faculty', 'hod', 'office', 'principal']);

    const highValue = matchWorkflowRule('purchase', { amount: 150000 }, DEFAULT_WORKFLOW_RULES);
    expect(highValue.chain.map((s) => s.role)).toEqual([
      'faculty',
      'hod',
      'office',
      'principal',
      'management',
    ]);
  });

  it('routes academic vs sensitive grievances, maintenance, and lost item claims', () => {
    const academic = matchWorkflowRule(
      'academic_grievance',
      { isSensitive: false },
      DEFAULT_WORKFLOW_RULES
    );
    expect(academic.chain.map((s) => s.role)).toEqual(['hod', 'dean', 'principal']);

    const sensitive = matchWorkflowRule(
      'academic_grievance',
      { isSensitive: true },
      DEFAULT_WORKFLOW_RULES
    );
    expect(sensitive.type).toBe('sensitive_grievance');
    expect(sensitive.chain.map((s) => s.role)).toEqual(['committee']);

    const maint = matchWorkflowRule('maintenance', {}, DEFAULT_WORKFLOW_RULES);
    expect(maint.chain.map((s) => s.role)).toEqual(['office', 'maintenance', 'requester']);

    const claim = matchWorkflowRule('lost_item_claim', {}, DEFAULT_WORKFLOW_RULES);
    expect(claim.chain.map((s) => s.role)).toEqual(['security']);
  });
});

describe('Approval Engine Core Invariants', () => {
  const student = { _id: makeId(), name: 'Student One', role: 'student', department: 'ISE', isActive: true };
  const faculty1 = { _id: makeId(), name: 'Dr. Faculty', role: 'faculty', department: 'ISE', isActive: true };
  const faculty2 = { _id: makeId(), name: 'Prof. Delegate', role: 'faculty', department: 'ISE', isActive: true };
  const hod = { _id: makeId(), name: 'Dr. HOD', role: 'hod', department: 'ISE', isActive: true };
  const principal = { _id: makeId(), name: 'Dr. Principal', role: 'principal', department: 'Administration', isActive: true };
  const admin = { _id: makeId(), name: 'Sys Admin', role: 'admin', department: 'IT', isActive: true };

  const allUsers = [student, faculty1, faculty2, hod, principal, admin];

  it('prevents a requester from being assigned or approving their own request', () => {
    // Faculty raises request -> resolveApproverForStep must pick another faculty, never requester
    const resolved = resolveApproverForStep({
      stepDef: { order: 1, role: 'faculty', label: 'Faculty' },
      requester: faculty1,
      users: allUsers,
      activeDelegations: [],
      committees: [],
    });
    expect(resolved.approver._id).toBe(faculty2._id);

    // Self-approval decision check throws 403
    expect(() =>
      validateAndComputeDecision({
        requestDoc: { _id: makeId(), requester: student._id, status: 'in_review', currentStepOrder: 1 },
        stepDoc: { _id: makeId(), order: 1, approver: faculty1._id, approverRole: 'faculty', decision: 'pending' },
        allSteps: [],
        actor: student,
        decision: 'approved',
      })
    ).toThrowError(WorkflowError);
  });

  it('blocks System Admin from acting on approval steps', () => {
    expect(() =>
      validateAndComputeDecision({
        requestDoc: { _id: makeId(), requester: student._id, status: 'in_review', currentStepOrder: 1 },
        stepDoc: { _id: makeId(), order: 1, approver: admin._id, approverRole: 'faculty', decision: 'pending' },
        allSteps: [],
        actor: admin,
        decision: 'approved',
      })
    ).toThrow('System Admin has no approval power');
  });

  it('requires a non-empty reason when rejecting a step', () => {
    expect(() =>
      validateAndComputeDecision({
        requestDoc: { _id: makeId(), requester: student._id, status: 'in_review', currentStepOrder: 1 },
        stepDoc: { _id: makeId(), order: 1, approver: faculty1._id, approverRole: 'faculty', decision: 'pending' },
        allSteps: [],
        actor: faculty1,
        decision: 'rejected',
        reason: '   ',
      })
    ).toThrow('A reason is required when rejecting a request');
  });

  it('redirects approval step via active Delegation when primary approver is absent', () => {
    const rule = matchWorkflowRule('student_event', {}, DEFAULT_WORKFLOW_RULES);
    const activeDelegations = [
      {
        _id: makeId(),
        delegator: faculty1._id,
        delegate: faculty2._id,
        isActive: true,
        startAt: new Date(Date.now() - 60_000),
        endAt: new Date(Date.now() + 86_400_000),
      },
    ];

    const payloads = buildChainPayloads({
      requestDoc: { _id: makeId(), details: { facultyCoordinatorId: faculty1._id } },
      requester: student,
      rule,
      users: allUsers,
      activeDelegations,
      committees: [],
    });

    expect(payloads[0].approver).toBe(faculty2._id);
    expect(payloads[0].originalApprover).toBe(faculty1._id);
    expect(payloads[1].approver).toBe(hod._id);
    expect(payloads[2].approver).toBe(principal._id);
  });

  it('escalates overdue pending approval steps to Principal when past deadline', async () => {
    const reqDoc = {
      _id: makeId(),
      requestId: 'REQ-2026-0099',
      title: 'Overdue Event',
      requester: student._id,
      status: 'in_review',
      currentStepOrder: 1,
      escalated: false,
      save: vi.fn().mockResolvedValue(true),
    };

    const stepDoc = {
      _id: makeId(),
      request: reqDoc,
      approver: { _id: faculty1._id, name: faculty1.name, role: 'faculty', reportsTo: null },
      originalApprover: null,
      order: 1,
      stepLabel: 'Faculty coordinator',
      decision: 'pending',
      escalated: false,
      deadline: new Date(Date.now() - 3600_000),
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(ApprovalStep, 'find').mockReturnValue(makeQuery([stepDoc]));
    vi.spyOn(User, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(User, 'findOne').mockReturnValue(makeQuery(principal));
    vi.spyOn(Notification, 'insertMany').mockResolvedValue([]);
    vi.spyOn(Notification, 'create').mockResolvedValue({});
    vi.spyOn(AuditLog, 'create').mockResolvedValue({});

    const escalated = await escalateOverdueApprovalSteps(new Date());
    expect(escalated).toHaveLength(1);
    expect(stepDoc.escalated).toBe(true);
    expect(stepDoc.originalApprover).toBe(faculty1._id);
    expect(stepDoc.approver).toBe(principal._id);
    expect(reqDoc.status).toBe('escalated');
    expect(reqDoc.escalated).toBe(true);
    expect(stepDoc.save).toHaveBeenCalledTimes(1);
    expect(reqDoc.save).toHaveBeenCalledTimes(1);

    vi.restoreAllMocks();
  });
});

describe('End-to-End Student Event Request Flow (HTTP Integration)', () => {
  let student;
  let faculty1;
  let hod;
  let principal;
  let admin;
  let dean;
  let usersById;
  let requestsStore;
  let stepsStore;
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

    student = {
      _id: makeId(),
      name: 'Student A',
      email: 'student.a@institution.edu',
      role: 'student',
      designation: 'Student',
      department: 'ISE',
      isActive: true,
    };
    faculty1 = {
      _id: makeId(),
      name: 'Prof. Coordinator',
      email: 'faculty1@institution.edu',
      role: 'faculty',
      designation: 'Assistant Professor',
      department: 'ISE',
      isActive: true,
    };
    hod = {
      _id: makeId(),
      name: 'Dr. HOD ISE',
      email: 'hod.ise@institution.edu',
      role: 'hod',
      designation: 'HOD',
      department: 'ISE',
      isActive: true,
    };
    principal = {
      _id: makeId(),
      name: 'Dr. Principal',
      email: 'principal@institution.edu',
      role: 'principal',
      designation: 'Principal',
      department: 'Administration',
      isActive: true,
    };
    dean = {
      _id: makeId(),
      name: 'Dr. Dean',
      email: 'dean@institution.edu',
      role: 'dean',
      designation: 'Dean',
      department: 'Administration',
      committees: ['grievance'],
      isActive: true,
    };
    admin = {
      _id: makeId(),
      name: 'Sys Admin',
      email: 'admin@institution.edu',
      role: 'admin',
      designation: 'System Admin',
      department: 'IT',
      isActive: true,
    };

    const allUsers = [student, faculty1, hod, principal, dean, admin];
    usersById = new Map(allUsers.map((u) => [u._id, u]));
    requestsStore = [];
    stepsStore = [];
    auditStore = [];

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById.get(id?.toString()) || null)
    );
    vi.spyOn(User, 'find').mockImplementation((filter = {}) => {
      let matches = allUsers.filter((u) => u.isActive);
      if (filter.role === 'faculty') matches = matches.filter((u) => u.role === 'faculty');
      else if (filter.role?.$ne === 'admin') matches = matches.filter((u) => u.role !== 'admin');
      return makeQuery(matches);
    });

    vi.spyOn(WorkflowRule, 'find').mockReturnValue(makeQuery(DEFAULT_WORKFLOW_RULES));
    vi.spyOn(Policy, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Delegation, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Committee, 'find').mockReturnValue(
      makeQuery([{ _id: makeId(), slug: 'grievance', name: 'Grievance Committee', members: [dean._id], isActive: true }])
    );

    vi.spyOn(Request, 'findOne').mockImplementation(() => makeQuery(requestsStore[requestsStore.length - 1] || null));
    vi.spyOn(Request, 'create').mockImplementation(async (payload) => {
      const doc = hydrateDoc({
        ...payload,
        _id: makeId(),
        createdAt: new Date(),
      });
      requestsStore.push(doc);
      return doc;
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
      const inserted = payloads.map((p) =>
        hydrateDoc({
          ...p,
          _id: makeId(),
          createdAt: new Date(),
        })
      );
      stepsStore.push(...inserted);
      return inserted;
    });

    const populateStep = (s) => {
      const reqRaw = requestsStore.find((r) => r._id === s.request?.toString()) || null;
      return {
        ...s,
        request: reqRaw
          ? {
              ...reqRaw,
              requester: usersById.get(reqRaw.requester?.toString()) || reqRaw.requester,
            }
          : s.request,
        approver: usersById.get(s.approver?.toString()) || s.approver,
        originalApprover: s.originalApprover
          ? usersById.get(s.originalApprover?.toString()) || s.originalApprover
          : null,
        decidedBy: s.decidedBy ? usersById.get(s.decidedBy?.toString()) || s.decidedBy : null,
        save: s.save,
      };
    };

    vi.spyOn(ApprovalStep, 'find').mockImplementation((filter = {}) => {
      const filtered = stepsStore
        .filter((s) => {
          if (filter.request && s.request?.toString() !== filter.request?.toString()) return false;
          if (filter.decision === 'pending' && s.decision !== 'pending') return false;
          if (filter.$or) {
            const orMatch = filter.$or.some((clause) => {
              if (clause.approver?.$in) {
                return clause.approver.$in.map((x) => x.toString()).includes(s.approver?.toString());
              }
              if (clause.escalated !== undefined) return Boolean(s.escalated) === clause.escalated;
              return false;
            });
            if (!orMatch) return false;
          }
          return true;
        })
        .sort((a, b) => a.order - b.order)
        .map(populateStep);

      return makeQuery(filtered);
    });

    vi.spyOn(ApprovalStep, 'findById').mockImplementation((id) => {
      const found = stepsStore.find((s) => s._id === id?.toString()) || null;
      return makeQuery(found);
    });

    vi.spyOn(ApprovalStep, 'findByIdAndUpdate').mockImplementation(async (id, patch) => {
      const found = stepsStore.find((s) => s._id === id?.toString());
      if (found) Object.assign(found, patch);
      return found || null;
    });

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

  it('completes Student Event request end-to-end: Student -> Faculty -> HOD -> Principal with AuditLogs', async () => {
    // 1. Student submits Student Event request
    const createRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'student_event',
        title: 'National AI Hackathon 2026',
        department: 'ISE',
        details: {
          venue: 'Main Auditorium',
          eventDate: '2026-12-20',
          startTime: '09:00',
          endTime: '17:00',
          capacity: 250,
          facultyCoordinatorId: faculty1._id,
        },
      });

    expect(createRes.status).toBe(201);
    const createdReq = createRes.body.data.request;
    const createdSteps = createRes.body.data.steps;
    expect(createdReq.status).toBe('in_review');
    expect(createdReq.currentStepOrder).toBe(1);
    expect(createdSteps).toHaveLength(3);
    expect(createdSteps.map((s) => s.approverRole)).toEqual(['faculty', 'hod', 'principal']);
    expect(auditStore.map((a) => a.action)).toContain('REQUEST_SUBMITTED');

    // Out-of-order check: HOD cannot approve Step 2 before Faculty approves Step 1
    const step2Id = createdSteps[1]._id;
    const outOfOrderRes = await request(app)
      .post(`/api/approvals/${step2Id}/decide`)
      .set('Authorization', `Bearer ${signToken(hod)}`)
      .send({ decision: 'approved' });
    expect(outOfOrderRes.status).toBe(400);

    // 2. Faculty coordinator checks pending queue & tests empty rejection guard, then approves Step 1
    const facPending = await request(app)
      .get('/api/approvals/pending')
      .set('Authorization', `Bearer ${signToken(faculty1)}`);
    expect(facPending.status).toBe(200);
    expect(facPending.body.data).toHaveLength(1);
    const step1Id = facPending.body.data[0]._id;

    const emptyRejectRes = await request(app)
      .post(`/api/approvals/${step1Id}/decide`)
      .set('Authorization', `Bearer ${signToken(faculty1)}`)
      .send({ decision: 'rejected', reason: '' });
    expect(emptyRejectRes.status).toBe(400);

    const facApproveRes = await request(app)
      .post(`/api/approvals/${step1Id}/decide`)
      .set('Authorization', `Bearer ${signToken(faculty1)}`)
      .send({ decision: 'approved', reason: 'Curriculum aligned and coordinator confirmed' });
    expect(facApproveRes.status).toBe(200);
    expect(facApproveRes.body.data.isFinalApproval).toBe(false);
    expect(facApproveRes.body.data.request.currentStepOrder).toBe(2);

    // 3. HOD sees Step 2 in pending & approves
    const hodPending = await request(app)
      .get('/api/approvals/pending')
      .set('Authorization', `Bearer ${signToken(hod)}`);
    expect(hodPending.status).toBe(200);
    expect(hodPending.body.data).toHaveLength(1);
    expect(hodPending.body.data[0].stepLabel).toBe('HOD');

    const hodApproveRes = await request(app)
      .post(`/api/approvals/${hodPending.body.data[0]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(hod)}`)
      .send({ decision: 'approved' });
    expect(hodApproveRes.status).toBe(200);
    expect(hodApproveRes.body.data.request.currentStepOrder).toBe(3);

    // 4. Principal sees Step 3 in pending & approves -> Request becomes approved
    const priPending = await request(app)
      .get('/api/approvals/pending')
      .set('Authorization', `Bearer ${signToken(principal)}`);
    expect(priPending.status).toBe(200);
    expect(priPending.body.data).toHaveLength(1);
    expect(priPending.body.data[0].stepLabel).toBe('Principal');

    const priApproveRes = await request(app)
      .post(`/api/approvals/${priPending.body.data[0]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(principal)}`)
      .send({ decision: 'approved', reason: 'Final institutional sanction granted' });
    expect(priApproveRes.status).toBe(200);
    expect(priApproveRes.body.data.isFinalApproval).toBe(true);
    expect(priApproveRes.body.data.request.status).toBe('approved');

    // Audit trail recorded submit + 3 human approvals
    expect(auditStore.filter((a) => a.entity === 'Request')).toHaveLength(4);
    expect(auditStore.filter((a) => a.action === 'APPROVAL_STEP_APPROVED')).toHaveLength(3);
  });

  it('blocks System Admin from viewing or submitting requests and enforces sensitive grievance privacy', async () => {
    const adminSubmit = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(admin)}`)
      .send({ type: 'student_event', title: 'Blocked Admin Request' });
    expect(adminSubmit.status).toBe(403);

    const sensitiveRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        type: 'academic_grievance',
        title: 'Confidential Harassment Concern',
        isSensitive: true,
        department: 'ISE',
      });
    expect(sensitiveRes.status).toBe(201);
    const reqId = sensitiveRes.body.data.request._id;

    // Unassigned HOD cannot view sensitive grievance
    const hodRead = await request(app)
      .get(`/api/requests/${reqId}`)
      .set('Authorization', `Bearer ${signToken(hod)}`);
    expect(hodRead.status).toBe(403);

    // Assigned Grievance Committee member (Dean) CAN view sensitive grievance
    const deanRead = await request(app)
      .get(`/api/requests/${reqId}`)
      .set('Authorization', `Bearer ${signToken(dean)}`);
    expect(deanRead.status).toBe(200);
  });
});
