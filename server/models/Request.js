import mongoose from 'mongoose';

export const REQUEST_TYPES = [
  'student_event',
  'purchase',
  'academic_grievance',
  'sensitive_grievance',
  'maintenance',
  'lost_item_claim',
  'room_booking',
  'general',
];

export const REQUEST_STATUSES = [
  'draft',
  'submitted',
  'in_review',
  'approved',
  'rejected',
  'escalated',
  'completed',
  'cancelled',
];

const requestSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    type: {
      type: String,
      enum: REQUEST_TYPES,
      required: [true, 'Request type is required'],
    },
    title: {
      type: String,
      required: [true, 'Request title is required'],
      trim: true,
      maxlength: 200,
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Requester is required'],
    },
    department: {
      type: String,
      trim: true,
      default: '',
    },
    amount: {
      type: Number,
      min: 0,
      default: 0,
    },
    isSensitive: {
      type: Boolean,
      default: false,
    },
    risk: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'low',
    },
    status: {
      type: String,
      enum: REQUEST_STATUSES,
      default: 'submitted',
    },
    currentStepOrder: {
      type: Number,
      default: 1,
    },
    assignedCommittee: {
      type: String,
      trim: true,
      default: '',
    },
    deadline: {
      type: Date,
      default: null,
    },
    escalated: {
      type: Boolean,
      default: false,
    },
    citedClause: {
      type: String,
      default: '',
    },
    agentSuggestion: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    ruleSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    executionResult: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

requestSchema.index({ requester: 1, createdAt: -1 });
requestSchema.index({ status: 1, type: 1 });
requestSchema.index({ department: 1, status: 1 });

const Request = mongoose.model('Request', requestSchema);
export default Request;
