import express from 'express';
import { body } from 'express-validator';
import {
  createEvent,
  getEvents,
  getEventById,
  updateEvent,
  deleteEvent,
  registerForEvent,
  cancelRegistration,
  getEventRegistrations,
  checkInAttendee,
  getEventQR,
  submitEventFeedback,
  getEventAnalytics,
} from '../controllers/eventController.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { upload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router.get('/analytics/summary', authorizePermission('events.manage'), getEventAnalytics);

router
  .route('/')
  .get(authorizePermission('events.view'), getEvents)
  .post(
    authorizePermission('events.manage'),
    upload.single('poster'),
    [
      body('title').trim().notEmpty().withMessage('Title is required'),
      body('description').trim().notEmpty().withMessage('Description is required'),
      body('category')
        .isIn(['academic', 'cultural', 'sports', 'technical', 'workshop', 'club', 'other'])
        .withMessage('Valid category required'),
      body('venue').trim().notEmpty().withMessage('Venue is required'),
      body('startAt').notEmpty().withMessage('Start time is required'),
      body('endAt').notEmpty().withMessage('End time is required'),
      body('capacity').isInt({ min: 1 }).withMessage('Capacity must be at least 1'),
      body('registrationDeadline').notEmpty().withMessage('Deadline is required'),
      validate,
    ],
    createEvent
  );

router
  .route('/:id')
  .get(authorizePermission('events.view'), getEventById)
  .put(authorizePermission('events.manage'), upload.single('poster'), updateEvent)
  .delete(authorizePermission('events.manage'), deleteEvent);

router
  .route('/:id/register')
  .post(authorizePermission('events.register'), registerForEvent)
  .delete(authorizePermission('events.register'), cancelRegistration);

router.get('/:id/registrations', authorizePermission('events.manage'), getEventRegistrations);
router.post('/:id/checkin', authorizePermission('events.checkin'), checkInAttendee);
router.get('/:id/qr', authorizePermission('events.checkin'), getEventQR);
router.post(
  '/:id/feedback',
  authorizePermission('events.register'),
  [
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'),
    validate,
  ],
  submitEventFeedback
);

export default router;
