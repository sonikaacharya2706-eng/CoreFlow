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
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';
import { redactPII, redactObjectPII } from '../agents/piiRedactor.js';
import { classifyRequest } from '../agents/classifier.js';
import { retrieveMatchingPolicyClause } from '../agents/policy.js';
import { routeRequestWithWorkflowAgent } from '../agents/workflow.js';
import { runMonitorJob } from '../agents/monitor.js';
import { orchestrateRequestSubmission } from '../agents/orchestrator.js';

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

describe('Privacy Rule: PII Redactor & Sensitive Grievance Bypass', () => {
  it('strips personal names, emails, phones, and institutional/gov IDs before external LLM calls', () => {
    const rawText =
      'Student Priya Sharma (USN 1DS22IS045, priya.sharma@institution.edu, +91 9876543210) reported an incident against Prof. Vikram Rao.';

    const { sanitizedText, redactionCount } = redactPII(rawText, {
      knownNames: ['Priya Sharma', 'Vikram Rao'],
    });

    expect(sanitizedText).not.toContain('Priya Sharma');
    expect(sanitizedText).not.toContain('priya.sharma@institution.edu');
    expect(sanitizedText).not.toContain('9876543210');
    expect(sanitizedText).not.toContain('1DS22IS045');
    expect(sanitizedText).not.toContain('Vikram Rao');
    expect(sanitizedText).toContain('[REDACTED_EMAIL]');
    expect(sanitizedText).toContain('[REDACTED_PHONE]');
    expect(sanitizedText).toContain('[REDACTED_ID]');
    expect(sanitizedText).toContain('[REDACTED_NAME]');
    expect(redactionCount).toBeGreaterThanOrEqual(4);

    const objRes = redactObjectPII({
      requesterName: 'Priya Sharma',
      email: 'priya@institution.edu',
      venue: 'Auditorium',
      notes: 'Call 9876543210 for keys',
    });
    expect(objRes.sanitizedData.requesterName).toBe('[REDACTED]');
    expect(objRes.sanitizedData.email).toBe('[REDACTED]');
    expect(objRes.sanitizedData.venue).toBe('Auditorium');
    expect(objRes.sanitizedData.notes).toContain('[REDACTED_PHONE]');
  });

  it('bypasses external AI completely for sensitive grievances while sending only redacted text for normal requests', async () => {
    const llmSpy = vi.fn().mockResolvedValue({
      type: 'student_event',
      risk: 'low',
      venue: 'Auditorium',
      missingFields: [],
    });

    // 1. Sensitive grievance MUST NOT call llmSpy
    const sensitiveResult = await classifyRequest(
      {
        rawText: 'Confidential harassment report by Ananya Iyer (9988776655)',
        isSensitive: true,
        knownNames: ['Ananya Iyer'],
      },
      { llmClient: llmSpy }
    );
    expect(llmSpy).not.toHaveBeenCalled();
    expect(sensitiveResult.bypassedExternalAI).toBe(true);
    expect(sensitiveResult.suggestedType).toBe('sensitive_grievance');

    // 2. Non-sensitive request sends ONLY PII-redacted text to external LLM
    const normalResult = await classifyRequest(
      {
        rawText: 'Organize workshop by Priya Sharma (priya@institution.edu) for 120 students in Auditorium',
        knownNames: ['Priya Sharma'],
      },
      { llmClient: llmSpy }
    );
    expect(llmSpy).toHaveBeenCalledTimes(1);
    const sentArg = llmSpy.mock.calls[0][0];
    expect(sentArg.sanitizedText).not.toContain('Priya Sharma');
    expect(sentArg.sanitizedText).not.toContain('priya@institution.edu');
    expect(normalResult.suggestedType).toBe('student_event');
    expect(normalResult.source).toBe('external_llm');
  });
});

describe('Agent Unit Behaviors & Section 10 Graceful Fallbacks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Classifier: classifies free text and falls back to manual user selection when AI fails', async () => {
    const localClassified = await classifyRequest({
      rawText: 'Need to organize an AI Hackathon in Main Auditorium for 200 students',
    });
    expect(localClassified.suggestedType).toBe('student_event');
    expect(localClassified.extractedDetails.venue).toBe('Main Auditorium');
    expect(localClassified.extractedDetails.capacity).toBe(200);
    expect(localClassified.missingFields).toContain('facultyCoordinatorId');

    const failingLlm = vi.fn().mockRejectedValue(new Error('OpenAI 503 Timeout'));
    const fallbackResult = await classifyRequest(
      { rawText: 'Need something processed', type: 'purchase' },
      { llmClient: failingLlm }
    );
    expect(fallbackResult.fallback).toBe(true);
    expect(fallbackResult.source).toBe('manual_fallback');
    expect(fallbackResult.suggestedType).toBe('purchase');
    expect(fallbackResult.fallbackMessage).toMatch(/User picks the type/i);
  });

  it('Policy: quotes matching clause and falls back to "No policy was found" on failure', async () => {
    const matched = await retrieveMatchingPolicyClause(
      {
        type: 'student_event',
        title: 'AI Hackathon',
        rawText: 'student hackathon event in auditorium',
      },
      { policiesOverride: DEFAULT_POLICIES }
    );
    expect(matched.found).toBe(true);
    expect(matched.clauseId).toBe('POL-EVT-01');
    expect(matched.citedClause).toContain('Faculty Coordinator');

    const noPolicy = await retrieveMatchingPolicyClause(
      { type: 'student_event', title: 'Test' },
      { forceError: true }
    );
    expect(noPolicy.found).toBe(false);
    expect(noPolicy.fallback).toBe(true);
    expect(noPolicy.citedClause).toBe('No matching policy clause was found.');
  });

  it('Workflow: sends request to Office queue when deterministic chain resolution fails', async () => {
    const officeUser = { _id: makeId(), name: 'Office Officer', role: 'office', isActive: true };
    const requester = { _id: makeId(), name: 'Student 1', role: 'student', department: 'ISE', isActive: true };
    const reqDoc = {
      _id: makeId(),
      type: 'student_event',
      title: 'Fallback Event',
      status: 'submitted',
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(User, 'findOne').mockReturnValue(makeQuery(officeUser));
    vi.spyOn(ApprovalStep, 'insertMany').mockImplementation(async (docs) => docs);

    const routed = await routeRequestWithWorkflowAgent(reqDoc, requester, {
      forceWorkflowError: true,
    });
    expect(routed.fallback).toBe(true);
    expect(routed.fallbackTarget).toBe('office_queue');
    expect(routed.steps).toHaveLength(1);
    expect(routed.steps[0].approverRole).toBe('office');
    expect(routed.steps[0].stepLabel).toMatch(/Office queue/i);
    expect(reqDoc.save).toHaveBeenCalledTimes(1);
  });

  it('Monitor: keeps overdue list visible even when reminder/escalation job fails', async () => {
    const overdueStep = {
      _id: makeId(),
      order: 1,
      stepLabel: 'HOD',
      decision: 'pending',
      deadline: new Date(Date.now() - 7200_000),
      request: {
        _id: makeId(),
        requestId: 'REQ-2026-0777',
        title: 'Delayed Purchase',
        status: 'in_review',
        currentStepOrder: 1,
      },
    };

    vi.spyOn(ApprovalStep, 'find').mockReturnValue(makeQuery([overdueStep]));

    const monitorRes = await runMonitorJob({ forceMonitorError: true });
    expect(monitorRes.fallback).toBe(true);
    expect(monitorRes.overdueList).toHaveLength(1);
    expect(monitorRes.overdueList[0].request.requestId).toBe('REQ-2026-0777');
  });

  it('Orchestrator: marks request for manual handling when pipeline fails unexpectedly', async () => {
    const reqDoc = {
      _id: makeId(),
      type: 'general',
      title: 'Broken Pipeline Req',
      isSensitive: false,
      save: vi.fn().mockResolvedValue(true),
    };

    const result = await orchestrateRequestSubmission({
      requestDoc: reqDoc,
      requester: { _id: makeId(), name: 'Tester' },
      rawText: 'Test',
      options: { forceOrchestratorError: true },
    });

    expect(result.requiresManualHandling).toBe(true);
    expect(reqDoc.agentSuggestion.pipelineStatus).toBe('manual_handling');
    expect(reqDoc.agentSuggestion.requiresManualHandling).toBe(true);
    expect(reqDoc.save).toHaveBeenCalledTimes(1);
  });
});

describe('Step 5 End-to-End Pipeline: Free-Text Classify -> Policy -> Workflow -> Human Decision -> Audit', () => {
  let student;
  let faculty1;
  let hod;
  let principal;
  let office;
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

    student = { _id: makeId(), name: 'Aarav Mehta', email: 'student@institution.edu', role: 'student', department: 'ISE', isActive: true };
    faculty1 = { _id: makeId(), name: 'Prof. Faculty One', email: 'faculty1@institution.edu', role: 'faculty', department: 'ISE', isActive: true };
    hod = { _id: makeId(), name: 'Dr. HOD ISE', email: 'hod@institution.edu', role: 'hod', department: 'ISE', isActive: true };
    principal = { _id: makeId(), name: 'Dr. Principal', email: 'principal@institution.edu', role: 'principal', department: 'Administration', isActive: true };
    office = { _id: makeId(), name: 'Office Admin', email: 'office@institution.edu', role: 'office', department: 'Administration', isActive: true };
    dean = { _id: makeId(), name: 'Dr. Dean', email: 'dean@institution.edu', role: 'dean', department: 'Administration', committees: ['grievance'], isActive: true };

    const allUsers = [student, faculty1, hod, principal, office, dean];
    usersById = new Map(allUsers.map((u) => [u._id, u]));
    requestsStore = [];
    stepsStore = [];
    auditStore = [];

    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById.get(id?.toString()) || null)
    );
    vi.spyOn(User, 'findOne').mockImplementation(() => makeQuery(office));
    vi.spyOn(User, 'find').mockImplementation((filter = {}) => {
      let matches = allUsers.filter((u) => u.isActive);
      if (filter.role === 'faculty') matches = matches.filter((u) => u.role === 'faculty');
      else if (filter.role?.$ne === 'admin') matches = matches.filter((u) => u.role !== 'admin');
      return makeQuery(matches);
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
      const filtered = stepsStore
        .filter((s) => {
          if (filter.request && s.request?.toString() !== filter.request?.toString()) return false;
          return true;
        })
        .sort((a, b) => a.order - b.order)
        .map((s) => ({
          ...s,
          approver: usersById.get(s.approver?.toString()) || s.approver,
          save: s.save,
        }));
      return makeQuery(filtered);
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

  it('analyzes free-text request, quotes matching policy clause, redacts PII, and falls back gracefully if AI fails', async () => {
    const analyzeRes = await request(app)
      .post('/api/requests/analyze')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        rawText:
          'Student Aarav Mehta (aarav@institution.edu) wants to organize a Hackathon in Main Auditorium for 180 students.',
      });

    expect(analyzeRes.status).toBe(200);
    expect(analyzeRes.body.data.classification.suggestedType).toBe('student_event');
    expect(analyzeRes.body.data.classification.redactedText).not.toContain('Aarav Mehta');
    expect(analyzeRes.body.data.classification.redactedText).not.toContain('aarav@institution.edu');
    expect(analyzeRes.body.data.policy.found).toBe(true);
    expect(analyzeRes.body.data.policy.clauseId).toBe('POL-EVT-01');
    expect(analyzeRes.body.data.rulePreview.chain.map((c) => c.role)).toEqual([
      'faculty',
      'hod',
      'principal',
    ]);

    const degradedRes = await request(app)
      .post('/api/requests/analyze')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        rawText: 'Need campus help',
        simulateAiFailure: true,
      });

    expect(degradedRes.status).toBe(200);
    expect(degradedRes.body.data.requiresManualHandling).toBe(true);
    expect(degradedRes.body.data.classification.fallback).toBe(true);
  });

  it('submits a pure free-text request, quotes policy clause, routes to approvers, and logs agent + override AuditLogs', async () => {
    const submitRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${signToken(student)}`)
      .send({
        rawText: 'We want to organize a 2-day Cloud DevOps Workshop in Main Campus Auditorium for 140 students.',
        details: { facultyCoordinatorId: faculty1._id },
      });

    expect(submitRes.status).toBe(201);
    const createdReq = submitRes.body.data.request;
    const steps = submitRes.body.data.steps;

    expect(createdReq.type).toBe('student_event');
    expect(createdReq.citedClause).toContain('POL-EVT-01');
    expect(createdReq.agentSuggestion.classification.suggestedType).toBe('student_event');
    expect(steps.map((s) => s.approverRole)).toEqual(['faculty', 'hod', 'principal']);

    // AuditLog recorded agentSuggestion + citedClause on submit
    expect(auditStore[0].action).toBe('REQUEST_SUBMITTED');
    expect(auditStore[0].citedClause).toContain('POL-EVT-01');
    expect(auditStore[0].agentSuggestion.classification.suggestedType).toBe('student_event');

    // Human rejects with explicit overrideReason -> AuditLog records humanDecision, citedClause, agentSuggestion, overrideReason
    const decideRes = await request(app)
      .post(`/api/approvals/${steps[0]._id}/decide`)
      .set('Authorization', `Bearer ${signToken(faculty1)}`)
      .send({
        decision: 'rejected',
        reason: 'Auditorium unavailable on proposed weekend',
        overrideReason: 'Schedule conflict with semester lab exams',
      });

    expect(decideRes.status).toBe(200);
    expect(auditStore[1].action).toBe('APPROVAL_STEP_REJECTED');
    expect(auditStore[1].humanDecision).toBe('rejected');
    expect(auditStore[1].citedClause).toContain('POL-EVT-01');
    expect(auditStore[1].overrideReason).toBe('Schedule conflict with semester lab exams');
  });
});
