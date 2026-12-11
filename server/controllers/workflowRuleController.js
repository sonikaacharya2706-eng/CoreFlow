import WorkflowRule from '../models/WorkflowRule.js';
import { DEFAULT_WORKFLOW_RULES } from '../workflows/defaultRules.js';
import { logAudit } from '../middleware/audit.js';

// @desc    Get workflow rules (seeded defaults if collection is empty)
// @route   GET /api/workflow-rules
// @access  Private
export const getWorkflowRules = async (req, res, next) => {
  try {
    let rules = await WorkflowRule.find().sort({ type: 1, priority: 1 });

    if (rules.length === 0) {
      rules = await WorkflowRule.insertMany(DEFAULT_WORKFLOW_RULES);
    }

    res.json({
      success: true,
      data: rules,
      message: 'Workflow rules retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a workflow rule (System Admin)
// @route   POST /api/workflow-rules
// @access  Private (admin.approvalRules)
export const createWorkflowRule = async (req, res, next) => {
  try {
    const { name, type, description, conditions, chain, slaHours, priority, isActive } = req.body;

    if (Array.isArray(chain) && chain.some((s) => s.role === 'admin')) {
      return res.status(400).json({
        success: false,
        message: 'System Admin cannot be placed in an approval chain',
      });
    }

    const rule = await WorkflowRule.create({
      name,
      type,
      description: description || '',
      conditions: conditions || {},
      chain,
      slaHours: slaHours || 48,
      priority: priority ?? 100,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      updatedBy: req.user._id,
    });

    await logAudit(req, 'CREATE_WORKFLOW_RULE', 'WorkflowRule', rule._id, {
      name: rule.name,
      type: rule.type,
    });

    res.status(201).json({
      success: true,
      data: rule,
      message: 'Workflow rule created',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update an editable workflow rule (System Admin)
// @route   PUT /api/workflow-rules/:id
// @access  Private (admin.approvalRules)
export const updateWorkflowRule = async (req, res, next) => {
  try {
    const { chain } = req.body;

    if (Array.isArray(chain) && chain.some((s) => s.role === 'admin')) {
      return res.status(400).json({
        success: false,
        message: 'System Admin cannot be placed in an approval chain',
      });
    }

    const rule = await WorkflowRule.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedBy: req.user._id },
      { new: true, runValidators: true }
    );

    if (!rule) {
      return res.status(404).json({ success: false, message: 'Workflow rule not found' });
    }

    await logAudit(req, 'UPDATE_WORKFLOW_RULE', 'WorkflowRule', rule._id, {
      name: rule.name,
      type: rule.type,
    });

    res.json({
      success: true,
      data: rule,
      message: 'Workflow rule updated',
    });
  } catch (error) {
    next(error);
  }
};
