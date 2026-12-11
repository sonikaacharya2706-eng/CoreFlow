import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../server.js';
import User from '../models/User.js';
import MenuItem from '../models/MenuItem.js';
import CanteenOrder from '../models/CanteenOrder.js';
import Payment from '../models/Payment.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import * as socketService from '../services/socket.js';
import { generateToken } from '../utils/jwt.js';
import { canTransitionOrderStatus } from '../controllers/canteenController.js';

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

  let usersById;
  let menuStore;
  let ordersStore;
  let paymentsStore;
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

    usersById = {
      [student._id]: student,
      [otherStudent._id]: otherStudent,
      [counterStaff._id]: counterStaff,
      [canteenManager._id]: canteenManager,
      [plainMaint._id]: plainMaint,
      [admin._id]: admin,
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
        const sorted = [...ordersStore].sort((a, b) => b.createdAt - a.createdAt);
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
});
