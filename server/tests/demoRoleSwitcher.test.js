import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../server.js';
import User from '../models/User.js';
import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import Visitor from '../models/Visitor.js';
import AuditLog from '../models/AuditLog.js';
import { generateToken } from '../utils/jwt.js';
import {
  ROLES,
  DEMO_SWITCHER_EMAIL,
  DEMO_SWITCHER_EMAILS,
  isDemoSwitcherEmail,
} from '../../client/src/app/permissions.js';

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

describe('Demo-Only Role Switcher (Email-Gated Security & RBAC)', () => {
  let demoUser;
  let regularUser;
  let auditStore;
  let originalFlag;

  beforeEach(() => {
    originalFlag = process.env.DEMO_ROLE_SWITCHER_ENABLED;
    delete process.env.DEMO_ROLE_SWITCHER_ENABLED;

    demoUser = {
      _id: makeId(),
      name: 'Sonika Acharya',
      email: 'sonikaacharya2706@gmail.com',
      role: 'student',
      designation: 'Student',
      department: 'ISE',
      committees: [],
      isActive: true,
    };

    regularUser = {
      _id: makeId(),
      name: 'Other User',
      email: 'someoneelse@institution.edu',
      role: 'student',
      designation: 'Student',
      department: 'ISE',
      committees: [],
      isActive: true,
    };

    auditStore = [];
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    vi.spyOn(User, 'findById').mockImplementation((id) => {
      const idStr = id?.toString();
      if (idStr === demoUser._id) return makeQuery(demoUser);
      if (idStr === regularUser._id) return makeQuery(regularUser);
      return makeQuery(null);
    });
    vi.spyOn(AuditLog, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(AuditLog, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(AuditLog, 'create').mockImplementation(async (entry) => {
      auditStore.push(entry);
      return { _id: makeId(), ...entry };
    });
    vi.spyOn(Visitor, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(Request, 'find').mockReturnValue(makeQuery([]));
    vi.spyOn(ApprovalStep, 'find').mockReturnValue(makeQuery([]));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete mongoose.connection.readyState;
    if (originalFlag === undefined) delete process.env.DEMO_ROLE_SWITCHER_ENABLED;
    else process.env.DEMO_ROLE_SWITCHER_ENABLED = originalFlag;
  });

  it('strictly restricts demo role switching to sonikaacharya2706@gmail.com (case-insensitive) and rejects all others', async () => {
    expect(isDemoSwitcherEmail('SonikaAcharya2706@Gmail.COM')).toBe(true);
    expect(isDemoSwitcherEmail('other@gmail.com')).toBe(false);

    const regularToken = generateToken(regularUser._id, regularUser.role);
    const blockedRes = await request(app)
      .post('/api/auth/demo-switch-role')
      .set('Authorization', `Bearer ${regularToken}`)
      .send({ role: 'admin' });
    expect(blockedRes.status).toBe(403);

    // Even if a non-demo user somehow presents a forged demoRoleSwitched token claim, protect middleware rejects it
    const forgedDemoToken = generateToken(regularUser._id, 'admin', {
      activeRole: 'admin',
      demoRoleSwitched: true,
    });
    const forgedRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${forgedDemoToken}`);
    expect(forgedRes.status).toBe(403);
  });

  it('switches demo user across all roles, logs audit entry, preserves active role in /me, and enforces server RBAC', async () => {
    demoUser.email = DEMO_SWITCHER_EMAIL.toUpperCase();
    const initialToken = generateToken(demoUser._id, demoUser.role);

    // Rejects invalid role
    const badRoleRes = await request(app)
      .post('/api/auth/demo-switch-role')
      .set('Authorization', `Bearer ${initialToken}`)
      .send({ role: 'super_root' });
    expect(badRoleRes.status).toBe(400);

    // 1. Switch to Security -> allowed /api/visitors/on-campus (200), blocked /api/audit-logs (403)
    const secSwitch = await request(app)
      .post('/api/auth/demo-switch-role')
      .set('Authorization', `Bearer ${initialToken}`)
      .send({ role: 'security' });
    expect(secSwitch.status).toBe(200);
    expect(secSwitch.body.data.user.role).toBe('security');
    expect(secSwitch.body.data.user.demoRoleSwitched).toBe(true);
    const secToken = secSwitch.body.data.token;

    expect(
      (await request(app).get('/api/visitors/on-campus').set('Authorization', `Bearer ${secToken}`)).status
    ).toBe(200);
    expect(
      (await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${secToken}`)).status
    ).toBe(403);

    // /api/auth/me returns active demo role (not reset back to student)
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${secToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.role).toBe('security');
    expect(meRes.body.data.demoRoleSwitched).toBe(true);

    // 2. Switch to System Admin -> allowed /api/audit-logs (200), blocked /api/requests (403)
    const adminSwitch = await request(app)
      .post('/api/auth/demo-switch-role')
      .set('Authorization', `Bearer ${secToken}`)
      .send({ role: 'admin' });
    expect(adminSwitch.status).toBe(200);
    const adminToken = adminSwitch.body.data.token;

    expect(
      (await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${adminToken}`)).status
    ).toBe(200);
    expect(
      (await request(app).get('/api/requests').set('Authorization', `Bearer ${adminToken}`)).status
    ).toBe(403);

    // 3. Switch back and forth across every single role in ROLES cleanly
    for (const r of ROLES) {
      const sw = await request(app)
        .post('/api/auth/demo-switch-role')
        .set('Authorization', `Bearer ${initialToken}`)
        .send({ role: r });
      expect(sw.status).toBe(200);
      expect(sw.body.data.user.role).toBe(r);
    }

    // Verify audit log entries tagged as DEMO_ROLE_SWITCH
    expect(auditStore.length).toBeGreaterThanOrEqual(ROLES.length + 2);
    expect(auditStore[0].action).toBe('DEMO_ROLE_SWITCH');
    expect(auditStore[0].meta.demoSwitch).toBe(true);
    expect(auditStore[0].meta.activeRole).toBe('security');
  });

  it('disables switching completely when DEMO_ROLE_SWITCHER_ENABLED=false', async () => {
    process.env.DEMO_ROLE_SWITCHER_ENABLED = 'false';
    const token = generateToken(demoUser._id, demoUser.role);

    const res = await request(app)
      .post('/api/auth/demo-switch-role')
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'hod' });
    expect(res.status).toBe(403);
  });

  it('allows all 4 jury demo Gmail accounts to switch roles (case-insensitive) and restricts outsider emails', async () => {
    expect(DEMO_SWITCHER_EMAILS).toEqual(
      expect.arrayContaining([
        'sonikaacharya2706@gmail.com',
        'shreyagouda722@gmail.com',
        'mgssp3014@gmail.com',
        'spoorthijgatty2@gmail.com',
      ])
    );

    for (const email of DEMO_SWITCHER_EMAILS) {
      expect(isDemoSwitcherEmail(email.toUpperCase())).toBe(true);
      demoUser.email = email.toUpperCase();
      const token = generateToken(demoUser._id, 'student');
      const res = await request(app)
        .post('/api/auth/demo-switch-role')
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'hod' });
      expect(res.status).toBe(200);
      expect(res.body.data.user.role).toBe('hod');
      expect(res.body.data.user.demoRoleSwitched).toBe(true);
    }
  });

  it('serves non-PII staff directory on GET /api/users/directory to authenticated users without exposing emails/phones', async () => {
    const unauth = await request(app).get('/api/users/directory?scope=hosts');
    expect(unauth.status).toBe(401);

    vi.spyOn(User, 'find').mockReturnValue(
      makeQuery([
        {
          _id: makeId(),
          name: 'Prof. Alan Rao',
          role: 'hod',
          designation: 'HOD',
          department: 'ISE',
          sector: 'education',
        },
      ])
    );

    const studentToken = generateToken(regularUser._id, 'student');
    const dirRes = await request(app)
      .get('/api/users/directory?scope=hosts')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(dirRes.status).toBe(200);
    expect(Array.isArray(dirRes.body.data)).toBe(true);
    expect(dirRes.body.data[0].name).toBe('Prof. Alan Rao');
    expect(dirRes.body.data[0].email).toBeUndefined();
    expect(dirRes.body.data[0].phone).toBeUndefined();
    expect(dirRes.body.data[0].password).toBeUndefined();
  });

  it('generates a scannable Sandbox Visitor QR pass on creation and requires JWT for /api/visitors/:id/pass', async () => {
    const visitorId = makeId();
    const hostId = makeId();
    const mockVisitor = {
      _id: visitorId,
      name: 'Priya Sharma',
      phone: '+91 9876543210',
      purpose: 'Friend / Family',
      passCode: 'UBXEWWCZ6R',
      personToMeet: { _id: hostId, name: 'Dr. Evelyn Shaw', department: 'Administration' },
      registeredBy: regularUser._id,
      expectedDate: new Date('2026-12-12T00:00:00Z'),
      status: 'expected',
      toObject() {
        return { ...this };
      },
    };

    vi.spyOn(Visitor, 'create').mockResolvedValue(mockVisitor);
    vi.spyOn(Visitor, 'findById').mockReturnValue(makeQuery(mockVisitor));

    const studentToken = generateToken(regularUser._id, 'student');
    const createRes = await request(app)
      .post('/api/visitors')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        name: 'Priya Sharma',
        phone: '+91 9876543210',
        purpose: 'Friend / Family',
        personToMeet: hostId,
        idProofType: 'National ID',
        idProofNumber: 'IND-1234',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    const parsedPayload = JSON.parse(createRes.body.data.qrPayload);
    expect(parsedPayload.sandbox).toBe(true);
    expect(parsedPayload.passCode).toBe('UBXEWWCZ6R');
    expect(parsedPayload.passId).toBe(visitorId);

    // Unauthenticated pass download fails cleanly with 401
    const unauthPass = await request(app).get(`/api/visitors/${visitorId}/pass`);
    expect(unauthPass.status).toBe(401);

    // Authenticated pass download succeeds with image/png
    const authPass = await request(app)
      .get(`/api/visitors/${visitorId}/pass`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(authPass.status).toBe(200);
    expect(authPass.headers['content-type']).toContain('image/png');
  });
});
