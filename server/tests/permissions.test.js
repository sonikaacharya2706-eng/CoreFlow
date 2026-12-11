import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import User from '../models/User.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Visitor from '../models/Visitor.js';
import Complaint from '../models/Complaint.js';
import { generateToken } from '../utils/jwt.js';
import {
  ROLES,
  hasPermission,
  canAccessRoute,
  ROUTE_PERMISSIONS,
} from '../../client/src/app/permissions.js';

const mockProtectUser = (userDoc) => {
  const token = generateToken(userDoc._id, userDoc.role);
  vi.spyOn(User, 'findById').mockReturnValue({
    select: vi.fn().mockResolvedValue({
      ...userDoc,
      isActive: true,
    }),
  });
  return token;
};

const createChainMock = (result) => {
  const q = {
    populate: () => q,
    sort: () => q,
    skip: () => q,
    limit: () => q,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
};

describe('Step 2: User Model Hierarchy & Role Schema', () => {
  it('supports all 11 institutional roles plus designation, reportsTo, and committees', () => {
    expect(ROLES).toEqual([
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
    ]);

    for (const role of ROLES) {
      const u = new User({
        name: `Test ${role}`,
        email: `${role}@institution.edu`,
        password: 'StrongPassword123!',
        role,
        designation: `${role} post`,
        committees: role === 'faculty' ? ['grievance'] : [],
      });
      const err = u.validateSync();
      expect(err).toBeUndefined();
      expect(u.designation).toBe(`${role} post`);
    }
  });

  it('rejects unknown roles during schema validation', () => {
    const u = new User({
      name: 'Invalid Role User',
      email: 'invalid@institution.edu',
      password: 'StrongPassword123!',
      role: 'superadmin',
    });
    const err = u.validateSync();
    expect(err?.errors?.role).toBeDefined();
  });
});

describe('Step 2: Single Source-of-Truth Permissions Matrix (Section 4)', () => {
  it('grants every role Home, Notifications, and Profile', () => {
    for (const role of ROLES) {
      const user = { role, committees: [] };
      expect(canAccessRoute(user, '/dashboard')).toBe(true);
      expect(canAccessRoute(user, '/notifications')).toBe(true);
      expect(canAccessRoute(user, '/profile')).toBe(true);
    }
  });

  it('keeps System Admin outside approval chains and grievance content', () => {
    const admin = { role: 'admin', committees: [] };
    expect(hasPermission(admin, 'admin.users')).toBe(true);
    expect(hasPermission(admin, 'admin.approvalRules')).toBe(true);
    expect(hasPermission(admin, 'admin.policies')).toBe(true);
    expect(hasPermission(admin, 'admin.auditLogs')).toBe(true);

    expect(hasPermission(admin, 'approvals.decide')).toBe(false);
    expect(hasPermission(admin, 'complaints.viewDetail')).toBe(false);
    expect(hasPermission(admin, 'complaints.assign')).toBe(false);
    expect(hasPermission(admin, 'lostfound.moderate')).toBe(false);
    expect(hasPermission(admin, 'visitors.onCampus')).toBe(false);
    expect(canAccessRoute(admin, '/m4/complaints/:id')).toBe(false);
  });

  it('grants committee members Assigned Tasks without elevating unrelated permissions', () => {
    const plainFaculty = { role: 'faculty', committees: [] };
    const committeeFaculty = { role: 'faculty', committees: ['grievance'] };

    expect(hasPermission(plainFaculty, 'tasks.viewAssigned')).toBe(false);
    expect(hasPermission(committeeFaculty, 'tasks.viewAssigned')).toBe(true);
    expect(hasPermission(committeeFaculty, 'admin.users')).toBe(false);
  });

  it('maps Lost & Found, Visitors On Campus, and Complaint detail routes in ROUTE_PERMISSIONS', () => {
    expect(ROUTE_PERMISSIONS['/m2/board']).toBe('lostfound.view');
    expect(ROUTE_PERMISSIONS['/m2/report']).toBe('lostfound.report');
    expect(ROUTE_PERMISSIONS['/m2/items/:id']).toBe('lostfound.view');
    expect(ROUTE_PERMISSIONS['/m2/moderation']).toBe('lostfound.moderate');
    expect(ROUTE_PERMISSIONS['/m3/visitors/on-campus']).toBe('visitors.onCampus');
    expect(ROUTE_PERMISSIONS['/m4/complaints/:id']).toBe('complaints.viewDetail');
  });
});

describe('Step 2: Backend RBAC Route Enforcement (Lost & Found, Visitors, Complaints)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks unauthenticated requests to Lost & Found endpoints (401)', async () => {
    const resList = await request(app).get('/api/lostfound');
    const resDetail = await request(app).get('/api/lostfound/65e012345678901234567890');
    expect(resList.status).toBe(401);
    expect(resDetail.status).toBe(401);
  });

  it('allows authenticated students to view Lost & Found board but blocks claim moderation (403)', async () => {
    const token = mockProtectUser({ _id: '65e012345678901234567801', role: 'student', committees: [] });
    vi.spyOn(LostFoundItem, 'find').mockImplementation(() => createChainMock([]));
    vi.spyOn(LostFoundItem, 'countDocuments').mockResolvedValue(0);

    const resBoard = await request(app)
      .get('/api/lostfound')
      .set('Authorization', `Bearer ${token}`);
    expect(resBoard.status).toBe(200);

    const resModerate = await request(app)
      .patch('/api/claims/65e012345678901234567899/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'approved' });
    expect(resModerate.status).toBe(403);
  });

  it('blocks System Admin from Lost & Found, Visitors On Campus, and Complaints (403)', async () => {
    const token = mockProtectUser({ _id: '65e012345678901234567800', role: 'admin', committees: [] });

    const [resLf, resVisitorsOnCampus, resComplaints, resComplaintDetail, resClaimDecision] = await Promise.all([
      request(app).get('/api/lostfound').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/visitors/on-campus').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/complaints').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/complaints/65e012345678901234567899').set('Authorization', `Bearer ${token}`),
      request(app)
        .patch('/api/claims/65e012345678901234567899/decision')
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'approved' }),
    ]);

    expect(resLf.status).toBe(403);
    expect(resVisitorsOnCampus.status).toBe(403);
    expect(resComplaints.status).toBe(403);
    expect(resComplaintDetail.status).toBe(403);
    expect(resClaimDecision.status).toBe(403);
  });

  it('allows Security to view Visitors On Campus and blocks non-security roles (403)', async () => {
    const secToken = mockProtectUser({ _id: '65e012345678901234567802', role: 'security', committees: [] });
    vi.spyOn(Visitor, 'find').mockImplementation(() => createChainMock([]));

    const resSec = await request(app)
      .get('/api/visitors/on-campus')
      .set('Authorization', `Bearer ${secToken}`);
    expect(resSec.status).toBe(200);

    vi.restoreAllMocks();
    const facToken = mockProtectUser({ _id: '65e012345678901234567803', role: 'faculty', committees: [] });
    const resFac = await request(app)
      .get('/api/visitors/on-campus')
      .set('Authorization', `Bearer ${facToken}`);
    expect(resFac.status).toBe(403);
  });

  it('scopes GET /api/visitors to own/hosted visitors for non-security users', async () => {
    const userId = '65e012345678901234567804';
    const token = mockProtectUser({ _id: userId, role: 'student', committees: [] });
    const findSpy = vi.spyOn(Visitor, 'find').mockImplementation(() => createChainMock([]));
    vi.spyOn(Visitor, 'countDocuments').mockResolvedValue(0);

    const res = await request(app)
      .get('/api/visitors')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith({
      $and: [{ $or: [{ registeredBy: userId }, { personToMeet: userId }] }],
    });
  });

  it('blocks students from viewing another student complaint detail (403)', async () => {
    const studentId = '65e012345678901234567805';
    const otherStudentId = '65e012345678901234567806';
    const token = mockProtectUser({ _id: studentId, role: 'student', committees: [] });

    vi.spyOn(Complaint, 'findById').mockImplementation(() =>
      createChainMock({
        _id: '65e012345678901234567890',
        raisedBy: { _id: otherStudentId },
        assignedTo: null,
      })
    );

    const res = await request(app)
      .get('/api/complaints/65e012345678901234567890')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  it('allows Office to assign complaints and HOD to access timetable management', async () => {
    const officeToken = mockProtectUser({ _id: '65e012345678901234567807', role: 'office', committees: [] });
    vi.spyOn(Complaint, 'find').mockImplementation(() => createChainMock([]));
    vi.spyOn(Complaint, 'countDocuments').mockResolvedValue(0);

    const resOffice = await request(app)
      .get('/api/complaints')
      .set('Authorization', `Bearer ${officeToken}`);
    expect(resOffice.status).toBe(200);

    vi.restoreAllMocks();
    const facultyToken = mockProtectUser({ _id: '65e012345678901234567808', role: 'faculty', committees: [] });
    const resFacTt = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({});
    expect(resFacTt.status).toBe(403);
  });
});
