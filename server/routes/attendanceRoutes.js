import express from 'express';
import { body } from 'express-validator';
import {
  startSession,
  endSession,
  getActiveSession,
  getSessionQR,
  getSessionLive,
  markAttendance,
  manualAttendance,
  getMySummary,
  getAttendanceReport,
} from '../controllers/attendanceController.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

// Faculty / HOD session management
router.get('/sessions/active', authorizePermission('attendance.take'), getActiveSession);

router.post(
  '/sessions',
  authorizePermission('attendance.take'),
  [
    body('subject').trim().notEmpty().withMessage('Subject is required'),
    body('department').trim().notEmpty().withMessage('Department is required'),
    body('year').isInt({ min: 1, max: 4 }).withMessage('Year must be between 1 and 4'),
    body('section').trim().notEmpty().withMessage('Section is required'),
    body('classroom').notEmpty().withMessage('Classroom ID is required'),
    validate,
  ],
  startSession
);

router.patch('/sessions/:id/end', authorizePermission('attendance.take'), endSession);
router.get('/sessions/:id/qr', authorizePermission('attendance.take'), getSessionQR);
router.get('/sessions/:id/live', authorizePermission('attendance.take'), getSessionLive);

// Student marking
router.post(
  '/mark',
  authorizePermission('attendance.scan'),
  [
    body('sid').notEmpty().withMessage('Session ID is required'),
    body('token').notEmpty().withMessage('QR Token is required'),
    validate,
  ],
  markAttendance
);

// Manual attendance adjustment
router.post(
  '/manual',
  authorizePermission('attendance.take'),
  [
    body('sessionId').notEmpty().withMessage('Session ID is required'),
    body('studentId').notEmpty().withMessage('Student ID is required'),
    validate,
  ],
  manualAttendance
);

// Summaries & Reports
router.get('/my-summary', authorizePermission('attendance.viewOwn'), getMySummary);
router.get('/report', authorizePermission('attendance.reports'), getAttendanceReport);

export default router;
