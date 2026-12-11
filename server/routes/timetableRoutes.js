import express from 'express';
import { body } from 'express-validator';
import {
  getTimetables,
  getMyTimetable,
  createTimetableEntry,
  updateTimetableEntry,
  deleteTimetableEntry,
} from '../controllers/timetableController.js';
import {
  uploadTimetableImage,
  getTimetableImages,
  deleteTimetableImage,
} from '../controllers/timetableImageController.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { upload } from '../middleware/upload.js';

const router = express.Router();

router.use(protect);

// Timetable Image Sheet upload & view routes
router.post(
  '/images',
  authorizePermission('timetable.manage'),
  upload.single('image'),
  uploadTimetableImage
);
router.get(
  '/images',
  authorizePermission('timetable.view'),
  getTimetableImages
);
router.delete(
  '/images/:id',
  authorizePermission('timetable.manage'),
  deleteTimetableImage
);

router.get('/my', authorizePermission('timetable.mySchedule'), getMyTimetable);

router
  .route('/')
  .get(authorizePermission('timetable.view'), getTimetables)
  .post(
    authorizePermission('timetable.manage'),
    [
      body('classroom').notEmpty().withMessage('Classroom ID is required'),
      body('subject').trim().notEmpty().withMessage('Subject is required'),
      body('department').trim().notEmpty().withMessage('Department is required'),
      body('year').isInt({ min: 1, max: 4 }).withMessage('Year must be between 1 and 4'),
      body('section').trim().notEmpty().withMessage('Section is required'),
      body('dayOfWeek').isInt({ min: 0, max: 6 }).withMessage('Day of week must be 0-6'),
      body('startTime').matches(/^([01]\d|2[0-3]):([0-5]\d)$/).withMessage('Start time format must be HH:mm'),
      body('endTime').matches(/^([01]\d|2[0-3]):([0-5]\d)$/).withMessage('End time format must be HH:mm'),
      validate,
    ],
    createTimetableEntry
  );

router
  .route('/:id')
  .put(authorizePermission('timetable.manage'), updateTimetableEntry)
  .delete(authorizePermission('timetable.manage'), deleteTimetableEntry);

export default router;
