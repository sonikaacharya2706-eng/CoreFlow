import express from 'express';
import { body } from 'express-validator';
import {
  registerVisitor,
  getVisitors,
  scanVisitorPass,
  getOnCampusVisitors,
  getVisitorPassQR,
} from '../controllers/visitorController.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router
  .route('/')
  .get(authorizePermission('visitors.viewOwn', 'visitors.onCampus'), getVisitors)
  .post(
    authorizePermission('visitors.invite'),
    [
      body('name').trim().notEmpty().withMessage('Visitor name is required'),
      body('phone').trim().notEmpty().withMessage('Phone number is required'),
      body('purpose').trim().notEmpty().withMessage('Purpose of visit is required'),
      body('personToMeet').notEmpty().withMessage('Host person reference is required'),
      validate,
    ],
    registerVisitor
  );

router.post(
  '/scan',
  authorizePermission('visitors.scan'),
  [body('passCode').trim().notEmpty().withMessage('Passcode is required'), validate],
  scanVisitorPass
);

router.get('/on-campus', authorizePermission('visitors.onCampus'), getOnCampusVisitors);
router.get('/:id/pass', authorizePermission('visitors.viewOwn', 'visitors.onCampus'), getVisitorPassQR);

export default router;
