import mongoose from 'mongoose';

const chainStepSchema = new mongoose.Schema(
  {
    order: { type: Number, required: true, min: 1 },
    role: { type: String, required: true, trim: true },
    designation: { type: String, default: '', trim: true },
    department: { type: String, default: '', trim: true },
    label: { type: String, required: true, trim: true },
    committeeSlug: { type: String, default: '', trim: true },
    slaHours: { type: Number, default: 48, min: 1 },
  },
  { _id: false }
);

const workflowRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Rule name is required'],
      trim: true,
    },
    type: {
      type: String,
      required: [true, 'Request type is required'],
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    conditions: {
      minAmount: { type: Number, default: null },
      maxAmount: { type: Number, default: null },
      isSensitive: { type: Boolean, default: null },
      departmentScope: { type: Boolean, default: true },
      sector: { type: String, default: '', trim: true },
      subType: { type: String, default: '', trim: true },
    },
    chain: {
      type: [chainStepSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Approval chain must have at least one step',
      },
    },
    slaHours: {
      type: Number,
      default: 48,
      min: 1,
    },
    priority: {
      type: Number,
      default: 100,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

workflowRuleSchema.index({ type: 1, isActive: 1, priority: 1 });

const WorkflowRule = mongoose.model('WorkflowRule', workflowRuleSchema);
export default WorkflowRule;
