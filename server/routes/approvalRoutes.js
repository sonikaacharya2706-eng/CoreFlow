import express from 'express';
import { body } from 'express-validator';
import {
  getPendingApprovals,
  getApprovalHistory,
  decideStep,
  delegateStep,
  getDelegations,
  createDelegation,
  revokeDelegation,
  getOverdueQueue,
  triggerOverdueEscalations,
} from '../controllers/approvalController.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router.get('/pending', authorizePermission('approvals.view', 'approvals.sector', 'tasks.viewAssigned'), getPendingApprovals);
router.get('/history', authorizePermission('approvals.view', 'approvals.sector', 'tasks.viewAssigned'), getApprovalHistory);
router.get('/overdue', authorizePermission('approvals.view'), getOverdueQueue);

router
  .route('/delegations')
  .get(authorizePermission('approvals.delegate'), getDelegations)
  .post(
    authorizePermission('approvals.delegate'),
    [
      body('delegateId').notEmpty().withMessage('Delegate user ID is required'),
      body('startAt').notEmpty().withMessage('Start date is required'),
      body('endAt').notEmpty().withMessage('End date is required'),
      validate,
    ],
    createDelegation
  );

router.delete('/delegations/:id', authorizePermission('approvals.delegate'), revokeDelegation);

router.post(
  '/escalate-overdue',
  authorizePermission('approvals.escalate'),
  triggerOverdueEscalations
);

router.post(
  '/:stepId/decide',
  authorizePermission('approvals.decide', 'approvals.sector', 'tasks.viewAssigned', 'requests.viewOwn'),
  [
    body('decision').isIn(['approved', 'rejected']).withMessage("Decision must be 'approved' or 'rejected'"),
    validate,
  ],
  decideStep
);

router.post(
  '/:stepId/delegate',
  authorizePermission('approvals.delegate'),
  [body('delegateId').notEmpty().withMessage('Delegate user ID is required'), validate],
  delegateStep
);

export default router;
