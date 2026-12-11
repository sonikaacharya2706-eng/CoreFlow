import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLES } from '../../client/src/app/permissions.js';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [
        function () {
          return this.authProvider !== 'google';
        },
        'Password is required',
      ],
      minlength: 8,
      select: false,
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    role: {
      type: String,
      enum: ROLES,
      required: [true, 'Role is required'],
    },
    designation: {
      type: String,
      trim: true,
      default: '',
    },
    reportsTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    committees: {
      type: [String],
      default: [],
    },
    department: {
      type: String,
      trim: true,
      default: '',
    },
    sector: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    assignedClass: {
      type: String,
      trim: true,
      default: '',
    },
    section: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    assignedStudents: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    year: {
      type: Number,
      min: 1,
      max: 4,
      default: null,
    },
    rollNo: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    avatar: {
      type: String,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    resetToken: {
      type: String,
      default: null,
    },
    resetTokenExpiry: {
      type: Date,
      default: null,
    },
    clubs: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password) return false;
  return bcrypt.compare(enteredPassword, this.password);
};

const User = mongoose.model('User', userSchema);
export default User;
