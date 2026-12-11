import mongoose from 'mongoose';
import { DEPARTMENT_SLUGS } from '../../client/src/app/permissions.js';

const departmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Department name is required'],
      trim: true,
    },
    slug: {
      type: String,
      required: [true, 'Department slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      enum: DEPARTMENT_SLUGS,
    },
    sector: {
      type: String,
      required: [true, 'Sector classification is required'],
      lowercase: true,
      trim: true,
    },
    isOperationalSector: {
      type: Boolean,
      default: true,
    },
    head: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    headDesignation: {
      type: String,
      trim: true,
      default: '',
    },
    coordinator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    coordinatorDesignation: {
      type: String,
      trim: true,
      default: '',
    },
    subDepartments: {
      type: [String],
      default: [],
    },
    purchaseLimit: {
      type: Number,
      default: 25000,
      min: 0,
    },
    description: {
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

departmentSchema.index({ sector: 1, isActive: 1 });

const Department = mongoose.model('Department', departmentSchema);
export default Department;
