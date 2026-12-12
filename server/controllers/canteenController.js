import crypto from 'crypto';
import MenuItem, { MENU_CATEGORIES } from '../models/MenuItem.js';
import CanteenOrder, { ORDER_STATUSES, ORDER_TYPES } from '../models/CanteenOrder.js';
import Payment from '../models/Payment.js';
import Request from '../models/Request.js';
import User from '../models/User.js';
import { isCanteenStaff } from '../../client/src/app/permissions.js';
import { logAudit } from '../middleware/audit.js';
import {
  alertOrderParticipants,
  createCanteenOrderWithPayment,
  ensureDefaultMenuSeeded,
  findCanteenManager,
  generatePickupToken,
  reserveMenuItemsForOrder,
} from '../services/canteenOrderService.js';
import {
  assertNoSensitivePaymentCredentials,
  createQrPaymentIntent,
  verifyCheckoutQrConfirmation,
  verifySandboxPayment,
} from '../services/paymentProviderAdapter.js';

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

// @desc    Get canteen menu items (sold-out stock=0 items hidden from customers)
// @route   GET /api/canteen/menu
// @access  Private (canteen.browse)
export const getMenu = async (req, res, next) => {
  try {
    await ensureDefaultMenuSeeded();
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
    assertNoSensitivePaymentCredentials(req.body);
    const {
      items = [],
      pickupTime,
      method = 'cash',
      payNow = false,
      notes = '',
      transactionId = '',
      provider = 'sandbox',
      providerOrderId = '',
      providerPaymentId = '',
      sandboxSignature = '',
      confirmationSource = '',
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

    // 2. Validate MenuItems availability & stock cleanly before decrementing
    const { resolvedItems, total } = await reserveMenuItemsForOrder(items);

    let verifiedQrMeta = null;
    if (method === 'online' && Boolean(payNow) && providerOrderId) {
      verifiedQrMeta = verifyCheckoutQrConfirmation({
        provider,
        providerOrderId,
        amount: total,
        signature: sandboxSignature,
        providerPaymentId: providerPaymentId || transactionId,
      });
    }

    const { order, payment } = await createCanteenOrderWithPayment({
      customerId: req.user._id,
      actorId: req.user._id,
      resolvedItems,
      total,
      pickupTime,
      method,
      payNow,
      notes,
      transactionId: verifiedQrMeta?.transactionId || transactionId,
      provider: verifiedQrMeta?.provider || (payNow && confirmationSource === 'qr_sandbox' ? provider : 'sandbox'),
      providerOrderId: verifiedQrMeta?.providerOrderId || '',
      providerPaymentId: verifiedQrMeta?.providerPaymentId || '',
      confirmationSource:
        verifiedQrMeta?.confirmationSource || confirmationSource || (payNow ? 'direct' : ''),
      orderType: 'regular',
    });

    await logAudit(req, 'CANTEEN_ORDER_PLACED', 'CanteenOrder', order._id, {
      token: order.token,
      total: order.total,
      pickupTime: order.pickupTime,
      paymentMethod: method,
      paymentStatus: order.paymentStatus,
      confirmationSource: payment.confirmationSource,
      transactionId: payment.transactionId,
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
    const { status, orderType } = req.query;
    const query = {};
    if (status && ORDER_STATUSES.includes(status)) {
      query.status = status;
    }
    if (orderType && ORDER_TYPES.includes(orderType)) {
      query.orderType = orderType;
    }

    const orders = await CanteenOrder.find(query)
      .populate('user', 'name email role department')
      .populate('linkedRequest', 'requestId title status')
      .populate('routedTo', 'name designation')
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
    assertNoSensitivePaymentCredentials(req.body);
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
    payment.confirmationSource = payment.confirmationSource || 'direct';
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

// @desc    Generate a Can Cafe Sandbox QR payment intent for active cart checkout (before Place Order)
// @route   POST /api/canteen/checkout/qr-intent
// @access  Private (canteen.order)
export const createCheckoutQrIntent = async (req, res, next) => {
  try {
    assertNoSensitivePaymentCredentials(req.body);
    const { items = [], provider } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Cart cannot be empty for QR generation' });
    }

    const requestedIds = items.map((i) => i.menuItem).filter(Boolean);
    const menuDocs = await MenuItem.find({ _id: { $in: requestedIds } });
    const menuMap = new Map((menuDocs || []).map((m) => [m._id.toString(), m]));

    let exactTotal = 0;
    for (const line of items) {
      const qty = Math.floor(Number(line.quantity || 0));
      if (qty < 1) {
        return res.status(400).json({ success: false, message: 'Item quantity must be at least 1' });
      }
      const doc = menuMap.get(String(line.menuItem));
      if (!doc || !doc.availability || doc.stock < qty) {
        return res.status(400).json({
          success: false,
          message: `${doc?.name || 'Item'} is unavailable or lacks stock`,
        });
      }
      exactTotal += Number(doc.price) * qty;
    }

    const qrIntent = await createQrPaymentIntent({
      amount: exactTotal,
      referenceTag: 'CANCAFE',
      requestedProvider: provider,
    });

    await logAudit(req, 'CANTEEN_CHECKOUT_QR_CREATED', 'Payment', null, {
      merchantName: qrIntent.merchantName,
      provider: qrIntent.provider,
      providerOrderId: qrIntent.providerOrderId,
      amount: qrIntent.amount,
      mode: qrIntent.mode,
    });

    res.json({
      success: true,
      data: qrIntent,
      message: `${qrIntent.merchantName} sandbox QR generated for ₹${qrIntent.amount}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Verify / trigger Sandbox QR payment confirmation for active cart checkout (before Place Order)
// @route   POST /api/canteen/checkout/qr-confirm
// @access  Private (canteen.order)
export const confirmCheckoutQrPayment = async (req, res, next) => {
  try {
    assertNoSensitivePaymentCredentials(req.body);
    const { provider, providerOrderId, amount, signature, providerPaymentId } = req.body;

    const verified = verifyCheckoutQrConfirmation({
      provider,
      providerOrderId,
      amount,
      signature,
      providerPaymentId,
    });

    await logAudit(req, 'CANTEEN_CHECKOUT_QR_CONFIRMED', 'Payment', null, {
      merchantName: verified.merchantName,
      provider: verified.provider,
      providerOrderId: verified.providerOrderId,
      transactionId: verified.transactionId,
      amount: Number(amount),
      confirmationSource: verified.confirmationSource,
    });

    res.json({
      success: true,
      data: {
        ...verified,
        amount: Number(amount),
        sandboxSignature: signature || '',
      },
      message: `Sandbox QR payment verified for ${verified.merchantName}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Generate an order-specific Sandbox QR payment intent (Razorpay / Cashfree)
// @route   POST /api/canteen/orders/:id/qr-intent
// @access  Private (ordering customer or Canteen staff)
export const createOrderQrIntent = async (req, res, next) => {
  try {
    assertNoSensitivePaymentCredentials(req.body);
    const order = await CanteenOrder.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (order.status === 'Cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot generate QR for a cancelled order' });
    }

    const staffUser = isCanteenStaff(req.user);
    const isOwner = order.user.toString() === req.user._id.toString();
    if (!staffUser && !isOwner) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    const payment = await Payment.findOne({ order: order._id });
    if (!payment) {
      return res.status(404).json({ success: false, message: 'Payment record not found' });
    }
    if (payment.status !== 'Pending') {
      return res.status(400).json({
        success: false,
        message: `QR intent unavailable because payment is already ${payment.status}`,
      });
    }

    const qrIntent = await createQrPaymentIntent({
      order,
      requestedProvider: req.body.provider,
    });

    payment.provider = qrIntent.provider;
    payment.mode = qrIntent.mode;
    payment.providerOrderId = qrIntent.providerOrderId;
    payment.qrExpiresAt = qrIntent.expiresAt;
    await payment.save();

    await logAudit(req, 'CANTEEN_PAYMENT_QR_CREATED', 'Payment', payment._id, {
      orderId: order._id,
      token: order.token,
      provider: qrIntent.provider,
      mode: qrIntent.mode,
      amount: qrIntent.amount,
      providerOrderId: qrIntent.providerOrderId,
    });

    res.json({
      success: true,
      data: { order, payment, qrIntent },
      message: `Sandbox QR generated for ${order.token} (₹${qrIntent.amount})`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Confirm Sandbox QR payment OR manual counter transaction-ID fallback -> Paid
// @route   POST /api/canteen/orders/:id/qr-confirm
// @access  Private (ordering customer in sandbox, or Canteen staff for manual fallback)
export const confirmOrderQrPayment = async (req, res, next) => {
  try {
    assertNoSensitivePaymentCredentials(req.body);
    const order = await CanteenOrder.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (order.status === 'Cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot confirm payment for a cancelled order' });
    }

    const staffUser = isCanteenStaff(req.user);
    const isOwner = order.user.toString() === req.user._id.toString();
    if (!staffUser && !isOwner) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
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

    const verification = verifySandboxPayment({
      payment,
      order,
      providerPaymentId: req.body.providerPaymentId,
      transactionId: req.body.transactionId,
      signature: req.body.signature,
      manualFallback: Boolean(req.body.manualFallback),
      isStaff: staffUser,
    });

    payment.method = req.body.method === 'cash' && verification.confirmationSource === 'manual_counter'
      ? 'cash'
      : 'online';
    payment.status = 'Paid';
    payment.provider = verification.provider;
    payment.providerOrderId = verification.providerOrderId;
    payment.providerPaymentId = verification.providerPaymentId;
    payment.transactionId = verification.transactionId;
    payment.confirmationSource = verification.confirmationSource;
    payment.confirmedBy = req.user._id;
    payment.paidAt = new Date();
    await payment.save();

    order.paymentMethod = payment.method;
    order.paymentStatus = 'Paid';
    order.statusHistory.push({
      status: order.status,
      by: req.user._id,
      remark:
        verification.confirmationSource === 'manual_counter'
          ? `Payment verified via Counter manual transaction ID (${verification.transactionId})`
          : `Sandbox ${verification.provider} QR payment confirmed (${verification.transactionId})`,
      at: new Date(),
    });
    await order.save();

    await logAudit(req, 'CANTEEN_PAYMENT_PAID', 'Payment', payment._id, {
      orderId: order._id,
      token: order.token,
      method: payment.method,
      provider: payment.provider,
      confirmationSource: payment.confirmationSource,
      transactionId: payment.transactionId,
      amount: payment.amount,
    });

    await alertOrderParticipants({
      customerId: order.user,
      extraRecipientIds: [order.routedTo],
      actorId: req.user._id,
      title: `Payment Confirmed: ${order.token}`,
      message: `Payment of ₹${payment.amount} (${payment.provider}) verified for order ${order.token}. Kitchen preparation can begin.`,
      order,
      link: staffUser ? '/canteen/manage' : '/canteen/my-orders',
    });

    res.json({
      success: true,
      data: { order, payment },
      message: `Payment confirmed for ${order.token} — ready for kitchen preparation`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    List approved student events eligible for Bulk Event Catering
// @route   GET /api/canteen/catering/events
// @access  Private (canteen.order or canteen.manage)
export const getApprovedCateringEvents = async (req, res, next) => {
  try {
    const staffUser = isCanteenStaff(req.user);
    const query = {
      type: 'student_event',
      status: { $in: ['approved', 'completed'] },
    };
    if (!staffUser) {
      query.$or = [
        { requester: req.user._id },
        { 'details.facultyCoordinatorId': req.user._id },
        { 'details.facultyCoordinatorId': req.user._id.toString() },
      ];
    }

    const approvedEvents = await Request.find(query)
      .populate('requester', 'name email department role')
      .sort({ updatedAt: -1 })
      .limit(50);

    const requestIds = approvedEvents.map((r) => r._id);
    const linkedOrders =
      requestIds.length > 0
        ? await CanteenOrder.find({
            orderType: 'event_catering',
            linkedRequest: { $in: requestIds },
          }).select('_id token status paymentStatus total linkedRequest eventTitle pickupTime')
        : [];

    res.json({
      success: true,
      data: {
        events: approvedEvents,
        linkedOrders,
      },
      message: 'Approved catering events retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a bulk catering order linked to an approved event request routed to Canteen Manager
// @route   POST /api/canteen/catering/orders
// @access  Private (Event Organizer / Coordinator or Canteen Staff/Manager)
export const placeBulkEventCateringOrder = async (req, res, next) => {
  try {
    assertNoSensitivePaymentCredentials(req.body);
    const {
      linkedRequestId,
      items = [],
      pickupTime,
      method = 'online',
      payNow = false,
      expectedHeadcount = 0,
      notes = '',
      transactionId = '',
    } = req.body;

    if (!linkedRequestId) {
      return res.status(400).json({ success: false, message: 'linkedRequestId is required' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Bulk catering items cannot be empty' });
    }
    if (!['online', 'cash'].includes(method)) {
      return res.status(400).json({ success: false, message: "Payment method must be 'online' or 'cash'" });
    }

    const eventReq = await Request.findById(linkedRequestId);
    if (!eventReq) {
      return res.status(404).json({ success: false, message: 'Linked event request not found' });
    }
    if (eventReq.type !== 'student_event') {
      return res.status(400).json({
        success: false,
        message: 'Bulk event catering orders can only link to student_event requests',
      });
    }
    if (!['approved', 'completed'].includes(eventReq.status)) {
      return res.status(400).json({
        success: false,
        message: `Event request '${eventReq.requestId}' must be approved before placing a bulk catering order`,
      });
    }

    const staffUser = isCanteenStaff(req.user);
    const isRequester = eventReq.requester?.toString() === req.user._id.toString();
    const isCoordinator =
      eventReq.details?.facultyCoordinatorId?.toString() === req.user._id.toString();
    if (!staffUser && !isRequester && !isCoordinator) {
      return res.status(403).json({
        success: false,
        message: 'Only the approved event organizer, coordinator, or Canteen staff can place a bulk catering order for this event',
      });
    }

    const { resolvedItems, total } = await reserveMenuItemsForOrder(items);
    const canteenManager = await findCanteenManager();
    const resolvedPickup =
      (pickupTime && String(pickupTime).trim()) ||
      eventReq.details?.cateringPickupTime ||
      `${eventReq.details?.eventDate || 'Event Day'} ${eventReq.details?.startTime || '12:00'}`.trim();

    const { order, payment } = await createCanteenOrderWithPayment({
      customerId: eventReq.requester || req.user._id,
      actorId: req.user._id,
      resolvedItems,
      total,
      pickupTime: resolvedPickup,
      method,
      payNow,
      notes: notes || `Bulk catering for approved event ${eventReq.requestId}`,
      transactionId,
      orderType: 'event_catering',
      linkedRequest: eventReq._id,
      linkedEvent: eventReq.executionResult?.eventId || null,
      eventTitle: eventReq.title,
      routedTo: canteenManager?._id || null,
      expectedHeadcount: Number(expectedHeadcount || eventReq.details?.capacity || 0),
    });

    await logAudit(req, 'CANTEEN_EVENT_CATERING_CREATED', 'CanteenOrder', order._id, {
      token: order.token,
      linkedRequestId: eventReq._id,
      requestId: eventReq.requestId,
      routedTo: canteenManager?._id || null,
      total: order.total,
    });

    await alertOrderParticipants({
      customerId: order.user,
      extraRecipientIds: [eventReq.details?.facultyCoordinatorId, canteenManager?._id],
      actorId: req.user._id,
      title: `Bulk Event Catering: ${order.token}`,
      message: `Bulk catering order ${order.token} (₹${order.total}) linked to '${eventReq.title}' routed to Canteen Manager.`,
      order,
      link: '/canteen/manage',
    });

    res.status(201).json({
      success: true,
      data: { order, payment },
      message: `Bulk event catering order ${order.token} created and routed to Canteen Manager`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Daily sales split report (cash vs online) for Canteen Manager & Administrative Officer
// @route   GET /api/canteen/reports/daily-sales
// @access  Private (canteen.reports)
export const getDailySalesReport = async (req, res, next) => {
  try {
    const requestedDate = req.query.date
      ? String(req.query.date).slice(0, 10)
      : new Date().toISOString().slice(0, 10);

    const parsedDay = new Date(`${requestedDate}T00:00:00.000Z`);
    if (Number.isNaN(parsedDay.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid date parameter (expected YYYY-MM-DD)' });
    }

    const startOfDay = new Date(parsedDay);
    const endOfDay = new Date(parsedDay);
    endOfDay.setUTCHours(23, 59, 59, 999);

    const [payments, orders] = await Promise.all([
      Payment.find({
        $or: [
          { paidAt: { $gte: startOfDay, $lte: endOfDay } },
          { createdAt: { $gte: startOfDay, $lte: endOfDay } },
        ],
      }),
      CanteenOrder.find({ createdAt: { $gte: startOfDay, $lte: endOfDay } }),
    ]);

    const orderMap = new Map((orders || []).map((o) => [o._id.toString(), o]));

    const inDayWindow = (p) => {
      const refDate = new Date(p.paidAt || p.refundedAt || p.createdAt || Date.now());
      return refDate >= startOfDay && refDate <= endOfDay;
    };

    const makeBucket = () => ({
      paidCount: 0,
      paidAmount: 0,
      refundedCount: 0,
      refundedAmount: 0,
      pendingCount: 0,
      pendingAmount: 0,
      netSales: 0,
    });

    const cash = makeBucket();
    const online = makeBucket();
    const providerBreakdown = {};
    let eventCateringOrderCount = 0;
    let eventCateringSales = 0;

    for (const p of payments || []) {
      if (!inDayWindow(p)) continue;
      const bucket = p.method === 'cash' ? cash : online;
      const amount = Number(p.amount || 0);
      const linkedOrder = orderMap.get(p.order?.toString());
      const isEventOrder = linkedOrder?.orderType === 'event_catering';

      if (p.status === 'Paid') {
        bucket.paidCount += 1;
        bucket.paidAmount += amount;
        bucket.netSales += amount;

        const provKey = p.provider || (p.method === 'cash' ? 'manual' : 'sandbox');
        if (!providerBreakdown[provKey]) {
          providerBreakdown[provKey] = { count: 0, amount: 0 };
        }
        providerBreakdown[provKey].count += 1;
        providerBreakdown[provKey].amount += amount;

        if (isEventOrder) {
          eventCateringOrderCount += 1;
          eventCateringSales += amount;
        }
      } else if (p.status === 'Refunded') {
        bucket.refundedCount += 1;
        bucket.refundedAmount += amount;
      } else {
        bucket.pendingCount += 1;
        bucket.pendingAmount += amount;
      }
    }

    const netRevenue = cash.netSales + online.netSales;
    const totalRefunded = cash.refundedAmount + online.refundedAmount;
    const totalPaidOrders = cash.paidCount + online.paidCount;

    res.json({
      success: true,
      data: {
        date: requestedDate,
        cash,
        online,
        totals: {
          totalPaidOrders,
          grossSales: netRevenue + totalRefunded,
          totalRefunded,
          netRevenue,
          cashSharePercent: netRevenue > 0 ? Math.round((cash.netSales / netRevenue) * 100) : 0,
          onlineSharePercent: netRevenue > 0 ? Math.round((online.netSales / netRevenue) * 100) : 0,
        },
        providerBreakdown,
        eventCatering: {
          orderCount: eventCateringOrderCount,
          netRevenue: eventCateringSales,
        },
      },
      message: `Daily sales breakdown for ${requestedDate}`,
    });
  } catch (error) {
    next(error);
  }
};
