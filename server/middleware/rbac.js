import {
  hasPermission,
  hasAnyPermission,
  isCommitteeMember,
  ROLES,
  PERMISSIONS,
} from '../../client/src/app/permissions.js';

export { hasPermission, hasAnyPermission, isCommitteeMember, ROLES, PERMISSIONS };

export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: User role '${req.user.role}' is not authorized to access this resource`,
      });
    }

    next();
  };
};

export const authorizePermission = (...permissionKeys) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    if (!hasAnyPermission(req.user, permissionKeys)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: User role '${req.user.role}' lacks permission (${permissionKeys.join(' | ')})`,
      });
    }

    next();
  };
};
