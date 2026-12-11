import User from '../models/User.js';
import { verifyToken } from '../utils/jwt.js';
import {
  ROLES,
  DEMO_ROLE_PRESETS,
  isDemoSwitcherEmail,
} from '../../client/src/app/permissions.js';

export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route, token missing',
    });
  }

  try {
    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id).select('-password');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'The user belonging to this token no longer exists',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact administrator.',
      });
    }

    // Demo-only role switcher session override: strictly gated to authorized demo email
    if (decoded.demoRoleSwitched && decoded.activeRole) {
      const switcherEnabled = process.env.DEMO_ROLE_SWITCHER_ENABLED !== 'false';
      if (!switcherEnabled || !isDemoSwitcherEmail(user.email)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Demo role switching is restricted to authorized demo accounts.',
        });
      }

      if (!ROLES.includes(decoded.activeRole)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid active demo role in session token',
        });
      }

      const baseUser = typeof user.toObject === 'function' ? user.toObject() : { ...user };
      const preset = DEMO_ROLE_PRESETS[decoded.activeRole] || {};

      req.user = {
        ...baseUser,
        originalRole: baseUser.role,
        role: decoded.activeRole,
        designation: decoded.demoDesignation || preset.designation || baseUser.designation,
        department: decoded.demoDepartment || preset.department || baseUser.department,
        committees: Array.isArray(decoded.demoCommittees)
          ? decoded.demoCommittees
          : preset.committees || baseUser.committees || [],
        demoRoleSwitched: true,
      };
      return next();
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
    });
  }
};
