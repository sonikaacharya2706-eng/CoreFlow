import mongoose from 'mongoose';

const approvalStepSchema = new mongoose.Schema(
  {
    request: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Request',
      required: true,
    },
    approver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    originalApprover: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approverRole: {
      type: String,
      required: true,
      trim: true,
    },
    stepLabel: {
      type: String,
      default: '',
      trim: true,
    },
    order: {
      type: Number,
      required: true,
      min: 1,
    },
    decision: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'delegated', 'skipped', 'escalated'],
      default: 'pending',
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    decidedAt: {
      type: Date,
      default: null,
    },
    deadline: {
      type: Date,
      default: null,
    },
    escalated: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

approvalStepSchema.index({ request: 1, order: 1 }, { unique: true });
approvalStepSchema.index({ approver: 1, decision: 1 });
approvalStepSchema.index({ decision: 1, deadline: 1 });

const ApprovalStep = mongoose.model('ApprovalStep', approvalStepSchema);
export default ApprovalStep;
