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
import * as socketService from '../services/socket.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';
import {
  runAcademicAgent,
  runCanteenAgent,
  runOfficeAgent,
  runSecurityAgent,
  runPlacementAgent,
  runLibraryAgent,
  runHostelAgent,
  runMaintenanceAgent,
  identifyTargetDepartment,
  dispatchDepartmentAgent,
} from '../agents/departments/index.js';
import {
  analyzeRequestPreview,
  orchestrateRequestSubmission,
} from '../agents/orchestrator.js';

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

describe('Specialized Department Agents (All 8 Campus Sectors)', () => {
  it('runs each of the 8 department adapters with domain enrichment, missing-field detection, and zero auto-approval', async () => {
    const cases = [
      {
        fn: runAcademicAgent,
        expectedSector: 'education',
        input: { type: 'attendance_correction', redactedText: 'missed attendance due to hackathon' },
        expectedMissing: 'sessionDate',
      },
      {
        fn: runCanteenAgent,
        expectedSector: 'canteen',
        input: { type: 'canteen_complaint', redactedText: 'food safety hygiene issue in main canteen' },
        expectedPriority: 'high',
      },
      {
        fn: runOfficeAgent,
        expectedSector: 'office',
        input: { type: 'certificate_request', redactedText: 'need bonafide study certificate' },
        expectedDetailKey: 'certificateType',
      },
      {
        fn: runSecurityAgent,
        expectedSector: 'security',
        input: { type: 'visitor_entry', redactedText: 'SOS emergency gate security alert' },
        expectedPriority: 'critical',
      },
      {
        fn: runPlacementAgent,
        expectedSector: 'placement',
        input: { type: 'placement_activity', redactedText: 'summer internship drive scheduling' },
        expectedDetailKey: 'activityMode',
      },
      {
        fn: runLibraryAgent,
        expectedSector: 'library',
        input: { type: 'library_book', redactedText: 'overdue book fine waiver and renewal check' },
        expectedDetailKey: 'checkOverdueOrFine',
      },
      {
        fn: runHostelAgent,
        expectedSector: 'hostel',
        input: { type: 'hostel_leave', redactedText: 'weekend home outpass leave' },
        expectedMissing: 'fromDate',
      },
      {
        fn: runMaintenanceAgent,
        expectedSector: 'maintenance',
        input: { type: 'maintenance', redactedText: 'short circuit spark in electrical panel' },
        expectedPriority: 'critical',
      },
    ];

    for (const c of cases) {
      const res = await c.fn(c.input);
      expect(res.sector).toBe(c.expectedSector);
      expect(res.handled).toBe(true);
      expect(res.fallback).toBe(false);
      expect(res.canApprove).toBe(false);
      expect(res.autoApproved).toBe(false);
      if (c.expectedMissing) expect(res.missingFields).toContain(c.expectedMissing);
      if (c.expectedPriority) expect(res.suggestedPriority).toBe(c.expectedPriority);
      if (c.expectedDetailKey) expect(res.enrichedDetails[c.expectedDetailKey]).toBeTruthy();
    }
  });

  it('degrades gracefully when a department agent throws, and bypasses external AI on sensitive grievances', async () => {
    const failed = await dispatchDepartmentAgent(
      { type: 'hostel_leave', redactedText: 'leave' },
      { forceDepartmentError: true }
    );
    expect(failed.handled).toBe(false);
    expect(failed.fallback).toBe(true);
    expect(failed.requiresManualHandling).toBe(true);
    expect(failed.canApprove).toBe(false);

    const sensitive = await dispatchDepartmentAgent({
      type: 'sensitive_grievance',
      isSensitive: true,
      redactedText: '[REDACTED_NAME] confidential harassment',
    });
    expect(sensitive.bypassedExternalAI).toBe(true);
    expect(sensitive.canApprove).toBe(false);

    expect(identifyTargetDepartment({ type: 'library_book' })).toBe('library');
    expect(identifyTargetDepartment({ type: 'placement_activity' })).toBe('placement');
    expect(identifyTargetDepartment({ type: 'canteen_complaint' })).toBe('canteen');
  });
});

describe('Central Coordinator Orchestration & Safe Fallback Integration', () => {
  let student;
  let libAsst;
  let chiefLibrarian;
  let registrar;
  let dean;
  let usersById;
  let requestsStore;
  let stepsStore;
  let auditStore;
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

    student = { _id: makeId(), name: 'Priya Menon', email: 'priya@institution.edu', role: 'student', department: 'ISE', isActive: true };
    libAsst = { _id: makeId(), name: 'Kiran Joshi', email: 'lib.asst@institution.edu', role: 'tech_staff', designation: 'Library Assistant', department: 'library', sector: 'library', isActive: true };
    chiefLibrarian = { _id: makeId(), name: 'Dr. Padma', email: 'librarian@institution.edu', role: 'hod', designation: 'Chief Librarian', department: 'library', sector: 'library', isActive: true };
    registrar = { _id: makeId(), name: 'Registrar', email: 'registrar@institution.edu', role: 'office', designation: 'Registrar', department: 'office', sector: 'office', isActive: true };
    dean = { _id: makeId(), name: 'Dr. Dean', email: 'dean@institution.edu', role: 'dean', committees: ['grievance'], department: 'Academics', isActive: true };

    const allUsers = [student, libAsst, chiefLibrarian, registrar, dean];
    usersById = new Map(allUsers.map((u) => [u._id, u]));
    requestsStore = [];
    stepsStore = [];
    auditStore = [];

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById.get(id?.toString()) || null)
    );
    vi.spyOn(User, 'findOne').mockReturnValue(makeQuery(registrar));
    vi.spyOn(User, 'find').mockImplementation((filter = {}) => {
      if (filter.role?.$ne === 'admin') return makeQuery(allUsers);
      return makeQuery(allUsers);
    });

    vi.spyOn(WorkflowRule, 'find').mockReturnValue(makeQuery(DEFAULT_WORKFLOW_RULES));
    vi.spyOn(Policy, 'find').mockReturnValue(makeQuery(DEFAULT_POLICIES));
    vi.spyOn(Delegation, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Committee, 'find').mockReturnValue(
      makeQuery([{ _id: makeId(), slug: 'grievance', name: 'Grievance Committee', members: [dean._id], isActive: true }])
    );

    vi.spyOn(Request, 'findOne').mockImplementation(() => makeQuery(requestsStore[requestsStore.length - 1] || null));
    vi.spyOn(Request, 'create').mockImplementation(async (payload) => {
      const doc = hydrateDoc({ ...payload, _id: makeId(), createdAt: new Date() });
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
      const inserted = payloads.map((p) => hydrateDoc({ ...p, _id: makeId(), createdAt: new Date() }));
      stepsStore.push(...inserted);
      return inserted;
    });
    vi.spyOn(ApprovalStep, 'find').mockImplementation((filter = {}) => {
      const list = stepsStore
        .filter((s) => !filter.request || s.request?.toString() === filter.request?.toString())
        .map((s) => ({
          ...s,
          approver: usersById.get(s.approver?.toString()) || s.approver,
          save: s.save,
        }));
      return makeQuery(list);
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

  it('delegates through Central Coordinator -> PII redaction -> libraryAgent -> Policy -> Workflow -> Monitor -> scoped notify & AuditLog', async () => {
    const emitSpy = vi.spyOn(socketService, 'emitToUsers');

    const submitRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        rawText:
          'Student Priya Menon (priya@institution.edu) needs to borrow a library book for overdue renewal check.',
      });

    expect(submitRes.status).toBe(201);
    const reqDoc = submitRes.body.data.request;
    const steps = submitRes.body.data.steps;

    expect(reqDoc.type).toBe('library_book');
    expect(reqDoc.sector).toBe('library');
    expect(reqDoc.citedClause).toContain('POL-LIB-01');
    expect(reqDoc.agentSuggestion.targetSector).toBe('library');
    expect(reqDoc.agentSuggestion.departmentAgent.agentName).toBe('libraryAgent');
    expect(reqDoc.agentSuggestion.departmentAgent.handled).toBe(true);
    expect(reqDoc.agentSuggestion.departmentAgent.canApprove).toBe(false);
    expect(reqDoc.agentSuggestion.redactedInput).not.toContain('Priya Menon');
    expect(reqDoc.agentSuggestion.redactedInput).not.toContain('priya@institution.edu');
    expect(reqDoc.agentSuggestion.monitor.watchStatus).toBe('scheduled');

    // Deterministic workflow still picks Library Assistant -> Chief Librarian
    expect(steps.map((s) => s.approver._id || s.approver)).toEqual([libAsst._id, chiefLibrarian._id]);
    expect(emitSpy).toHaveBeenCalledWith(
      expect.arrayContaining([student._id, libAsst._id]),
      'request:submitted',
      expect.objectContaining({ targetSector: 'library' })
    );
    expect(auditStore[0].action).toBe('REQUEST_SUBMITTED');
    expect(auditStore[0].meta.targetSector).toBe('library');
    expect(auditStore[0].meta.departmentAgent).toBe('libraryAgent');
  });

  it('keeps deterministic rule routing working when a department agent fails (no auto-approval)', async () => {
    const preview = await analyzeRequestPreview(
      {
        rawText: 'Need bonafide study certificate urgently',
        knownNames: ['Priya Menon'],
      },
      { forceDepartmentError: true }
    );
    expect(preview.targetSector).toBe('office');
    expect(preview.departmentAgent.fallback).toBe(true);
    expect(preview.departmentAgent.canApprove).toBe(false);
    expect(preview.requiresManualHandling).toBe(true);
    expect(preview.rulePreview.chain.map((c) => c.role)).toEqual(['office', 'office']);

    const reqDoc = hydrateDoc({
      _id: makeId(),
      requestId: 'REQ-2026-0888',
      type: 'library_book',
      title: 'Need reference textbook',
      details: {},
      requester: student._id,
      department: 'library',
      sector: 'library',
      status: 'submitted',
    });

    const coordRes = await orchestrateRequestSubmission({
      requestDoc: reqDoc,
      requester: student,
      rawText: 'Need reference textbook',
      options: { forceDepartmentError: true },
    });

    expect(coordRes.departmentAgent.fallback).toBe(true);
    expect(coordRes.requiresManualHandling).toBe(true);
    expect(coordRes.steps.map((s) => s.approverRole)).toEqual(['tech_staff', 'hod']);
    expect(reqDoc.status).toBe('in_review');
  });
});
