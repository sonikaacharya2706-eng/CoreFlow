import {
  hasPermission,
  hasAnyPermission,
  isCommitteeMember,
  isMentorUser,
  isDepartmentHeadUser,
  normalizeSector,
  canMentorAccessStudent,
  ROLES,
  PERMISSIONS,
} from '../../client/src/app/permissions.js';

export {
  hasPermission,
  hasAnyPermission,
  isCommitteeMember,
  isMentorUser,
  isDepartmentHeadUser,
  normalizeSector,
  canMentorAccessStudent,
  ROLES,
  PERMISSIONS,
};

/**
 * Derive deterministic row/record scope metadata from req.user.
 * - Students: own records only (`scopeType: 'self'`)
 * - CA / TG mentors: own records + assignedStudents / assignedClass (`scopeType: 'mentees'`)
 * - Department / Sector Heads (HOD, TPO, Chief Warden, etc.): department/sector queue (`scopeType: 'department'`)
 * - Principal / Dean: institution/area non-sensitive (`scopeType: 'institution'`)
 * - System Admin: accounts & logs only, zero grievance/request visibility (`scopeType: 'none'`)
 */
export const computeHierarchyScope = (user) => {
  if (!user || !user.role) {
    return { scopeType: 'none', sector: '', assignedStudents: [], assignedClass: '' };
  }

  const sector = normalizeSector(user.sector || user.department);
  const assignedStudents = Array.isArray(user.assignedStudents)
    ? user.assignedStudents.map((id) => id.toString())
    : [];
  const assignedClass = user.assignedClass || '';

  if (user.role === 'admin') {
    return {
      scopeType: 'none',
      sector,
      assignedStudents: [],
      assignedClass: '',
      isMentor: false,
      isDepartmentHead: false,
    };
  }

  if (user.role === 'student') {
    return {
      scopeType: 'self',
      sector,
      assignedStudents: [],
      assignedClass: '',
      isMentor: false,
      isDepartmentHead: false,
    };
  }

  const isMentor = isMentorUser(user);
  const isDepartmentHead = isDepartmentHeadUser(user);

  if (isDepartmentHead) {
    return {
      scopeType: 'department',
      sector,
      department: user.department || '',
      assignedStudents,
      assignedClass,
      isMentor,
      isDepartmentHead: true,
    };
  }

  if (['principal', 'dean'].includes(user.role)) {
    return {
      scopeType: 'institution',
      sector,
      department: user.department || '',
      assignedStudents,
      assignedClass,
      isMentor,
      isDepartmentHead: false,
    };
  }

  if (isMentor) {
    return {
      scopeType: 'mentees',
      sector,
      department: user.department || '',
      assignedStudents,
      assignedClass,
      isMentor: true,
      isDepartmentHead: false,
    };
  }

  return {
    scopeType: 'assigned_only',
    sector,
    department: user.department || '',
    assignedStudents,
    assignedClass,
    isMentor: false,
    isDepartmentHead: false,
  };
};

export const attachHierarchyScope = (req, res, next) => {
  if (req.user) {
    req.hierarchyScope = computeHierarchyScope(req.user);
  }
  next();
};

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
