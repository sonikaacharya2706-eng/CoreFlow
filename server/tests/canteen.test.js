import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../server.js';
import User from '../models/User.js';
import MenuItem from '../models/MenuItem.js';
import CanteenOrder from '../models/CanteenOrder.js';
import Payment from '../models/Payment.js';
import Request from '../models/Request.js';
import Event from '../models/Event.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import * as socketService from '../services/socket.js';
import { generateToken } from '../utils/jwt.js';
import { canTransitionOrderStatus } from '../controllers/canteenController.js';
import { executePostStepSideEffects } from '../services/requestExecutionService.js';
import {
  ROLES,
  DEMO_POST_PRESETS,
  canAccessRoute,
  hasPermission,
} from '../../client/src/app/permissions.js';
import { getVisibleNavGroups } from '../../client/src/app/navigation.js';

const { hoistedAudits } = vi.hoisted(() => ({ hoistedAudits: [] }));

vi.mock('../middleware/audit.js', () => ({
  logAudit: vi.fn(async (req, action, entity, entityId, meta = {}) => {
    const entry = { actor: req?.user?._id || null, action, entity, entityId, meta };
    hoistedAudits.push(entry);
    await AuditLog.create(entry);
  }),
}));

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

describe('Canteen Order State Machine Unit Checks', () => {
  it('enforces strict Placed -> Accepted -> Preparing -> Ready -> Collected or Cancelled flow', () => {
    expect(canTransitionOrderStatus('Placed', 'Accepted')).toBe(true);
    expect(canTransitionOrderStatus('Accepted', 'Preparing')).toBe(true);
    expect(canTransitionOrderStatus('Preparing', 'Ready')).toBe(true);
    expect(canTransitionOrderStatus('Ready', 'Collected')).toBe(true);
    expect(canTransitionOrderStatus('Placed', 'Cancelled')).toBe(true);
    expect(canTransitionOrderStatus('Preparing', 'Cancelled')).toBe(true);

    // Invalid shortcuts or post-terminal transitions
    expect(canTransitionOrderStatus('Placed', 'Ready')).toBe(false);
    expect(canTransitionOrderStatus('Placed', 'Collected')).toBe(false);
    expect(canTransitionOrderStatus('Collected', 'Cancelled')).toBe(false);
    expect(canTransitionOrderStatus('Cancelled', 'Accepted')).toBe(false);
  });
});

describe('Canteen Online Ordering API, Payments, Stock & Scoped Notifications', () => {
  let student;
  let otherStudent;
  let counterStaff;
  let canteenManager;
  let plainMaint;
  let admin;
  let adminOfficer;
  let facultyCoord;

  let usersById;
  let menuStore;
  let ordersStore;
  let paymentsStore;
  let requestsStore;
  let insertedNotifications;
  let insertedAudits;
  let socketEmits;

  beforeEach(() => {
    student = {
      _id: makeId(),
      name: 'Arjun Student',
      role: 'student',
      designation: 'Student',
      department: 'ISE',
      isActive: true,
    };
    otherStudent = {
      _id: makeId(),
      name: 'Meera Student',
      role: 'student',
      designation: 'Student',
      department: 'CSE',
      isActive: true,
    };
    counterStaff = {
      _id: makeId(),
      name: 'Ramesh Bhandari',
      role: 'maintenance',
      designation: 'Counter Staff',
      department: 'canteen',
      sector: 'canteen',
      isActive: true,
    };
    canteenManager = {
      _id: makeId(),
      name: 'Vikramjit Singh',
      role: 'hod',
      designation: 'Canteen Manager',
      department: 'canteen',
      sector: 'canteen',
      isActive: true,
    };
    plainMaint = {
      _id: makeId(),
      name: 'Raju Plumber',
      role: 'maintenance',
      designation: 'Maintenance Worker',
      department: 'maintenance',
      sector: 'maintenance',
      isActive: true,
    };
    admin = {
      _id: makeId(),
      name: 'Sys Admin',
      role: 'admin',
      designation: 'System Admin',
      department: 'administration',
      isActive: true,
    };
    adminOfficer = {
      _id: makeId(),
      name: 'Kavita Rao',
      role: 'office',
      designation: 'Administrative Officer',
      department: 'office',
      sector: 'office',
      isActive: true,
    };
    facultyCoord = {
      _id: makeId(),
      name: 'Prof. Nikhil Verma',
      role: 'faculty',
      designation: 'CA',
      department: 'ISE',
      isActive: true,
    };

    usersById = {
      [student._id]: student,
      [otherStudent._id]: otherStudent,
      [counterStaff._id]: counterStaff,
      [canteenManager._id]: canteenManager,
      [plainMaint._id]: plainMaint,
      [admin._id]: admin,
      [adminOfficer._id]: adminOfficer,
      [facultyCoord._id]: facultyCoord,
    };

    const wrapMenuDoc = (raw) => {
      const doc = {
        ...raw,
        save: vi.fn().mockImplementation(async () => {
          const idx = menuStore.findIndex((m) => m._id === doc._id);
          if (idx >= 0) menuStore[idx] = doc;
          return doc;
        }),
      };
      return doc;
    };

    const wrapOrderDoc = (raw) => {
      const doc = {
        ...raw,
        toObject() {
          return { ...this };
        },
        save: vi.fn().mockImplementation(async () => {
          const idx = ordersStore.findIndex((o) => o._id === doc._id);
          if (idx >= 0) ordersStore[idx] = doc;
          return doc;
        }),
      };
      return doc;
    };

    const wrapPaymentDoc = (raw) => {
      const doc = {
        ...raw,
        save: vi.fn().mockImplementation(async () => {
          const idx = paymentsStore.findIndex((p) => p._id === doc._id);
          if (idx >= 0) paymentsStore[idx] = doc;
          return doc;
        }),
      };
      return doc;
    };

    const dosaId = makeId();
    const boxId = makeId();
    const soldOutId = makeId();

    menuStore = [
      wrapMenuDoc({
        _id: dosaId,
        name: 'Masala Dosa',
        price: 55,
        category: 'breakfast',
        stock: 2,
        availability: true,
        prepMinutes: 10,
      }),
      wrapMenuDoc({
        _id: boxId,
        name: 'Department Group Meal Box (5 Pax)',
        price: 650,
        category: 'meals',
        stock: 4,
        availability: true,
        prepMinutes: 25,
      }),
      wrapMenuDoc({
        _id: soldOutId,
        name: 'Sold Out Samosa',
        price: 20,
        category: 'snacks',
        stock: 0,
        availability: false,
        prepMinutes: 5,
      }),
    ];

    ordersStore = [];
    paymentsStore = [];
    requestsStore = [];
    insertedNotifications = [];
    hoistedAudits.length = 0;
    insertedAudits = hoistedAudits;
    socketEmits = [];

    const mockIo = {
      to: vi.fn((room) => ({
        emit: vi.fn((event, payload) => {
          socketEmits.push({ room, event, payload });
        }),
      })),
      emit: vi.fn(() => {
        throw new Error('Global io.emit should never be called for Canteen orders');
      }),
    };
    vi.spyOn(socketService, 'getIO').mockReturnValue(mockIo);
    vi.spyOn(socketService, 'emitToUsers').mockImplementation((uids, event, payload) => {
      for (const uid of uids) {
        socketEmits.push({ room: `user:${uid.toString()}`, event, payload });
      }
    });

    vi.spyOn(User, 'findById').mockImplementation((id) =>
      makeQuery(usersById[id?.toString()] || null)
    );
    vi.spyOn(User, 'findOne').mockImplementation(() => makeQuery(canteenManager));
    vi.spyOn(User, 'find').mockImplementation(() =>
      makeQuery([counterStaff, canteenManager])
    );

    vi.spyOn(MenuItem, 'find').mockImplementation((q = {}) => {
      let rows = [...menuStore];
      if (q.availability === true) rows = rows.filter((m) => m.availability === true);
      if (q.stock?.$gt !== undefined) rows = rows.filter((m) => m.stock > q.stock.$gt);
      if (q._id?.$in) {
        const ids = q._id.$in.map(String);
        rows = rows.filter((m) => ids.includes(m._id.toString()));
      }
      return makeQuery(rows);
    });
    vi.spyOn(MenuItem, 'findById').mockImplementation((id) =>
      Promise.resolve(menuStore.find((m) => m._id.toString() === id.toString()) || null)
    );
    vi.spyOn(MenuItem, 'create').mockImplementation(async (payload) => {
      const doc = wrapMenuDoc({ _id: makeId(), ...payload });
      menuStore.push(doc);
      return doc;
    });

    vi.spyOn(CanteenOrder, 'countDocuments').mockImplementation(async (q = {}) => {
      return ordersStore.filter((o) => {
        if (q.user && o.user.toString() !== q.user.toString()) return false;
        if (q.paymentMethod && o.paymentMethod !== q.paymentMethod) return false;
        if (q.paymentStatus && o.paymentStatus !== q.paymentStatus) return false;
        if (q.status?.$nin && q.status.$nin.includes(o.status)) return false;
        return true;
      }).length;
    });

    vi.spyOn(CanteenOrder, 'findOne').mockImplementation((q = {}) => {
      if (q.token) {
        const regex = q.token?.$regex ? new RegExp(q.token.$regex) : null;
        const matching = regex ? ordersStore.filter((o) => regex.test(o.token)) : ordersStore;
        const sorted = [...matching].sort((a, b) => b.createdAt - a.createdAt);
        return makeQuery(sorted[0] || null);
      }
      return makeQuery(ordersStore[0] || null);
    });

    vi.spyOn(CanteenOrder, 'findById').mockImplementation((id) =>
      Promise.resolve(ordersStore.find((o) => o._id.toString() === id.toString()) || null)
    );

    vi.spyOn(CanteenOrder, 'find').mockImplementation((q = {}) => {
      let rows = [...ordersStore];
      if (q.user) rows = rows.filter((o) => o.user.toString() === q.user.toString());
      if (q.status && typeof q.status === 'string') {
        rows = rows.filter((o) => o.status === q.status);
      }
      if (q.orderType && typeof q.orderType === 'string') {
        rows = rows.filter((o) => o.orderType === q.orderType);
      }
      return makeQuery(rows);
    });

    vi.spyOn(CanteenOrder, 'create').mockImplementation(async (payload) => {
      const doc = wrapOrderDoc({
        _id: makeId(),
        createdAt: new Date(),
        ...payload,
      });
      ordersStore.push(doc);
      return doc;
    });

    vi.spyOn(Request, 'findById').mockImplementation((id) =>
      Promise.resolve(requestsStore.find((r) => r._id.toString() === id.toString()) || null)
    );
    vi.spyOn(Request, 'find').mockImplementation((q = {}) => {
      let rows = [...requestsStore];
      if (q.type) rows = rows.filter((r) => r.type === q.type);
      if (q.status?.$in) rows = rows.filter((r) => q.status.$in.includes(r.status));
      return makeQuery(rows);
    });
    vi.spyOn(Event, 'create').mockImplementation(async (payload) => ({
      _id: makeId(),
      ...payload,
    }));

    vi.spyOn(Payment, 'create').mockImplementation(async (payload) => {
      const doc = wrapPaymentDoc({ _id: makeId(), ...payload });
      paymentsStore.push(doc);
      return doc;
    });

    vi.spyOn(Payment, 'findOne').mockImplementation((q = {}) => {
      const found = paymentsStore.find((p) => p.order.toString() === q.order?.toString());
      return Promise.resolve(found || null);
    });

    vi.spyOn(Payment, 'find').mockImplementation((q = {}) => {
      if (q.order?.$in) {
        const ids = q.order.$in.map(String);
        return Promise.resolve(paymentsStore.filter((p) => ids.includes(p.order.toString())));
      }
      return Promise.resolve(paymentsStore);
    });

    vi.spyOn(Notification, 'insertMany').mockImplementation(async (docs) => {
      const saved = docs.map((d) => ({ _id: makeId(), ...d }));
      insertedNotifications.push(...saved);
      return saved;
    });

    vi.spyOn(AuditLog, 'create').mockImplementation(async (doc) => {
      const entry = { _id: makeId(), ...doc };
      insertedAudits.push(entry);
      return entry;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides sold-out (stock=0) items from customers while showing them to canteen staff', async () => {
    const studentToken = generateToken(student._id, student.role);
    const staffToken = generateToken(counterStaff._id, counterStaff.role);

    const custRes = await request(app)
      .get('/api/canteen/menu')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(custRes.status).toBe(200);
    expect(custRes.body.data.map((m) => m.name)).not.toContain('Sold Out Samosa');
    expect(custRes.body.data.map((m) => m.name)).toContain('Masala Dosa');

    const staffRes = await request(app)
      .get('/api/canteen/menu?includeAll=true')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffRes.status).toBe(200);
    expect(staffRes.body.data.map((m) => m.name)).toContain('Sold Out Samosa');
  });

  it('places order with token, decrements & auto-hides zero stock, caps unpaid cash orders, and scopes notifications', async () => {
    const studentToken = generateToken(student._id, student.role);
    const dosa = menuStore[0]; // stock: 2
    const box = menuStore[1]; // stock: 4
    const soldOut = menuStore[2];

    // Reject sold out item
    const soldOutTry = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: soldOut._id, quantity: 1 }],
        pickupTime: '12:30 PM - 12:45 PM',
        method: 'cash',
      });
    expect(soldOutTry.status).toBe(400);

    // Order all remaining 2 dosa -> stock hits 0, availability flips false
    const order1 = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: dosa._id, quantity: 2 }],
        pickupTime: '12:30 PM - 12:45 PM',
        method: 'cash',
      });
    expect(order1.status).toBe(201);
    expect(order1.body.data.order.token).toBe('CNT-001');
    expect(order1.body.data.payment.status).toBe('Pending');
    expect(dosa.stock).toBe(0);
    expect(dosa.availability).toBe(false);

    // Customer browse should no longer include Masala Dosa
    const menuAfter = await request(app)
      .get('/api/canteen/menu')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(menuAfter.body.data.map((m) => m.name)).not.toContain('Masala Dosa');

    // Notifications must go ONLY to canteen staff (not otherStudent)
    const notifUserIds = insertedNotifications.map((n) => n.user.toString());
    expect(notifUserIds).toContain(counterStaff._id);
    expect(notifUserIds).toContain(canteenManager._id);
    expect(notifUserIds).not.toContain(otherStudent._id);

    const emittedRooms = socketEmits.map((e) => e.room);
    expect(emittedRooms).not.toContain(`user:${otherStudent._id}`);
    expect(insertedAudits.some((a) => a.action === 'CANTEEN_ORDER_PLACED')).toBe(true);

    // 2nd unpaid cash order allowed (max = 2)
    const order2 = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: box._id, quantity: 1 }],
        pickupTime: '01:00 PM - 01:15 PM',
        method: 'cash',
      });
    expect(order2.status).toBe(201);

    // 3rd active unpaid cash order blocked
    const order3 = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: box._id, quantity: 1 }],
        pickupTime: '03:30 PM - 03:45 PM',
        method: 'cash',
      });
    expect(order3.status).toBe(400);
    expect(order3.body.message).toMatch(/Unpaid cash order limit reached/i);
  });

  it('requires payment before preparing large orders (>= 500), enforces Mark paid permissions, lifecycle transitions & post-pickup ratings', async () => {
    const studentToken = generateToken(student._id, student.role);
    const otherToken = generateToken(otherStudent._id, otherStudent.role);
    const staffToken = generateToken(counterStaff._id, counterStaff.role);
    const box = menuStore[1]; // ₹650

    const created = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: box._id, quantity: 1 }],
        pickupTime: '12:30 PM - 12:45 PM',
        method: 'cash',
      });
    const orderId = created.body.data.order._id;

    // Cannot jump Placed -> Ready
    const invalidJump = await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Ready' });
    expect(invalidJump.status).toBe(400);

    // Accept order
    const acceptRes = await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Accepted' });
    expect(acceptRes.status).toBe(200);

    // Preparing large order (>=500) before Paid must fail
    const prepBlocked = await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Preparing' });
    expect(prepBlocked.status).toBe(400);
    expect(prepBlocked.body.message).toMatch(/Large order payment required/i);

    // Customer cannot self-confirm cash payment
    const custCashPay = await request(app)
      .post(`/api/canteen/orders/${orderId}/pay`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ method: 'cash' });
    expect(custCashPay.status).toBe(403);

    // Counter Staff marks cash order paid
    const paidRes = await request(app)
      .post(`/api/canteen/orders/${orderId}/pay`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ method: 'cash' });
    expect(paidRes.status).toBe(200);
    expect(paidRes.body.data.payment.status).toBe('Paid');
    expect(paidRes.body.data.payment.confirmedBy).toBe(counterStaff._id);

    // Now Preparing -> Ready -> Collected succeeds
    const prepOk = await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Preparing' });
    expect(prepOk.status).toBe(200);

    // Rating blocked before Collected
    const earlyRating = await request(app)
      .post(`/api/canteen/orders/${orderId}/feedback`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ rating: 5, comment: 'Awesome' });
    expect(earlyRating.status).toBe(400);

    await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Ready' });

    await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Collected' });

    // Other student cannot rate
    const wrongRater = await request(app)
      .post(`/api/canteen/orders/${orderId}/feedback`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ rating: 1 });
    expect(wrongRater.status).toBe(403);

    // Ordering student submits rating successfully
    const ratingRes = await request(app)
      .post(`/api/canteen/orders/${orderId}/feedback`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ rating: 5, comment: 'Hot & timely pickup!' });
    expect(ratingRes.status).toBe(200);
    expect(ratingRes.body.data.feedback.rating).toBe(5);
  });

  it('restores stock and auto-refunds Paid orders on cancel, and supports explicit staff refund', async () => {
    const studentToken = generateToken(student._id, student.role);
    const staffToken = generateToken(counterStaff._id, counterStaff.role);
    const dosa = menuStore[0]; // stock: 2

    const created = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: dosa._id, quantity: 2 }],
        pickupTime: 'ASAP',
        method: 'online',
        payNow: true,
      });
    expect(dosa.stock).toBe(0);
    expect(dosa.availability).toBe(false);
    expect(created.body.data.payment.status).toBe('Paid');

    const orderId = created.body.data.order._id;
    const cancelRes = await request(app)
      .post(`/api/canteen/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reason: 'Class rescheduled' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.refunded).toBe(true);
    expect(cancelRes.body.data.payment.status).toBe('Refunded');
    expect(cancelRes.body.data.order.status).toBe('Cancelled');
    expect(dosa.stock).toBe(2);
    expect(dosa.availability).toBe(true);

    // Explicit refund on another Paid order
    const created2 = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: dosa._id, quantity: 1 }],
        pickupTime: '03:30 PM',
        method: 'online',
        payNow: true,
      });
    const order2Id = created2.body.data.order._id;

    const refundRes = await request(app)
      .post(`/api/canteen/orders/${order2Id}/refund`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ reason: 'Dish out of batter' });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.data.payment.status).toBe('Refunded');
    expect(insertedAudits.some((a) => a.action === 'CANTEEN_PAYMENT_REFUNDED')).toBe(true);
  });

  it('blocks non-canteen roles (student, regular maintenance, system admin) from canteen staff endpoints', async () => {
    const studentToken = generateToken(student._id, student.role);
    const maintToken = generateToken(plainMaint._id, plainMaint.role);
    const adminToken = generateToken(admin._id, admin.role);

    for (const token of [studentToken, maintToken, adminToken]) {
      const queueRes = await request(app)
        .get('/api/canteen/orders')
        .set('Authorization', `Bearer ${token}`);
      expect(queueRes.status).toBe(403);

      const addRes = await request(app)
        .post('/api/canteen/menu')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Test Coffee', price: 20, stock: 10 });
      expect(addRes.status).toBe(403);
    }
  });

  it('supports Sandbox QR payment intent + signature verify, manual counter fallback, and rejects card/UPI credentials', async () => {
    const studentToken = generateToken(student._id, student.role);
    const staffToken = generateToken(counterStaff._id, counterStaff.role);
    const box = menuStore[1]; // ₹650 large order

    const created = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: box._id, quantity: 1 }],
        pickupTime: '01:00 PM - 01:15 PM',
        method: 'online',
        payNow: false,
      });
    const orderId = created.body.data.order._id;

    // Generate Razorpay Sandbox QR for exact amount ₹650
    const qrRes = await request(app)
      .post(`/api/canteen/orders/${orderId}/qr-intent`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ provider: 'razorpay' });

    expect(qrRes.status).toBe(200);
    expect(qrRes.body.data.qrIntent.provider).toBe('razorpay');
    expect(qrRes.body.data.qrIntent.amount).toBe(650);
    expect(qrRes.body.data.qrIntent.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(qrRes.body.data.qrIntent.qrPayload).toContain('am=650.00');

    // Never accept or store card / UPI credentials
    const leakCardTry = await request(app)
      .post(`/api/canteen/orders/${orderId}/qr-confirm`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ cardNumber: '4111111111111111', cvv: '123' });
    expect(leakCardTry.status).toBe(400);

    const leakUpiHandle = await request(app)
      .post(`/api/canteen/orders/${orderId}/qr-confirm`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ manualFallback: true, transactionId: 'student@okicici' });
    expect(leakUpiHandle.status).toBe(400);

    // Student cannot invoke manual counter confirmation fallback
    const custManualTry = await request(app)
      .post(`/api/canteen/orders/${orderId}/qr-confirm`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ manualFallback: true, transactionId: 'UTR999888' });
    expect(custManualTry.status).toBe(403);

    // Sandbox QR signature confirmation transitions Payment -> Paid & unlocks kitchen Preparing
    const sig = qrRes.body.data.qrIntent.sandboxSignature;
    const confirmRes = await request(app)
      .post(`/api/canteen/orders/${orderId}/qr-confirm`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ signature: sig });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.payment.status).toBe('Paid');
    expect(confirmRes.body.data.payment.confirmationSource).toBe('qr_sandbox');

    await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Accepted' });
    const prepRes = await request(app)
      .patch(`/api/canteen/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'Preparing' });
    expect(prepRes.status).toBe(200);

    // Separate Cashfree/Manual Counter Txn-ID fallback test
    const order2Res = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: box._id, quantity: 1 }],
        pickupTime: '03:30 PM - 03:45 PM',
        method: 'online',
        payNow: false,
      });
    const order2Id = order2Res.body.data.order._id;
    const manualRes = await request(app)
      .post(`/api/canteen/orders/${order2Id}/qr-confirm`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ manualFallback: true, transactionId: 'UTR2026MANUAL01', method: 'online' });
    expect(manualRes.status).toBe(200);
    expect(manualRes.body.data.payment.status).toBe('Paid');
    expect(manualRes.body.data.payment.confirmationSource).toBe('manual_counter');
    expect(manualRes.body.data.payment.transactionId).toBe('UTR2026MANUAL01');
  });

  it('auto-raises bulk event catering on approved tech fest requests and allows event organizer / Canteen Manager bulk orders', async () => {
    const coordinatorToken = generateToken(facultyCoord._id, facultyCoord.role);
    const outsiderToken = generateToken(otherStudent._id, otherStudent.role);
    const box = menuStore[1]; // ₹650

    const approvedTechFest = {
      _id: makeId(),
      requestId: 'REQ-2026-TF01',
      type: 'student_event',
      title: 'Annual Tech Fest 2026',
      requester: student._id,
      department: 'ISE',
      status: 'approved',
      details: {
        facultyCoordinatorId: facultyCoord._id,
        venue: 'Main Auditorium',
        eventDate: '2026-12-20',
        startTime: '09:30',
        endTime: '17:00',
        capacity: 250,
        requiresCatering: true,
        cateringItems: [{ menuItem: box._id, quantity: 2 }],
        cateringPickupTime: '12:30 PM Lunch Hall',
      },
      save: vi.fn().mockResolvedValue(true),
    };
    const draftEvent = {
      _id: makeId(),
      requestId: 'REQ-2026-DRAFT',
      type: 'student_event',
      title: 'Unapproved Draft Meetup',
      requester: student._id,
      status: 'in_review',
      details: {},
    };
    requestsStore.push(approvedTechFest, draftEvent);

    // 1. Auto post-approval catering hook routes order directly to Canteen Manager
    const execResult = await executePostStepSideEffects({
      requestDoc: approvedTechFest,
      step: { approverRole: 'principal' },
      isFinalApproval: true,
      actor: facultyCoord,
    });
    expect(execResult.cateringToken).toBe('EVT-001');
    expect(execResult.cateringOrderId).toBeTruthy();

    const autoOrder = ordersStore.find((o) => o.token === 'EVT-001');
    expect(autoOrder.orderType).toBe('event_catering');
    expect(autoOrder.linkedRequest.toString()).toBe(approvedTechFest._id);
    expect(autoOrder.routedTo.toString()).toBe(canteenManager._id);
    expect(autoOrder.total).toBe(1300);

    // 2. Unapproved event cannot raise catering order; unrelated student cannot attach order to event
    const unapprovedRes = await request(app)
      .post('/api/canteen/catering/orders')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ linkedRequestId: draftEvent._id, items: [{ menuItem: box._id, quantity: 1 }] });
    expect(unapprovedRes.status).toBe(400);

    const outsiderRes = await request(app)
      .post('/api/canteen/catering/orders')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ linkedRequestId: approvedTechFest._id, items: [{ menuItem: box._id, quantity: 1 }] });
    expect(outsiderRes.status).toBe(403);

    // 3. Event coordinator raises supplemental bulk order linked to Tech Fest
    const bulkRes = await request(app)
      .post('/api/canteen/catering/orders')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        linkedRequestId: approvedTechFest._id,
        items: [{ menuItem: box._id, quantity: 1 }],
        pickupTime: '04:00 PM Snacks',
        method: 'online',
      });
    expect(bulkRes.status).toBe(201);
    expect(bulkRes.body.data.order.token).toBe('EVT-002');
    expect(bulkRes.body.data.order.routedTo.toString()).toBe(canteenManager._id);
  });

  it('provides daily cash vs online sales split exclusively to Canteen Manager and Administrative Officer', async () => {
    const studentToken = generateToken(student._id, student.role);
    const counterToken = generateToken(counterStaff._id, counterStaff.role);
    const managerToken = generateToken(canteenManager._id, canteenManager.role);
    const officerToken = generateToken(adminOfficer._id, adminOfficer.role);
    const adminToken = generateToken(admin._id, admin.role);

    const dosa = menuStore[0]; // ₹55
    const box = menuStore[1];  // ₹650

    // Place & pay 1 cash order (₹55) and 1 online order (₹650) today
    const cashOrder = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: dosa._id, quantity: 1 }],
        pickupTime: 'ASAP',
        method: 'cash',
      });
    await request(app)
      .post(`/api/canteen/orders/${cashOrder.body.data.order._id}/pay`)
      .set('Authorization', `Bearer ${counterToken}`)
      .send({ method: 'cash' });

    await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: box._id, quantity: 1 }],
        pickupTime: '01:00 PM',
        method: 'online',
        payNow: true,
      });

    // Denied for student, counter staff, and system admin
    for (const deniedToken of [studentToken, counterToken, adminToken]) {
      const deniedRes = await request(app)
        .get('/api/canteen/reports/daily-sales')
        .set('Authorization', `Bearer ${deniedToken}`);
      expect(deniedRes.status).toBe(403);
    }

    // Permitted for Canteen Manager & Administrative Officer
    const today = new Date().toISOString().slice(0, 10);
    const mgrReport = await request(app)
      .get(`/api/canteen/reports/daily-sales?date=${today}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(mgrReport.status).toBe(200);
    expect(mgrReport.body.data.cash.paidCount).toBe(1);
    expect(mgrReport.body.data.cash.netSales).toBe(55);
    expect(mgrReport.body.data.online.paidCount).toBe(1);
    expect(mgrReport.body.data.online.netSales).toBe(650);
    expect(mgrReport.body.data.totals.netRevenue).toBe(705);
    expect(mgrReport.body.data.totals.cashSharePercent).toBe(8);
    expect(mgrReport.body.data.totals.onlineSharePercent).toBe(92);

    const officerReport = await request(app)
      .get(`/api/canteen/reports/daily-sales?date=${today}`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(officerReport.status).toBe(200);
    expect(officerReport.body.data.totals.netRevenue).toBe(705);
  });

  it('grants universal customer Canteen ordering & navigation access to every authenticated role while restricting console access', async () => {
    // Every institutional role + all 28 post presets can browse & order
    for (const role of ROLES) {
      const user = { role, committees: [] };
      expect(hasPermission(user, 'canteen.browse')).toBe(true);
      expect(hasPermission(user, 'canteen.order')).toBe(true);
      expect(canAccessRoute(user, '/canteen')).toBe(true);
      expect(canAccessRoute(user, '/canteen/order')).toBe(true);
      expect(canAccessRoute(user, '/canteen/my-orders')).toBe(true);
      const navGroups = getVisibleNavGroups(user);
      const homeItems = navGroups.find((g) => g.id === 'home')?.items.map((i) => i.label) || [];
      expect(homeItems).toContain('Order Food');
    }

    for (const preset of DEMO_POST_PRESETS) {
      expect(canAccessRoute(preset, '/canteen/order')).toBe(true);
      expect(canAccessRoute(preset, '/canteen/my-orders')).toBe(true);
      const expectedManage = ['canteen_manager', 'counter_staff', 'kitchen_staff'].includes(preset.key);
      expect(canAccessRoute(preset, '/canteen/manage')).toBe(expectedManage);
    }

    // Signed-out caller rejected with 401
    const unauthMenu = await request(app).get('/api/canteen/menu');
    expect(unauthMenu.status).toBe(401);
    const unauthMine = await request(app).get('/api/canteen/orders/mine');
    expect(unauthMine.status).toBe(401);

    // Even System Admin can place/track personal Canteen orders & see dashboard tracker
    const adminToken = generateToken(admin._id, admin.role);
    const dosa = menuStore[0];
    const adminOrder = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ menuItem: dosa._id, quantity: 1 }],
        pickupTime: 'ASAP',
        method: 'cash',
      });
    expect(adminOrder.status).toBe(201);

    const adminMine = await request(app)
      .get('/api/canteen/orders/mine')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminMine.status).toBe(200);
    expect(adminMine.body.data).toHaveLength(1);
    expect(adminMine.body.data[0].token).toBe('CNT-001');

    const adminDash = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.data.myWork.latestCanteenOrder).toBeUndefined();
    expect(adminDash.body.data.myWork.activeCanteenOrders).toBeUndefined();
  });

  it('auto-seeds default MenuItem catalog idempotently when MenuItem collection is empty', async () => {
    const studentToken = generateToken(student._id, student.role);
    menuStore = [];

    vi.spyOn(MenuItem, 'countDocuments').mockImplementation(async () => menuStore.length);
    vi.spyOn(MenuItem, 'insertMany').mockImplementation(async (docs) => {
      const inserted = docs.map((d) => ({
        _id: makeId(),
        ...d,
        save: vi.fn().mockResolvedValue(true),
      }));
      menuStore.push(...inserted);
      return inserted;
    });

    const firstRes = await request(app)
      .get('/api/canteen/menu')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(firstRes.status).toBe(200);
    const names = firstRes.body.data.map((m) => m.name);
    expect(names).toContain('Masala Dosa');
    expect(names).toContain('Campus Executive Thali');
    expect(names).toContain('Filter Coffee');
    expect(firstRes.body.data.some((m) => m.category === 'desserts')).toBe(true);
    expect(MenuItem.insertMany).toHaveBeenCalledTimes(1);

    // Subsequent GET is idempotent and does not re-insert
    const secondRes = await request(app)
      .get('/api/canteen/menu')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(secondRes.status).toBe(200);
    expect(MenuItem.insertMany).toHaveBeenCalledTimes(1);
  });

  it('generates genuine Can Cafe Sandbox QR during cart checkout and stores only safe transaction metadata on placement', async () => {
    const studentToken = generateToken(student._id, student.role);
    const dosa = menuStore[0]; // ₹55, stock: 2

    // 1. Pre-placement checkout QR intent branded as "Can Cafe"
    const checkoutQrRes = await request(app)
      .post('/api/canteen/checkout/qr-intent')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: dosa._id, quantity: 2 }],
        provider: 'razorpay',
      });
    expect(checkoutQrRes.status).toBe(200);
    expect(checkoutQrRes.body.data.merchantName).toBe('Can Cafe');
    expect(checkoutQrRes.body.data.amount).toBe(110);
    expect(checkoutQrRes.body.data.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(checkoutQrRes.body.data.qrPayload).toContain('pn=Can%20Cafe');
    expect(checkoutQrRes.body.data.qrPayload).toContain('am=110.00');

    // 2. Confirm Sandbox QR payment before placing order
    const confirmCheckoutRes = await request(app)
      .post('/api/canteen/checkout/qr-confirm')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        provider: checkoutQrRes.body.data.provider,
        providerOrderId: checkoutQrRes.body.data.providerOrderId,
        amount: checkoutQrRes.body.data.amount,
        signature: checkoutQrRes.body.data.sandboxSignature,
      });
    expect(confirmCheckoutRes.status).toBe(200);
    expect(confirmCheckoutRes.body.data.verified).toBe(true);
    expect(confirmCheckoutRes.body.data.confirmationSource).toBe('qr_sandbox');

    // 3. Place Order after confirming QR -> Paid via Sandbox QR, no qrPayload/UPI stored in Payment
    const placeRes = await request(app)
      .post('/api/canteen/orders')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        items: [{ menuItem: dosa._id, quantity: 2 }],
        pickupTime: '12:30 PM - 12:45 PM',
        method: 'online',
        payNow: true,
        transactionId: confirmCheckoutRes.body.data.transactionId,
        provider: confirmCheckoutRes.body.data.provider,
        providerOrderId: confirmCheckoutRes.body.data.providerOrderId,
        providerPaymentId: confirmCheckoutRes.body.data.providerPaymentId,
        sandboxSignature: confirmCheckoutRes.body.data.sandboxSignature,
        confirmationSource: 'qr_sandbox',
      });
    expect(placeRes.status).toBe(201);
    const savedPayment = placeRes.body.data.payment;
    expect(savedPayment.status).toBe('Paid');
    expect(savedPayment.method).toBe('online');
    expect(savedPayment.amount).toBe(110);
    expect(savedPayment.transactionId).toBe(confirmCheckoutRes.body.data.transactionId);
    expect(savedPayment.confirmationSource).toBe('qr_sandbox');
    expect(savedPayment.qrPayload).toBeUndefined();
    expect(savedPayment.qrDataUrl).toBeUndefined();
    expect(insertedAudits.some((a) => a.action === 'CANTEEN_CHECKOUT_QR_CREATED')).toBe(true);
    expect(insertedAudits.some((a) => a.action === 'CANTEEN_CHECKOUT_QR_CONFIRMED')).toBe(true);
  });
});
