import mongoose from 'mongoose';

const policyClauseSchema = new mongoose.Schema(
  {
    clauseId: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true },
    tags: { type: [String], default: [] },
    requestTypes: { type: [String], default: [] },
  },
  { _id: false }
);

const policySchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Policy title is required'],
      trim: true,
    },
    category: {
      type: String,
      trim: true,
      default: 'general',
    },
    document: {
      type: String,
      required: [true, 'Policy document content is required'],
    },
    version: {
      type: String,
      required: [true, 'Policy version is required'],
      trim: true,
      default: '1.0',
    },
    clauses: {
      type: [policyClauseSchema],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

policySchema.index({ category: 1, isActive: 1 });

const Policy = mongoose.model('Policy', policySchema);
export default Policy;
