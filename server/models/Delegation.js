import mongoose from 'mongoose';

const delegationSchema = new mongoose.Schema(
  {
    delegator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Delegator is required'],
    },
    delegate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Delegate is required'],
    },
    role: {
      type: String,
      trim: true,
      default: '',
    },
    startAt: {
      type: Date,
      required: [true, 'Start time is required'],
    },
    endAt: {
      type: Date,
      required: [true, 'End time is required'],
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

delegationSchema.index({ delegator: 1, isActive: 1, startAt: 1, endAt: 1 });
delegationSchema.index({ delegate: 1, isActive: 1 });

const Delegation = mongoose.model('Delegation', delegationSchema);
export default Delegation;
