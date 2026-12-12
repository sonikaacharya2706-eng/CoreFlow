import crypto from 'crypto';
import User from '../models/User.js';
import { generateToken } from '../utils/jwt.js';
import { sendEmail } from '../services/emailService.js';
import { logAudit } from '../middleware/audit.js';
import { OAuth2Client } from '../utils/googleOAuth.js';
import {
  ROLES,
  DEMO_ROLE_PRESETS,
  isDemoSwitcherEmail,
} from '../../client/src/app/permissions.js';

const googleOAuthClient = new OAuth2Client();

const serializeAuthUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  originalRole: user.originalRole || user.role,
  demoRoleSwitched: Boolean(user.demoRoleSwitched),
  designation: user.designation || '',
  reportsTo: user.reportsTo || null,
  committees: user.committees || [],
  emailVerified: Boolean(user.emailVerified),
  department: user.department,
  year: user.year,
  rollNo: user.rollNo,
  phone: user.phone,
  avatar: user.avatar,
  clubs: user.clubs,
  isActive: user.isActive !== false,
});

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
export const register = async (req, res, next) => {
  try {
    const { name, email, password, department, year, rollNo, phone, clubs } = req.body;

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'A user with this email already exists',
      });
    }

    if (rollNo) {
      const existingRollNo = await User.findOne({ rollNo });
      if (existingRollNo) {
        return res.status(409).json({
          success: false,
          message: 'A user with this Roll Number already exists',
        });
      }
    }

    // Public self-registration ALWAYS creates a student (prevent privilege escalation)
    const assignedRole = 'student';

    const user = await User.create({
      name,
      email: email.toLowerCase().trim(),
      password,
      role: assignedRole,
      department: department || '',
      year: year ? Number(year) : null,
      rollNo: rollNo || undefined,
      phone: phone || '',
      clubs: clubs || [],
    });

    const token = generateToken(user._id, user.role);

    await logAudit(req, 'REGISTER', 'User', user._id, { email: user.email, role: user.role });

    res.status(201).json({
      success: true,
      data: {
        token,
        user: serializeAuthUser(user),
      },
      message: 'Registration successful',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Login user & get token
// @route   POST /api/auth/login
// @access  Public
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password',
      });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');

    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Account deactivated. Please contact an administrator.',
      });
    }

    const token = generateToken(user._id, user.role);

    await logAudit(req, 'LOGIN', 'User', user._id, { email: user.email });

    res.json({
      success: true,
      data: {
        token,
        user: serializeAuthUser(user),
      },
      message: 'Login successful',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get public Google OAuth Client ID configuration
// @route   GET /api/auth/google-config
// @access  Public
export const getGoogleConfig = (req, res) => {
  const rawClientId = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const clientId = rawClientId.endsWith('.apps.googleusercontent.com') ? rawClientId : '';
  res.json({
    success: true,
    data: { clientId },
  });
};

// @desc    Google Sign-in verification (accepts ONLY a server-verified Google ID token)
// @route   POST /api/auth/google
// @access  Public
export const googleAuth = async (req, res) => {
  try {
    const rawCredential = req.body.credential || req.body.idToken || req.body.token;

    // Strict validation: Require a Google ID token (credential, idToken, or token) only.
    // Never accept raw typed emails, accessToken bypasses, or unverified client profile fields.
    if (!rawCredential || typeof rawCredential !== 'string' || !rawCredential.trim()) {
      return res.status(400).json({
        success: false,
        message: 'A valid Google ID token (credential) is required',
      });
    }

    const expectedAudience = (
      process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      ''
    ).trim();

    if (!expectedAudience) {
      console.error('Google Auth Error: GOOGLE_CLIENT_ID is not configured on the server.');
      return res.status(503).json({
        success: false,
        message: 'Google Sign-In is not configured on the server',
      });
    }

    let payload;
    try {
      const ticket = await googleOAuthClient.verifyIdToken({
        idToken: rawCredential.trim(),
        audience: expectedAudience,
      });
      payload = ticket.getPayload();
    } catch (verifyError) {
      console.error('Google Auth Error:', verifyError?.message || verifyError);
      const msg = verifyError?.message || 'Invalid or expired Google credential token';
      return res.status(401).json({
        success: false,
        message:
          msg.includes('audience') || msg.includes('jwt audience invalid')
            ? 'Google token audience mismatch'
            : msg.includes('issuer')
            ? 'Invalid Google token issuer'
            : 'Invalid or expired Google credential token',
      });
    }

    if (!payload) {
      console.error('Google Auth Error: Empty token payload returned.');
      return res.status(401).json({
        success: false,
        message: 'Invalid Google credential payload',
      });
    }

    // Check email_verified: Must be verified by Google
    const isVerified = payload.email_verified === true || payload.email_verified === 'true';
    if (!isVerified) {
      console.error('Google Auth Error: Unverified Google email:', payload.email);
      return res.status(401).json({
        success: false,
        message: 'Google email address is not verified',
      });
    }

    const email = payload.email?.toLowerCase().trim();
    const avatar = payload.picture || '';
    const displayName = (payload.name || '').trim() || (email ? email.split('@')[0] : '');

    if (!email) {
      console.error('Google Auth Error: Google token payload missing email claim.');
      return res.status(401).json({
        success: false,
        message: 'Google authentication failed: No verified email in Google token',
      });
    }

    // Case-insensitive lookup for existing user; auto-provision student if first-time Google sign-in
    const escapedEmail = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let user =
      (await User.findOne({ email })) ||
      (await User.findOne({ email: { $regex: new RegExp(`^${escapedEmail}$`, 'i') } }));
    let isNewAccount = false;

    if (!user) {
      isNewAccount = true;
      user = await User.create({
        name: displayName,
        email,
        role: 'student',
        designation: 'Student',
        department: 'ISE',
        sector: 'education',
        section: 'A',
        year: 3,
        authProvider: 'google',
        emailVerified: true,
        avatar,
      });

      await logAudit(req, 'GOOGLE_REGISTER', 'User', user._id, {
        email: user.email,
        role: user.role,
      });
    } else {
      if (!user.isActive) {
        console.error('Google Auth Error: Deactivated account sign-in attempt:', email);
        return res.status(403).json({
          success: false,
          message: 'Account deactivated. Please contact an administrator.',
        });
      }

      let modified = false;
      if (avatar && !user.avatar) {
        user.avatar = avatar;
        modified = true;
      }
      if (!user.emailVerified) {
        user.emailVerified = true;
        modified = true;
      }
      if (modified && typeof user.save === 'function') {
        await user.save();
      }

      await logAudit(req, 'GOOGLE_LOGIN', 'User', user._id, { email: user.email });
    }

    const token = generateToken(user._id, user.role);

    return res.json({
      success: true,
      data: {
        token,
        user: serializeAuthUser(user),
      },
      message: isNewAccount
        ? 'Google sign-in successful. Student account created.'
        : 'Google login successful',
    });
  } catch (err) {
    console.error('Google Auth Error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Google authentication failed due to a server error',
    });
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
export const getMe = async (req, res, next) => {
  try {
    if (req.user?.demoRoleSwitched) {
      return res.json({
        success: true,
        data: serializeAuthUser(req.user),
        message: 'Current profile retrieved (demo role active)',
      });
    }

    const user = await User.findById(req.user._id);
    res.json({
      success: true,
      data: user,
      message: 'Current profile retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Demo-only role switcher strictly gated to sonikaacharya2706@gmail.com
// @route   POST /api/auth/demo-switch-role
// @access  Private (email-gated demo user only)
export const demoSwitchRole = async (req, res, next) => {
  try {
    const switcherEnabled = process.env.DEMO_ROLE_SWITCHER_ENABLED !== 'false';
    if (!switcherEnabled || !isDemoSwitcherEmail(req.user?.email)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Demo role switcher is available only to the authorized demo presenter account.',
      });
    }

    const { role, designation, department, committees } = req.body;
    if (!role || !ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role '${role}'. Allowed roles: ${ROLES.join(', ')}`,
      });
    }

    const preset = DEMO_ROLE_PRESETS[role] || {};
    const nextDesignation =
      typeof designation === 'string' && designation.trim()
        ? designation.trim()
        : preset.designation || role;
    const nextDepartment =
      typeof department === 'string' && department.trim()
        ? department.trim()
        : preset.department || req.user.department || '';
    const nextCommittees = Array.isArray(committees)
      ? committees.map((c) => String(c).trim()).filter(Boolean)
      : Array.isArray(preset.committees)
      ? preset.committees
      : [];

    const token = generateToken(req.user._id, role, {
      activeRole: role,
      demoRoleSwitched: true,
      demoDesignation: nextDesignation,
      demoDepartment: nextDepartment,
      demoCommittees: nextCommittees,
    });

    const baseUser = typeof req.user.toObject === 'function' ? req.user.toObject() : { ...req.user };
    const switchedUser = {
      ...baseUser,
      originalRole: baseUser.originalRole || baseUser.role,
      role,
      designation: nextDesignation,
      department: nextDepartment,
      committees: nextCommittees,
      demoRoleSwitched: true,
    };

    await logAudit(req, 'DEMO_ROLE_SWITCH', 'User', req.user._id, {
      demoSwitch: true,
      email: req.user.email,
      previousRole: req.user.originalRole || req.user.role,
      activeRole: role,
      designation: nextDesignation,
      department: nextDepartment,
    });

    res.json({
      success: true,
      data: {
        token,
        user: serializeAuthUser(switchedUser),
      },
      message: `Demo role switched to ${preset.label || role}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update current user profile
// @route   PUT /api/auth/profile
// @access  Private
export const updateProfile = async (req, res, next) => {
  try {
    const updates = {};
    // Explicitly restrict to safe fields only; role and security credentials cannot be changed here
    const allowed = ['name', 'phone', 'department', 'year', 'clubs', 'avatar'];
    allowed.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    // Enforce that role, designation, reportsTo, committees, email, password, and isActive can never be updated via self-profile
    delete updates.role;
    delete updates.designation;
    delete updates.reportsTo;
    delete updates.committees;
    delete updates.email;
    delete updates.password;
    delete updates.isActive;

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    });

    await logAudit(req, 'UPDATE_PROFILE', 'User', user._id, updates);

    res.json({
      success: true,
      data: user,
      message: 'Profile updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Change password
// @route   PUT /api/auth/change-password
// @access  Private
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long',
      });
    }

    const user = await User.findById(req.user._id).select('+password');
    const isMatch = await user.matchPassword(currentPassword);

    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    user.password = newPassword;
    await user.save();

    await logAudit(req, 'CHANGE_PASSWORD', 'User', user._id);

    res.json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Forgot password
// @route   POST /api/auth/forgot-password
// @access  Public
export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const normalizedEmail = email.toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.json({
        success: true,
        message: 'If an account exists for that email, a password reset link has been sent.',
      });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');

    user.resetToken = hashedToken;
    user.resetTokenExpiry = Date.now() + 60 * 60 * 1000; // 1 hour
    await user.save({ validateBeforeSave: false });

    const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
    const resetUrl = `${clientUrl}/reset-password/${resetToken}`;

    await sendEmail({
      to: user.email,
      subject: 'PeerPulse - Password Reset Request',
      text: `You requested a password reset. Please click or open the link below to reset your password:\n\n${resetUrl}\n\nIf you did not request this, please ignore this email. Token is valid for 1 hour.`,
    });

    res.json({
      success: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reset password using token
// @route   POST /api/auth/reset-password/:token
// @access  Public
export const resetPassword = async (req, res, next) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters',
      });
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const user = await User.findOne({
      resetToken: hashedToken,
      resetTokenExpiry: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Password reset token is invalid or has expired',
      });
    }

    user.password = password;
    user.resetToken = null;
    user.resetTokenExpiry = null;
    await user.save();

    await logAudit(req, 'RESET_PASSWORD', 'User', user._id);

    res.json({
      success: true,
      message: 'Password has been reset successfully. You can now login.',
    });
  } catch (error) {
    next(error);
  }
};
