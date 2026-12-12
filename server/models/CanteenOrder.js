import mongoose from 'mongoose';

export const ORDER_TYPES = ['regular', 'event_catering'];

export const ORDER_STATUSES = [
  'Placed',
  'Accepted',
  'Preparing',
  'Ready',
  'Collected',
  'Cancelled',
];

const orderItemSchema = new mongoose.Schema(
  {
    menuItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      required: true,
    },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    subtotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const canteenOrderSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Ordering customer is required'],
    },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    total: {
      type: Number,
      required: [true, 'Order total is required'],
      min: 0,
    },
    pickupTime: {
      type: String,
      required: [true, 'Pickup time slot is required'],
      trim: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'Placed',
    },
    paymentMethod: {
      type: String,
      enum: ['online', 'cash'],
      default: 'cash',
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid', 'Refunded'],
      default: 'Pending',
    },
    cancelReason: {
      type: String,
      default: '',
      trim: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    orderType: {
      type: String,
      enum: ORDER_TYPES,
      default: 'regular',
    },
    linkedRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Request',
      default: null,
    },
    linkedEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      default: null,
    },
    eventTitle: {
      type: String,
      trim: true,
      default: '',
    },
    routedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    expectedHeadcount: {
      type: Number,
      min: 0,
      default: 0,
    },
    feedback: {
      rating: { type: Number, min: 1, max: 5, default: null },
      comment: { type: String, default: '', trim: true },
      submittedAt: { type: Date, default: null },
    },
    statusHistory: [
      {
        status: { type: String, required: true },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        remark: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

canteenOrderSchema.index({ user: 1, createdAt: -1 });
canteenOrderSchema.index({ status: 1, createdAt: 1 });
canteenOrderSchema.index({ orderType: 1, createdAt: -1 });
canteenOrderSchema.index({ linkedRequest: 1 });

const CanteenOrder = mongoose.model('CanteenOrder', canteenOrderSchema);
export default CanteenOrder;
