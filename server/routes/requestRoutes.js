import express from 'express';
import { body } from 'express-validator';
import {
  getCoordinators,
  previewChain,
  createRequest,
  getRequests,
  getRequestById,
} from '../controllers/requestController.js';
import { REQUEST_TYPES } from '../models/Request.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router.get('/coordinators', authorizePermission('requests.submit'), getCoordinators);
router.get('/preview-chain', authorizePermission('requests.submit'), previewChain);

router
  .route('/')
  .get(authorizePermission('requests.viewOwn', 'approvals.view'), getRequests)
  .post(
    authorizePermission('requests.submit'),
    [
      body('type').isIn(REQUEST_TYPES).withMessage('Valid request type is required'),
      body('title').trim().notEmpty().withMessage('Request title is required'),
      validate,
    ],
    createRequest
  );

router.get('/:id', authorizePermission('requests.viewOwn', 'approvals.view', 'tasks.viewAssigned'), getRequestById);

export default router;
