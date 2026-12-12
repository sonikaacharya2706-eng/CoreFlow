import crypto from 'crypto';
import mongoose from 'mongoose';
import MenuItem from '../models/MenuItem.js';
import CanteenOrder from '../models/CanteenOrder.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { notify } from './notificationService.js';
import { emitToUsers } from './socket.js';
import { DEFAULT_MENU_ITEMS } from '../workflows/defaultMenuItems.js';

export const hasModelOrMock = (fn) =>
  Boolean(mongoose.connection?.readyState === 1 && mongoose.connection?.db) ||
  Boolean(fn?.mock || fn?.getMockImplementation);

let menuSeedPromise = null;

/**
 * Idempotently seeds DEFAULT_MENU_ITEMS into MongoDB when MenuItem collection is empty.
 * Safe to invoke on startup and inside GET /api/canteen/menu on Render without manual shell access.
 */
export const ensureDefaultMenuSeeded = async () => {
  if (!hasModelOrMock(MenuItem.countDocuments) || !hasModelOrMock(MenuItem.insertMany)) {
    return false;
  }

  if (menuSeedPromise) {
    return menuSeedPromise;
  }

  menuSeedPromise = (async () => {
    try {
      const existingCount = await MenuItem.countDocuments({});
      if (existingCount === 0) {
        await MenuItem.insertMany(DEFAULT_MENU_ITEMS.map((item) => ({ ...item })));
        return true;
      }
      return false;
    } catch (err) {
      console.error('[Canteen Menu Auto-Seed Error]:', err.message);
      return false;
    } finally {
      menuSeedPromise = null;
    }
  })();

  return menuSeedPromise;
};

export const generatePickupToken = async (prefix = 'CNT') => {
  const latest = await CanteenOrder.findOne({ token: { $regex: `^${prefix}-` } }).sort({
    createdAt: -1,
  });
  let seq = 1;
  if (latest?.token) {
    const num = parseInt(String(latest.token).split('-')[1], 10);
    if (!Number.isNaN(num)) seq = num + 1;
  }
  return `${prefix}-${String(seq).padStart(3, '0')}`;
};

export const getCanteenStaffIds = async () => {
  if (!hasModelOrMock(User.find)) return [];
  const staff = await User.find({
    isActive: true,
    $or: [
      { sector: 'canteen' },
      { department: { $in: ['canteen', 'Canteen'] } },
      {
        designation: {
          $in: ['Canteen Manager', 'Counter Staff', 'Kitchen Staff', 'Canteen Supervisor'],
        },
      },
    ],
  }).select('_id');

  return (staff || []).map((s) => s._id);
};

export const findCanteenManager = async () => {
  if (hasModelOrMock(User.findOne)) {
    const exact = await User.findOne({
      isActive: true,
      $or: [
        { designation: 'Canteen Manager' },
        { role: 'hod', sector: 'canteen' },
        { role: 'hod', department: { $in: ['canteen', 'Canteen'] } },
      ],
    }).select('_id name email role designation');
    if (exact) return exact;
  }

  if (hasModelOrMock(User.find)) {
    const candidates = await User.find({
      isActive: true,
      $or: [{ designation: 'Canteen Manager' }, { sector: 'canteen' }],
    }).select('_id name email role designation');
    if (Array.isArray(candidates) && candidates.length > 0) {
      return (
        candidates.find(
          (u) =>
            String(u.designation || '').toLowerCase() === 'canteen manager' ||
            u.role === 'hod'
        ) || candidates[0]
      );
    }
  }

  return null;
};

export const alertOrderParticipants = async ({
  customerId,
  extraRecipientIds = [],
  actorId,
  title,
  message,
  order,
  link = '/canteen/my-orders',
}) => {
  const canteenIds = await getCanteenStaffIds();
  const recipients = [
    ...new Set(
      [customerId, ...extraRecipientIds, ...canteenIds]
        .filter(Boolean)
        .map((id) => id.toString())
    ),
  ];

  const notifyIds = recipients.filter((id) => id !== actorId?.toString());
  if (notifyIds.length > 0) {
    await notify(notifyIds, {
      title,
      message,
      type: 'system',
      link,
    });
  }

  emitToUsers(recipients, 'canteen:order-updated', {
    orderId: order._id,
    token: order.token,
    orderType: order.orderType || 'regular',
    status: order.status,
    paymentStatus: order.paymentStatus,
    total: order.total,
    linkedRequest: order.linkedRequest || null,
  });
};

export const reserveMenuItemsForOrder = async (items = []) => {
  const requestedIds = items.map((i) => i.menuItem).filter(Boolean);
  const menuDocs = await MenuItem.find({ _id: { $in: requestedIds } });
  const menuMap = new Map((menuDocs || []).map((m) => [m._id.toString(), m]));

  const resolvedItems = [];
  let total = 0;

  for (const line of items) {
    const qty = Math.floor(Number(line.quantity || 0));
    if (qty < 1) {
      const err = new Error('Item quantity must be at least 1');
      err.statusCode = 400;
      throw err;
    }

    const doc = menuMap.get(String(line.menuItem));
    if (!doc || !doc.availability || doc.stock <= 0) {
      const err = new Error(
        `${doc?.name || 'Requested item'} is currently sold out or unavailable`
      );
      err.statusCode = 400;
      throw err;
    }

    if (doc.stock < qty) {
      const err = new Error(
        `Insufficient stock for ${doc.name} (only ${doc.stock} remaining)`
      );
      err.statusCode = 400;
      throw err;
    }

    const subtotal = doc.price * qty;
    total += subtotal;
    resolvedItems.push({
      doc,
      payload: {
        menuItem: doc._id,
        name: doc.name,
        price: doc.price,
        quantity: qty,
        subtotal,
      },
    });
  }

  for (const entry of resolvedItems) {
    entry.doc.stock = Math.max(0, entry.doc.stock - entry.payload.quantity);
    if (entry.doc.stock === 0) {
      entry.doc.availability = false;
    }
    await entry.doc.save();
  }

  return { resolvedItems, total };
};

export const createCanteenOrderWithPayment = async ({
  customerId,
  actorId,
  resolvedItems,
  total,
  pickupTime,
  method = 'cash',
  payNow = false,
  notes = '',
  transactionId = '',
  orderType = 'regular',
  linkedRequest = null,
  linkedEvent = null,
  eventTitle = '',
  routedTo = null,
  expectedHeadcount = 0,
  provider = 'sandbox',
  providerOrderId = '',
  providerPaymentId = '',
  confirmationSource = '',
}) => {
  const prefix = orderType === 'event_catering' ? 'EVT' : 'CNT';
  const token = await generatePickupToken(prefix);
  const isPaidImmediate = method === 'online' && Boolean(payNow);
  const initialPayStatus = isPaidImmediate ? 'Paid' : 'Pending';
  const txnId = isPaidImmediate
    ? transactionId || providerPaymentId || `ONL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
    : '';

  const order = await CanteenOrder.create({
    user: customerId,
    items: resolvedItems.map((r) => r.payload),
    total,
    pickupTime: String(pickupTime).trim(),
    token,
    status: 'Placed',
    paymentMethod: method,
    paymentStatus: initialPayStatus,
    notes: String(notes || '').trim(),
    orderType,
    linkedRequest,
    linkedEvent,
    eventTitle: String(eventTitle || '').trim(),
    routedTo,
    expectedHeadcount: Number(expectedHeadcount || 0),
    statusHistory: [
      {
        status: 'Placed',
        by: actorId || customerId,
        remark:
          orderType === 'event_catering'
            ? `Bulk event catering order placed for '${eventTitle}' (${method}, ${initialPayStatus})`
            : `Order placed (${method}, ${initialPayStatus})`,
        at: new Date(),
      },
    ],
  });

  // Never store raw card or UPI credentials/URIs in DB — only sandbox transactionId, method, amount, status & safe refs
  const payment = await Payment.create({
    order: order._id,
    user: customerId,
    method,
    amount: total,
    status: initialPayStatus,
    transactionId: txnId,
    confirmedBy: isPaidImmediate ? actorId || customerId : null,
    paidAt: isPaidImmediate ? new Date() : null,
    provider: provider || 'sandbox',
    mode: process.env.CANTEEN_PAYMENT_MODE === 'live' ? 'live' : 'sandbox',
    providerOrderId: providerOrderId || '',
    providerPaymentId: isPaidImmediate ? providerPaymentId || txnId : '',
    confirmationSource: isPaidImmediate ? confirmationSource || 'direct' : '',
  });

  return { order, payment };
};
