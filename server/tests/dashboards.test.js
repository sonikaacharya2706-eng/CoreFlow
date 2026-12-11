import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../server.js';
import User from '../models/User.js';
import Classroom from '../models/Classroom.js';
import Timetable from '../models/Timetable.js';
import RoomBooking from '../models/RoomBooking.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Visitor from '../models/Visitor.js';
import Complaint from '../models/Complaint.js';
import Event from '../models/Event.js';
import EventRegistration from '../models/EventRegistration.js';
import AuditLog from '../models/AuditLog.js';
import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import WorkflowRule from '../models/WorkflowRule.js';
import Policy from '../models/Policy.js';
import Notification from '../models/Notification.js';
import { generateToken } from '../utils/jwt.js';
import {
  DEMO_POST_PRESETS,
  resolveDashboardProfile,
} from '../../client/src/app/permissions.js';
import { sortActionItemsUrgentFirst } from '../services/dashboardScopeService.js';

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

describe('Role-Scoped Dashboard Profiles & Urgent Ordering', () => {
  it('resolves all 28 full and light dashboard keys accurately', () => {
    expect(DEMO_POST_PRESETS).toHaveLength(28);
    for (const preset of DEMO_POST_PRESETS) {
      const resolved = resolveDashboardProfile(preset);
      expect(resolved.dashboardKey).toBe(preset.key);
    }

    expect(resolveDashboardProfile({ role: 'office', designation: 'Assistant Office Superintendent' }).dashboardKey).toBe(
      'office_superintendent'
    );
    expect(resolveDashboardProfile({ role: 'office', designation: 'Senior FDA' }).dashboardKey).toBe('office_clerk');
    expect(resolveDashboardProfile({ role: 'office', designation: 'Registrar' }).dashboardKey).toBe('office_clerk');
    expect(resolveDashboardProfile({ role: 'tech_staff', designation: 'Library Assistant', department: 'library' })).toEqual({
      dashboardKey: 'library_staff',
      variant: 'light',
    });
    expect(resolveDashboardProfile({ role: 'management', designation: 'Trust Member' })).toEqual({
      dashboardKey: 'management',
      variant: 'light',
    });
  });

  it('orders Needs My Action items oldest and most urgent first', () => {
    const tEarly = new Date('2026-12-12T09:00:00Z');
    const tLate = new Date('2026-12-15T09:00:00Z');
    const sorted = sortActionItemsUrgentFirst([
      { id: 'late', escalated: false, deadline: tLate, createdAt: tEarly },
      { id: 'esc', escalated: true, deadline: tLate, createdAt: tLate },
      { id: 'early', escalated: false, deadline: tEarly, createdAt: tLate },
    ]);
    expect(sorted.map((i) => i.id)).toEqual(['esc', 'early', 'late']);
  });
});

describe('Server Dashboard Summary Privacy & Scope Filtering (GET /api/dashboard/summary)', () => {
  let principal;
  let management;
  let admin;
  let ca;
  let wardenA;
  let counterStaff;
  let maintWorker;
  let menteeId;
  let outsiderId;
  let usersById;

  beforeEach(() => {
    menteeId = makeId();
    outsiderId = makeId();

    principal = { _id: makeId(), name: 'Dr. Principal', role: 'principal', designation: 'Principal', department: 'Administration', isActive: true };
    management = { _id: makeId(), name: 'Trust Member', role: 'management', designation: 'Managing Trust Member', department: 'Managing Trust', isActive: true };
    admin = { _id: makeId(), name: 'Sys Admin', role: 'admin', designation: 'System Admin', department: 'IT Operations', isActive: true };
    ca = {
      _id: makeId(),
      name: 'CA Faculty',
      role: 'faculty',
      designation: 'CA',
      department: 'ISE',
      assignedStudents: [menteeId],
      isActive: true,
    };
    wardenA = {
      _id: makeId(),
      name: 'Warden Block A',
      role: 'maintenance',
      designation: 'Resident Warden',
      department: 'hostel',
      sector: 'hostel',
      assignedClass: 'Block-A',
      isActive: true,
    };
    counterStaff = {
      _id: makeId(),
      name: 'Counter 1',
      role: 'maintenance',
      designation: 'Counter Staff',
      department: 'canteen',
      sector: 'canteen',
      isActive: true,
    };
    maintWorker = {
      _id: makeId(),
      name: 'Worker 1',
      role: 'maintenance',
      designation: 'Maintenance Worker',
      department: 'maintenance',
      sector: 'maintenance',
      isActive: true,
    };

    const allUsers = [principal, management, admin, ca, wardenA, counterStaff, maintWorker];
    usersById = new Map(allUsers.map((u) => [u._id, u]));

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById.get(id?.toString()) || null)
    );
    vi.spyOn(User, 'countDocuments').mockResolvedValue(27);
    vi.spyOn(Classroom, 'countDocuments').mockResolvedValue(12);
    vi.spyOn(Event, 'countDocuments').mockResolvedValue(4);
    vi.spyOn(Event, 'find').mockReturnValue(makeQuery([{ _id: makeId(), title: 'Convocation', venue: 'AUDI', startAt: new Date() }]));
    vi.spyOn(LostFoundItem, 'countDocuments').mockResolvedValue(2);
    vi.spyOn(LostFoundItem, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(AuditLog, 'countDocuments').mockResolvedValue(120);
    vi.spyOn(WorkflowRule, 'countDocuments').mockResolvedValue(17);
    vi.spyOn(Policy, 'countDocuments').mockResolvedValue(5);
    vi.spyOn(Notification, 'countDocuments').mockResolvedValue(1);
    vi.spyOn(Notification, 'find').mockReturnValue(makeQuery([{ _id: makeId(), title: 'Alert', message: 'Scoped' }]));
    vi.spyOn(RoomBooking, 'countDocuments').mockResolvedValue(1);
    vi.spyOn(RoomBooking, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Timetable, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(EventRegistration, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Visitor, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(Visitor, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Complaint, 'countDocuments').mockResolvedValue(3);
    vi.spyOn(Complaint, 'find').mockImplementation((filter = {}) => {
      if (filter.assignedTo === maintWorker._id) {
        return makeQuery([
          { _id: makeId(), ticketId: 'CMP-1', category: 'electrical', building: 'LHC', room: '101', priority: 'high', status: 'assigned', slaDueAt: new Date(), createdAt: new Date(), escalated: true },
        ]);
      }
      return makeQuery([{ _id: makeId(), ticketId: 'CMP-SECRET', description: 'Private Grievance Detail' }]);
    });
    vi.spyOn(ApprovalStep, 'find').mockImplementation((filter = {}) => {
      if (filter.approver === management._id) {
        return makeQuery([
          {
            _id: makeId(),
            order: 5,
            stepLabel: 'Management',
            decision: 'pending',
            request: { _id: makeId(), requestId: 'REQ-99', title: 'High Value Server', status: 'in_review', currentStepOrder: 5, requester: { name: 'HOD' } },
          },
        ]);
      }
      return makeQuery([]);
    });

    vi.spyOn(Request, 'find').mockImplementation((filter = {}) => {
      if (filter.requester?.$in) {
        // CA mentee filter must NOT return sensitive grievances or outsiders
        return makeQuery([
          { _id: makeId(), requestId: 'REQ-M1', title: 'Mentee Event', requester: { _id: menteeId, name: 'Mentee' }, isSensitive: false, status: 'in_review' },
        ]);
      }
      if (filter.$or?.some((c) => c.sector === 'hostel')) {
        return makeQuery([
          { _id: makeId(), requestId: 'REQ-H1', title: 'Block A Leave', type: 'hostel_leave', details: { hostelBlock: 'Block-A' }, status: 'in_review' },
          { _id: makeId(), requestId: 'REQ-H2', title: 'Block B Leave', type: 'hostel_leave', details: { hostelBlock: 'Block-B' }, status: 'in_review' },
        ]);
      }
      if (filter.$or?.some((c) => c.sector === 'canteen')) {
        return makeQuery([
          { _id: makeId(), requestId: 'REQ-C1', title: 'Counter Preorder #4', type: 'canteen_complaint', status: 'in_review', createdAt: new Date('2026-12-10T08:00:00Z') },
        ]);
      }
      return makeQuery([]);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives Principal count-only grievances and blocks student/grievance data for Management and System Admin', async () => {
    const priRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${generateToken(principal._id, principal.role)}`);
    expect(priRes.status).toBe(200);
    expect(priRes.body.data.dashboardKey).toBe('principal');
    expect(priRes.body.data.stats.openGrievancesCount).toBe(3);
    expect(priRes.body.data.recentComplaints).toEqual([]);
    expect(priRes.body.data.global.notifications).toHaveLength(1);

    const mgmtRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${generateToken(management._id, management.role)}`);
    expect(mgmtRes.status).toBe(200);
    expect(mgmtRes.body.data.dashboardKey).toBe('management');
    expect(mgmtRes.body.data.variant).toBe('light');
    expect(mgmtRes.body.data.recentComplaints).toEqual([]);
    expect(mgmtRes.body.data.pendingBookingsList).toEqual([]);
    expect(mgmtRes.body.data.needsMyAction).toHaveLength(1);
    expect(mgmtRes.body.data.needsMyAction[0].requestId).toBe('REQ-99');

    const adminRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${generateToken(admin._id, admin.role)}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.dashboardKey).toBe('admin');
    expect(adminRes.body.data.needsMyAction).toEqual([]);
    expect(adminRes.body.data.myWork.myRequests).toEqual([]);
    expect(adminRes.body.data.stats.openComplaints).toBeUndefined();
  });

  it('scopes CA mentees, Hostel Warden blocks, Canteen counter queue, and Maintenance worker assigned tasks strictly', async () => {
    const caRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${generateToken(ca._id, ca.role)}`);
    expect(caRes.status).toBe(200);
    expect(caRes.body.data.dashboardKey).toBe('ca');
    expect(caRes.body.data.myWork.menteeRequests).toHaveLength(1);
    expect(caRes.body.data.myWork.menteeRequests[0].requester._id).toBe(menteeId);
    expect(caRes.body.data.myWork.menteeRequests.some((r) => r.requester._id === outsiderId)).toBe(false);

    const wardenRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${generateToken(wardenA._id, wardenA.role)}`);
    expect(wardenRes.status).toBe(200);
    expect(wardenRes.body.data.dashboardKey).toBe('warden');
    expect(wardenRes.body.data.variant).toBe('light');
    expect(wardenRes.body.data.myWork.assignedItems.map((i) => i.requestId)).toEqual(['REQ-H1']);

    const counterRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${generateToken(counterStaff._id, counterStaff.role)}`);
    expect(counterRes.status).toBe(200);
    expect(counterRes.body.data.dashboardKey).toBe('counter_staff');
    expect(counterRes.body.data.needsMyAction.map((i) => i.requestId)).toEqual(['REQ-C1']);

    const workerRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${generateToken(maintWorker._id, maintWorker.role)}`);
    expect(workerRes.status).toBe(200);
    expect(workerRes.body.data.dashboardKey).toBe('maintenance_worker');
    expect(workerRes.body.data.needsMyAction).toHaveLength(1);
    expect(workerRes.body.data.needsMyAction[0].kind).toBe('maintenance_ticket');
  });
});
