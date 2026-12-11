import express from 'express';
import { body } from 'express-validator';
import {
  getClassrooms,
  createClassroom,
  updateClassroom,
  deleteClassroom,
  getClassroomStatus,
} from '../controllers/classroomController.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router.get('/status', authorizePermission('rooms.statusBoard'), getClassroomStatus);

router
  .route('/')
  .get(authorizePermission('rooms.statusBoard', 'rooms.freeFinder', 'rooms.manageClassrooms'), getClassrooms)
  .post(
    authorizePermission('rooms.manageClassrooms'),
    [
      body('roomNo').trim().notEmpty().withMessage('Room number is required'),
      body('building').trim().notEmpty().withMessage('Building name is required'),
      body('floor').isNumeric().withMessage('Floor must be a number'),
      body('capacity').isInt({ min: 1 }).withMessage('Capacity must be at least 1'),
      body('type').isIn(['lecture', 'lab', 'seminar']).withMessage('Invalid room type'),
      validate,
    ],
    createClassroom
  );

router
  .route('/:id')
  .put(authorizePermission('rooms.manageClassrooms'), updateClassroom)
  .delete(authorizePermission('rooms.manageClassrooms'), deleteClassroom);

export default router;
