import express from 'express';
import { body } from 'express-validator';
import {
  getCoordinators,
  previewChain,
  analyzeRequest,
  createRequest,
  getRequests,
  getRequestById,
} from '../controllers/requestController.js';
import { REQUEST_TYPES } from '../models/Request.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission, attachHierarchyScope } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router.get('/coordinators', authorizePermission('requests.submit'), getCoordinators);
router.get('/preview-chain', authorizePermission('requests.submit'), previewChain);
router.post('/analyze', authorizePermission('requests.submit'), analyzeRequest);

router
  .route('/')
  .get(
    authorizePermission('requests.viewOwn', 'approvals.view', 'approvals.sector'),
    attachHierarchyScope,
    getRequests
  )
  .post(
    authorizePermission('requests.submit'),
    [
      body('type')
        .optional({ values: 'falsy' })
        .isIn([...REQUEST_TYPES, 'auto'])
        .withMessage('Valid request type is required'),
      body().custom((value) => {
        if (!value?.title?.trim() && !value?.rawText?.trim()) {
          throw new Error('Request title or rawText description is required');
        }
        return true;
      }),
      validate,
    ],
    createRequest
  );

router.get(
  '/:id',
  authorizePermission('requests.viewOwn', 'approvals.view', 'approvals.sector', 'tasks.viewAssigned'),
  attachHierarchyScope,
  getRequestById
);

export default router;
