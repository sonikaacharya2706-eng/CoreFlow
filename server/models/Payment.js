import mongoose from 'mongoose';

export const PAYMENT_METHODS = ['online', 'cash'];
export const PAYMENT_STATUSES = ['Pending', 'Paid', 'Refunded'];
export const PAYMENT_PROVIDERS = ['razorpay', 'cashfree', 'sandbox', 'manual'];
export const CONFIRMATION_SOURCES = ['qr_sandbox', 'manual_counter', 'direct', ''];

const paymentSchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CanteenOrder',
      required: [true, 'Order reference is required'],
      unique: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
    },
    method: {
      type: String,
      enum: PAYMENT_METHODS,
      required: [true, 'Payment method is required'],
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required'],
      min: 0,
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'Pending',
    },
    transactionId: {
      type: String,
      trim: true,
      default: '',
    },
    confirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    refundedAt: {
      type: Date,
      default: null,
    },
    refundReason: {
      type: String,
      trim: true,
      default: '',
    },
    provider: {
      type: String,
      enum: PAYMENT_PROVIDERS,
      default: 'sandbox',
    },
    mode: {
      type: String,
      enum: ['sandbox', 'live'],
      default: 'sandbox',
    },
    providerOrderId: {
      type: String,
      trim: true,
      default: '',
    },
    providerPaymentId: {
      type: String,
      trim: true,
      default: '',
    },
    qrPayload: {
      type: String,
      trim: true,
      default: '',
    },
    qrDataUrl: {
      type: String,
      default: '',
    },
    qrExpiresAt: {
      type: Date,
      default: null,
    },
    confirmationSource: {
      type: String,
      enum: CONFIRMATION_SOURCES,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index({ user: 1, status: 1 });
paymentSchema.index({ paidAt: -1, status: 1, method: 1 });

const Payment = mongoose.model('Payment', paymentSchema);
export default Payment;
