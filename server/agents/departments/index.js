import { normalizeSector } from '../../../client/src/app/permissions.js';
import { runAcademicAgent } from './academicAgent.js';
import { runCanteenAgent } from './canteenAgent.js';
import { runOfficeAgent } from './officeAgent.js';
import { runSecurityAgent } from './securityAgent.js';
import { runPlacementAgent } from './placementAgent.js';
import { runLibraryAgent } from './libraryAgent.js';
import { runHostelAgent } from './hostelAgent.js';
import { runMaintenanceAgent } from './maintenanceAgent.js';

export const DEPARTMENT_AGENTS = {
  education: runAcademicAgent,
  canteen: runCanteenAgent,
  office: runOfficeAgent,
  security: runSecurityAgent,
  placement: runPlacementAgent,
  library: runLibraryAgent,
  hostel: runHostelAgent,
  maintenance: runMaintenanceAgent,
};

const TYPE_TO_SECTOR = {
  student_event: 'education',
  attendance_correction: 'education',
  academic_grievance: 'education',
  student_grievance: 'education',
  room_booking: 'education',
  canteen_complaint: 'canteen',
  certificate_request: 'office',
  general: 'office',
  visitor_entry: 'security',
  lost_item_claim: 'security',
  placement_activity: 'placement',
  library_book: 'library',
  hostel_leave: 'hostel',
  hostel_complaint: 'hostel',
  maintenance: 'maintenance',
};

/**
 * Deterministic identification of the primary target department sector.
 * Dedicated request types (e.g. library_book, hostel_leave) take precedence over
 * the requester's home department unless an explicit sector override is provided.
 */
export const identifyTargetDepartment = ({ type = '', sector = '', department = '' } = {}) => {
  const explicitSector = normalizeSector(sector);
  if (explicitSector && DEPARTMENT_AGENTS[explicitSector]) {
    return explicitSector;
  }

  if (TYPE_TO_SECTOR[type]) {
    return TYPE_TO_SECTOR[type];
  }

  const normalizedDept = normalizeSector(department);
  if (normalizedDept && DEPARTMENT_AGENTS[normalizedDept]) {
    return normalizedDept;
  }

  return 'office';
};

/**
 * Dispatch to the matching department agent under a safe fallback boundary.
 */
export const dispatchDepartmentAgent = async (context = {}, options = {}) => {
  const targetSector = identifyTargetDepartment(context);
  const runner = DEPARTMENT_AGENTS[targetSector] || runOfficeAgent;
  return runner({ ...context, targetSector }, options);
};

export {
  runAcademicAgent,
  runCanteenAgent,
  runOfficeAgent,
  runSecurityAgent,
  runPlacementAgent,
  runLibraryAgent,
  runHostelAgent,
  runMaintenanceAgent,
};
