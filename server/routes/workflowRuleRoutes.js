import express from 'express';
import { body } from 'express-validator';
import {
  getWorkflowRules,
  createWorkflowRule,
  updateWorkflowRule,
} from '../controllers/workflowRuleController.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router
  .route('/')
  .get(getWorkflowRules)
  .post(
    authorizePermission('admin.approvalRules'),
    [
      body('name').trim().notEmpty().withMessage('Rule name is required'),
      body('type').trim().notEmpty().withMessage('Request type is required'),
      body('chain').isArray({ min: 1 }).withMessage('Chain must have at least one step'),
      validate,
    ],
    createWorkflowRule
  );

router.put('/:id', authorizePermission('admin.approvalRules'), updateWorkflowRule);

export default router;
