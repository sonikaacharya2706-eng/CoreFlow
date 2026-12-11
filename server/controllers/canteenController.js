import crypto from 'crypto';
import MenuItem, { MENU_CATEGORIES } from '../models/MenuItem.js';
import CanteenOrder, { ORDER_STATUSES } from '../models/CanteenOrder.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { isCanteenStaff, normalizeSector } from '../../client/src/app/permissions.js';
import { notify } from '../services/notificationService.js';
import { emitToUsers } from '../services/socket.js';
import { logAudit } from '../middleware/audit.js';

export const getMaxUnpaidCashOrders = () =>
  Math.max(1, Number(process.env.CANTEEN_MAX_UNPAID_CASH_ORDERS || 2));

export const getLargeOrderPrepayThreshold = () =>
  Math.max(1, Number(process.env.CANTEEN_LARGE_ORDER_PREPAY_THRESHOLD || 500));

export const ORDER_TRANSITIONS = {
  Placed: ['Accepted', 'Cancelled'],
  Accepted: ['Preparing', 'Cancelled'],
  Preparing: ['Ready', 'Cancelled'],
  Ready: ['Collected', 'Cancelled'],
  Collected: [],
  Cancelled: [],
};

export const canTransitionOrderStatus = (currentStatus, nextStatus) =>
  Array.isArray(ORDER_TRANSITIONS[currentStatus]) &&
  ORDER_TRANSITIONS[currentStatus].includes(nextStatus);

const generatePickupToken = async () => {
  const latest = await CanteenOrder.findOne({ token: { $regex: '^CNT-' } }).sort({
    createdAt: -1,
  });
  let seq = 1;
  if (latest?.token) {
    const num = parseInt(String(latest.token).split('-')[1], 10);
    if (!Number.isNaN(num)) seq = num + 1;
  }
  return `CNT-${String(seq).padStart(3, '0')}`;
};

const getCanteenStaffIds = async () => {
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

const alertOrderParticipants = async ({
  customerId,
  actorId,
  title,
  message,
  order,
}) => {
  const canteenIds = await getCanteenStaffIds();
  const recipients = [...new Set([customerId, ...canteenIds].filter(Boolean).map((id) => id.toString()))];

  // Filter out acting user from toast/in-app notification spam if desired, or keep customer + canteen queue synced
  const notifyIds = recipients.filter((id) => id !== actorId?.toString());
  if (notifyIds.length > 0) {
    await notify(notifyIds, {
      title,
      message,
      type: 'system',
      link: '/canteen/my-orders',
    });
  }

  emitToUsers(recipients, 'canteen:order-updated', {
    orderId: order._id,
    token: order.token,
    status: order.status,
    paymentStatus: order.paymentStatus,
    total: order.total,
  });
};

// @desc    Get canteen menu items (sold-out stock=0 items hidden from customers)
// @route   GET /api/canteen/menu
// @access  Private (canteen.browse)
export const getMenu = async (req, res, next) => {
  try {
    const { category, search, includeAll } = req.query;
    const showAll = includeAll === 'true' && isCanteenStaff(req.user);

    const query = {};
    if (!showAll) {
      query.availability = true;
      query.stock = { $gt: 0 };
    }
    if (category && MENU_CATEGORIES.includes(category)) {
      query.category = category;
    }
    if (search && search.trim()) {
      query.name = { $regex: search.trim(), $options: 'i' };
    }

    const items = await MenuItem.find(query).sort({ category: 1, name: 1 });

    res.json({
      success: true,
      data: items,
      meta: {
        maxUnpaidCashOrders: getMaxUnpaidCashOrders(),
        largeOrderPrepayThreshold: getLargeOrderPrepayThreshold(),
      },
      message: 'Canteen menu retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create menu item (Canteen Staff)
// @route   POST /api/canteen/menu
// @access  Private (canteen.manage)
export const createMenuItem = async (req, res, next) => {
  try {
    const { name, description = '', price, category = 'snacks', stock = 0, availability = true, prepMinutes = 10 } = req.body;
    const numStock = Math.max(0, Number(stock));

    const item = await MenuItem.create({
      name: name.trim(),
      description: description.trim(),
      price: Number(price),
      category,
      stock: numStock,
      availability: numStock > 0 ? Boolean(availability) : false,
      prepMinutes: Number(prepMinutes) || 10,
      updatedBy: req.user._id,
    });

    await logAudit(req, 'CANTEEN_MENU_CREATED', 'MenuItem', item._id, {
      name: item.name,
      price: item.price,
      stock: item.stock,
    });

    res.status(201).json({
      success: true,
      data: item,
      message: `Menu item '${item.name}' added`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update menu item price/stock/availability (Canteen Staff)
// @route   PUT /api/canteen/menu/:id
// @access  Private (canteen.manage)
export const updateMenuItem = async (req, res, next) => {
  try {
    const item = await MenuItem.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Menu item not found' });
    }

    const { name, description, price, category, stock, availability, prepMinutes } = req.body;
    if (name !== undefined) item.name = name.trim();
    if (description !== undefined) item.description = description.trim();
    if (price !== undefined) item.price = Math.max(0, Number(price));
    if (category !== undefined) item.category = category;
    if (prepMinutes !== undefined) item.prepMinutes = Math.max(1, Number(prepMinutes));
    if (stock !== undefined) {
      item.stock = Math.max(0, Number(stock));
      item.availability = item.stock > 0 ? (availability !== undefined ? Boolean(availability) : true) : false;
    } else if (availability !== undefined) {
      item.availability = item.stock > 0 ? Boolean(availability) : false;
    }
    item.updatedBy = req.user._id;

    await item.save();

    await logAudit(req, 'CANTEEN_MENU_UPDATED', 'MenuItem', item._id, {
      name: item.name,
      stock: item.stock,
      availability: item.availability,
    });

    res.json({
      success: true,
      data: item,
      message: `Menu item '${item.name}' updated`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Place a new canteen order with stock check, cash-limit guard & pickup token
// @route   POST /api/canteen/orders
// @access  Private (canteen.order)
export const placeOrder = async (req, res, next) => {
  try {
    const {
      items = [],
      pickupTime,
      method = 'cash',
      payNow = false,
      notes = '',
      transactionId = '',
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Cart cannot be empty' });
    }
    if (!pickupTime || !String(pickupTime).trim()) {
      return res.status(400).json({ success: false, message: 'Pickup time slot is required' });
    }
    if (!['online', 'cash'].includes(method)) {
      return res.status(400).json({ success: false, message: "Payment method must be 'online' or 'cash'" });
    }

    // 1. Limit unpaid cash orders per user
    const maxUnpaidCash = getMaxUnpaidCashOrders();
    if (method === 'cash') {
      const unpaidCashCount = await CanteenOrder.countDocuments({
        user: req.user._id,
        paymentMethod: 'cash',
        paymentStatus: 'Pending',
        status: { $nin: ['Collected', 'Cancelled'] },
      });

      if (unpaidCashCount >= maxUnpaidCash) {
        return res.status(400).json({
          success: false,
          message: `Unpaid cash order limit reached (max ${maxUnpaidCash} active unpaid cash orders). Please pay or collect existing orders first.`,
        });
      }
    }

    // 2. Validate MenuItems availability & stock atomically before decrementing
    const requestedIds = items.map((i) => i.menuItem);
    const menuDocs = await MenuItem.find({ _id: { $in: requestedIds } });
    const menuMap = new Map(menuDocs.map((m) => [m._id.toString(), m]));

    const resolvedItems = [];
    let total = 0;

    for (const line of items) {
      const qty = Math.floor(Number(line.quantity || 0));
      if (qty < 1) {
        return res.status(400).json({ success: false, message: 'Item quantity must be at least 1' });
      }
      const doc = menuMap.get(String(line.menuItem));
      if (!doc || !doc.availability || doc.stock <= 0) {
        return res.status(400).json({
          success: false,
          message: `${doc?.name || 'Requested item'} is currently sold out or unavailable`,
        });
      }
      if (doc.stock < qty) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${doc.name} (only ${doc.stock} remaining)`,
        });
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

    // 3. Decrement stock & hide sold-out items (stock === 0 -> availability = false)
    for (const entry of resolvedItems) {
      entry.doc.stock = Math.max(0, entry.doc.stock - entry.payload.quantity);
      if (entry.doc.stock === 0) {
        entry.doc.availability = false;
      }
      await entry.doc.save();
    }

    const token = await generatePickupToken();
    const isPaidImmediate = method === 'online' && Boolean(payNow);
    const initialPayStatus = isPaidImmediate ? 'Paid' : 'Pending';
    const txnId = isPaidImmediate
      ? transactionId || `ONL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
      : '';

    const order = await CanteenOrder.create({
      user: req.user._id,
      items: resolvedItems.map((r) => r.payload),
      total,
      pickupTime: String(pickupTime).trim(),
      token,
      status: 'Placed',
      paymentMethod: method,
      paymentStatus: initialPayStatus,
      notes: String(notes || '').trim(),
      statusHistory: [
        {
          status: 'Placed',
          by: req.user._id,
          remark: `Order placed (${method}, ${initialPayStatus})`,
          at: new Date(),
        },
      ],
    });

    const payment = await Payment.create({
      order: order._id,
      user: req.user._id,
      method,
      amount: total,
      status: initialPayStatus,
      transactionId: txnId,
      confirmedBy: isPaidImmediate ? req.user._id : null,
      paidAt: isPaidImmediate ? new Date() : null,
    });

    await logAudit(req, 'CANTEEN_ORDER_PLACED', 'CanteenOrder', order._id, {
      token: order.token,
      total: order.total,
      pickupTime: order.pickupTime,
      paymentMethod: method,
      paymentStatus: initialPayStatus,
      transactionId: txnId,
    });

    await alertOrderParticipants({
      customerId: req.user._id,
      actorId: req.user._id,
      title: `New Canteen Order: ${order.token}`,
      message: `${req.user.name} placed order ${order.token} (₹${order.total}) for ${order.pickupTime}.`,
      order,
    });

    res.status(201).json({
      success: true,
      data: { order, payment },
      message: `Order placed! Pickup token: ${order.token}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get current user's own canteen orders with payment records
// @route   GET /api/canteen/orders/mine
// @access  Private (canteen.order)
export const getMyOrders = async (req, res, next) => {
  try {
    const orders = await CanteenOrder.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);

    const orderIds = orders.map((o) => o._id);
    const payments = await Payment.find({ order: { $in: orderIds } });
    const payMap = new Map(payments.map((p) => [p.order.toString(), p]));

    const enriched = orders.map((o) => ({
      ...(typeof o.toObject === 'function' ? o.toObject() : o),
      payment: payMap.get(o._id.toString()) || null,
    }));

    res.json({
      success: true,
      data: enriched,
      message: 'Your canteen orders retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all canteen orders queue (Canteen Staff only; oldest first)
// @route   GET /api/canteen/orders
// @access  Private (canteen.manage)
export const getCanteenOrdersQueue = async (req, res, next) => {
  try {
    const { status } = req.query;
    const query = {};
    if (status && ORDER_STATUSES.includes(status)) {
      query.status = status;
    }

    const orders = await CanteenOrder.find(query)
      .populate('user', 'name email role department')
      .sort({ createdAt: 1 })
      .limit(100);

    const orderIds = orders.map((o) => o._id);
    const payments = await Payment.find({ order: { $in: orderIds } });
    const payMap = new Map(payments.map((p) => [p.order.toString(), p]));

    const enriched = orders.map((o) => ({
      ...(typeof o.toObject === 'function' ? o.toObject() : o),
      payment: payMap.get(o._id.toString()) || null,
    }));

    res.json({
      success: true,
      data: enriched,
      message: 'Canteen orders queue retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Advance canteen order status (Placed -> Accepted -> Preparing -> Ready -> Collected)
// @route   PATCH /api/canteen/orders/:id/status
// @access  Private (canteen.manage)
export const updateOrderStatus = async (req, res, next) => {
  try {
    const { status, remark = '' } = req.body;
    const order = await CanteenOrder.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (!canTransitionOrderStatus(order.status, status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status transition: cannot move order from '${order.status}' to '${status}'`,
      });
    }

    // Large Order Rule: require payment before preparation
    const prepThreshold = getLargeOrderPrepayThreshold();
    const payment = await Payment.findOne({ order: order._id });
    const isPaid = (payment?.status || order.paymentStatus) === 'Paid';

    if (status === 'Preparing' && order.total >= prepThreshold && !isPaid) {
      return res.status(400).json({
        success: false,
        message: `Large order payment required before preparation (orders >= ₹${prepThreshold} must be Paid first).`,
      });
    }

    const previousStatus = order.status;
    order.status = status;
    order.statusHistory.push({
      status,
      by: req.user._id,
      remark: remark || `Status updated to ${status}`,
      at: new Date(),
    });
    await order.save();

    await logAudit(req, 'CANTEEN_ORDER_STATUS_UPDATED', 'CanteenOrder', order._id, {
      token: order.token,
      previousStatus,
      status,
      remark,
    });

    await alertOrderParticipants({
      customerId: order.user,
      actorId: req.user._id,
      title: `Order ${order.token}: ${status}`,
      message:
        status === 'Ready'
          ? `Your canteen order ${order.token} is READY for pickup!`
          : `Order ${order.token} status updated to ${status}.`,
      order,
    });

    res.json({
      success: true,
      data: order,
      message: `Order ${order.token} updated to ${status}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark an order as Paid (Cash confirmed by Counter Staff, or Online confirmation)
// @route   POST /api/canteen/orders/:id/pay
// @access  Private (canteen.order / canteen.manage)
export const markOrderPaid = async (req, res, next) => {
  try {
    const order = await CanteenOrder.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (order.status === 'Cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot pay for a cancelled order' });
    }

    const staffUser = isCanteenStaff(req.user);
    const isOwner = order.user.toString() === req.user._id.toString();
    if (!staffUser && !isOwner) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    const method = req.body.method || order.paymentMethod;
    if (method === 'cash' && !staffUser) {
      return res.status(403).json({
        success: false,
        message: 'Only Counter/Canteen Staff can confirm cash payments',
      });
    }

    const payment = await Payment.findOne({ order: order._id });
    if (!payment) {
      return res.status(404).json({ success: false, message: 'Payment record not found' });
    }
    if (payment.status !== 'Pending') {
      return res.status(400).json({
        success: false,
        message: `Payment is already ${payment.status}`,
      });
    }

    const txnId =
      req.body.transactionId?.trim() ||
      `${method === 'online' ? 'ONL' : 'CSH'}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    payment.method = method;
    payment.status = 'Paid';
    payment.transactionId = txnId;
    payment.confirmedBy = req.user._id;
    payment.paidAt = new Date();
    await payment.save();

    order.paymentMethod = method;
    order.paymentStatus = 'Paid';
    await order.save();

    await logAudit(req, 'CANTEEN_PAYMENT_PAID', 'Payment', payment._id, {
      orderId: order._id,
      token: order.token,
      method,
      amount: payment.amount,
      transactionId: txnId,
      confirmedBy: req.user._id,
    });

    await alertOrderParticipants({
      customerId: order.user,
      actorId: req.user._id,
      title: `Payment Confirmed: ${order.token}`,
      message: `Payment of ₹${payment.amount} (${method}) confirmed for order ${order.token}.`,
      order,
    });

    res.json({
      success: true,
      data: { order, payment },
      message: `Order ${order.token} marked Paid`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Cancel order (restores stock; auto-refunds if already Paid)
// @route   POST /api/canteen/orders/:id/cancel
// @access  Private (owner while Placed/Accepted, or Canteen Staff before Collected)
export const cancelOrder = async (req, res, next) => {
  try {
    const order = await CanteenOrder.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const staffUser = isCanteenStaff(req.user);
    const isOwner = order.user.toString() === req.user._id.toString();
    if (!staffUser && !isOwner) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    if (['Collected', 'Cancelled'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel an order that is already ${order.status}`,
      });
    }

    if (isOwner && !staffUser && !['Placed', 'Accepted'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: 'Customers can only cancel orders before preparation starts',
      });
    }

    const reason = (req.body.reason || 'Cancelled by user').trim();

    // Restore MenuItem stock cleanly
    for (const line of order.items) {
      const menuItem = await MenuItem.findById(line.menuItem);
      if (menuItem) {
        menuItem.stock += line.quantity;
        if (menuItem.stock > 0) menuItem.availability = true;
        await menuItem.save();
      }
    }

    order.status = 'Cancelled';
    order.cancelReason = reason;
    order.statusHistory.push({
      status: 'Cancelled',
      by: req.user._id,
      remark: reason,
      at: new Date(),
    });

    const payment = await Payment.findOne({ order: order._id });
    let refunded = false;
    if (payment && payment.status === 'Paid') {
      payment.status = 'Refunded';
      payment.refundedAt = new Date();
      payment.refundReason = reason;
      await payment.save();
      order.paymentStatus = 'Refunded';
      refunded = true;
    }

    await order.save();

    await logAudit(req, 'CANTEEN_ORDER_CANCELLED', 'CanteenOrder', order._id, {
      token: order.token,
      reason,
      refunded,
      paymentStatus: order.paymentStatus,
    });

    await alertOrderParticipants({
      customerId: order.user,
      actorId: req.user._id,
      title: `Order Cancelled: ${order.token}`,
      message: refunded
        ? `Order ${order.token} was cancelled and ₹${order.total} has been marked Refunded.`
        : `Order ${order.token} was cancelled.`,
      order,
    });

    res.json({
      success: true,
      data: { order, payment, refunded },
      message: refunded
        ? `Order ${order.token} cancelled & payment refunded`
        : `Order ${order.token} cancelled`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Explicitly refund a Paid order (Canteen Staff)
// @route   POST /api/canteen/orders/:id/refund
// @access  Private (canteen.manage)
export const refundOrderPayment = async (req, res, next) => {
  try {
    const order = await CanteenOrder.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const payment = await Payment.findOne({ order: order._id });
    if (!payment || payment.status !== 'Paid') {
      return res.status(400).json({
        success: false,
        message: 'Only Paid orders can be refunded',
      });
    }

    const reason = (req.body.reason || 'Refunded by Canteen Staff').trim();
    payment.status = 'Refunded';
    payment.refundedAt = new Date();
    payment.refundReason = reason;
    await payment.save();

    order.paymentStatus = 'Refunded';
    await order.save();

    await logAudit(req, 'CANTEEN_PAYMENT_REFUNDED', 'Payment', payment._id, {
      orderId: order._id,
      token: order.token,
      amount: payment.amount,
      reason,
    });

    await alertOrderParticipants({
      customerId: order.user,
      actorId: req.user._id,
      title: `Payment Refunded: ${order.token}`,
      message: `₹${payment.amount} for order ${order.token} has been refunded (${reason}).`,
      order,
    });

    res.json({
      success: true,
      data: { order, payment },
      message: `Payment for ${order.token} refunded`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Submit rating and feedback after collecting order
// @route   POST /api/canteen/orders/:id/feedback
// @access  Private (ordering customer after status === 'Collected')
export const submitOrderFeedback = async (req, res, next) => {
  try {
    const { rating, comment = '' } = req.body;
    const order = await CanteenOrder.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Only the ordering customer can rate this order',
      });
    }
    if (order.status !== 'Collected') {
      return res.status(400).json({
        success: false,
        message: 'Ratings can only be submitted after the order is Collected',
      });
    }

    const numRating = Number(rating);
    if (!numRating || numRating < 1 || numRating > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5' });
    }

    order.feedback = {
      rating: numRating,
      comment: String(comment || '').trim(),
      submittedAt: new Date(),
    };
    await order.save();

    await logAudit(req, 'CANTEEN_ORDER_FEEDBACK', 'CanteenOrder', order._id, {
      token: order.token,
      rating: numRating,
    });

    res.json({
      success: true,
      data: order,
      message: 'Thank you for rating your canteen order!',
    });
  } catch (error) {
    next(error);
  }
};
