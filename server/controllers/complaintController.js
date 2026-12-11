import mongoose from 'mongoose';
import Complaint from '../models/Complaint.js';
import User from '../models/User.js';
import Request from '../models/Request.js';
import { logAudit } from '../middleware/audit.js';
import { notify } from '../services/notificationService.js';
import { emitToUsers } from '../services/socket.js';
import { calculateSlaDueAt } from '../services/slaCron.js';
import { saveFilesToDB } from '../middleware/upload.js';
import { orchestrateRequestSubmission } from '../agents/orchestrator.js';

// Status transition order
const STATUS_ORDER = ['submitted', 'assigned', 'in_progress', 'resolved', 'closed'];

// Helper to generate Ticket ID "CMP-YYYY-0001"
const generateTicketId = async () => {
  const year = new Date().getFullYear();
  const prefix = `CMP-${year}-`;
  const latestComplaint = await Complaint.findOne({
    ticketId: { $regex: `^${prefix}` },
  }).sort({ ticketId: -1 });

  let seq = 1;
  if (latestComplaint && latestComplaint.ticketId) {
    const parts = latestComplaint.ticketId.split('-');
    const lastNum = parseInt(parts[2], 10);
    if (!isNaN(lastNum)) seq = lastNum + 1;
  }

  return `${prefix}${String(seq).padStart(4, '0')}`;
};

// @desc    Raise a new complaint
// @route   POST /api/complaints
// @access  Private (student, faculty, admin)
export const createComplaint = async (req, res, next) => {
  try {
    const { category, building, room, description, priority = 'medium' } = req.body;

    const ticketId = await generateTicketId();
    const images = await saveFilesToDB(req.files, req.user._id, 'complaint');
    const slaDueAt = calculateSlaDueAt(priority);

    const initialTimeline = [
      {
        status: 'submitted',
        by: req.user._id,
        remark: 'Complaint ticket created by user',
        at: new Date(),
        images,
      },
    ];

    const complaint = await Complaint.create({
      ticketId,
      raisedBy: req.user._id,
      category,
      building,
      room,
      description,
      priority,
      images,
      status: 'submitted',
      slaDueAt,
      timeline: initialTimeline,
    });

    const populated = await Complaint.findById(complaint._id)
      .populate('raisedBy', 'name email phone department')
      .populate('timeline.by', 'name role');

    await logAudit(req, 'RAISE_COMPLAINT', 'Complaint', complaint._id, {
      ticketId,
      category,
      priority,
    });

    // Notify Office coordinators
    const officeStaff = await User.find({ role: 'office', isActive: true }).select('_id');
    const officeIds = officeStaff.map((o) => o._id);
    await notify(officeIds, {
      title: `New Maintenance Ticket: ${ticketId}`,
      message: `${req.user.name} reported a ${priority} priority ${category} issue in ${building} ${room}`,
      type: 'complaint',
      link: `/m4/complaints/${complaint._id}`,
    });

    // Link ticket onto unified Maintenance request flow (Office -> Maintenance -> Requester confirm)
    if (Boolean(mongoose.connection?.readyState === 1 && mongoose.connection?.db) || Request.create?.mock) {
      try {
        const linkedReq = await Request.create({
          requestId: `REQ-${ticketId}`,
          type: 'maintenance',
          title: `[${ticketId}] ${category} issue in ${building} ${room}`,
          details: {
            complaintId: complaint._id,
            ticketId,
            category,
            location: `${building} ${room}`.trim(),
            description,
          },
          requester: req.user._id,
          department: req.user.department || '',
          risk: priority,
          status: 'submitted',
        });
        await orchestrateRequestSubmission({
          requestDoc: linkedReq,
          requester: req.user,
          rawText: description,
          userSelectedType: 'maintenance',
        });
      } catch (linkErr) {
        console.error('[Maintenance Request Link Warning]:', linkErr.message);
      }
    }

    emitToUsers([req.user._id, ...officeIds], 'complaint:updated', {
      ticketId,
      status: 'submitted',
    });

    res.status(201).json({
      success: true,
      data: populated,
      message: `Complaint ticket ${ticketId} raised successfully`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get complaints (role-filtered)
// @route   GET /api/complaints
// @access  Private
export const getComplaints = async (req, res, next) => {
  try {
    const { status, category, priority, page = 1, limit = 20 } = req.query;
    const query = {};

    // Role Filtering:
    // System Admin: no access to complaint/grievance content
    // Maintenance / Tech staff: only complaints assigned to them
    // Office / HOD / Dean / Principal: oversight queue (or own)
    // All other requesters (Student, Faculty, Security, etc.): own complaints only
    if (req.user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: System Admin cannot access complaint or grievance content',
      });
    } else if (['maintenance', 'tech_staff'].includes(req.user.role)) {
      query.assignedTo = req.user._id;
    } else if (!['office', 'hod', 'dean', 'principal'].includes(req.user.role)) {
      query.raisedBy = req.user._id;
    }

    if (status) query.status = status;
    if (category) query.category = category;
    if (priority) query.priority = priority;

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.max(1, parseInt(limit, 10));
    const skip = (pageNum - 1) * limitNum;

    const [complaints, total] = await Promise.all([
      Complaint.find(query)
        .populate('raisedBy', 'name email department phone')
        .populate('assignedTo', 'name email phone')
        .populate('timeline.by', 'name role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Complaint.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: complaints,
      meta: {
        total,
        page: pageNum,
        pages: Math.ceil(total / limitNum),
      },
      message: 'Complaints retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single complaint detail with full timeline
// @route   GET /api/complaints/:id
// @access  Private
export const getComplaintById = async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id)
      .populate('raisedBy', 'name email department phone')
      .populate('assignedTo', 'name email phone')
      .populate('timeline.by', 'name role');

    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found' });
    }

    if (req.user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: System Admin cannot access complaint or grievance content',
      });
    }

    const isRaisedByMe = complaint.raisedBy?._id.toString() === req.user._id.toString();
    const isAssignedToMe = complaint.assignedTo?._id.toString() === req.user._id.toString();
    const isOversightRole = ['office', 'hod', 'dean', 'principal'].includes(req.user.role);

    if (!isRaisedByMe && !isAssignedToMe && !isOversightRole) {
      return res.status(403).json({ success: false, message: 'Access denied to this ticket' });
    }

    res.json({
      success: true,
      data: complaint,
      message: 'Complaint retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Admin assigns complaint to maintenance staff
// @route   PATCH /api/complaints/:id/assign
// @access  Private (admin)
export const assignComplaint = async (req, res, next) => {
  try {
    const { assignedTo, remark } = req.body;
    const staff = await User.findById(assignedTo);
    if (!staff || !['maintenance', 'tech_staff'].includes(staff.role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid staff assignment: must be an active maintenance or technical staff user',
      });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found' });
    }

    complaint.assignedTo = staff._id;
    complaint.status = 'assigned';
    complaint.timeline.push({
      status: 'assigned',
      by: req.user._id,
      remark: remark || `Ticket assigned to maintenance technician ${staff.name}`,
      at: new Date(),
    });

    await complaint.save();

    await logAudit(req, 'ASSIGN_COMPLAINT', 'Complaint', complaint._id, {
      ticketId: complaint.ticketId,
      assignedTo: staff._id,
    });

    // Notify maintenance technician
    await notify(staff._id, {
      title: `Task Assigned: ${complaint.ticketId}`,
      message: `You have been assigned ${complaint.priority} priority complaint in ${complaint.building} ${complaint.room}`,
      type: 'complaint',
      link: `/m4/complaints/${complaint._id}`,
      sendEmailAlert: true,
    });

    // Notify complainant
    await notify(complaint.raisedBy, {
      title: `Complaint Assigned: ${complaint.ticketId}`,
      message: `Your complaint has been assigned to technician ${staff.name}`,
      type: 'complaint',
      link: `/m4/complaints/${complaint._id}`,
    });

    // Notify complainant & assigned technician only
    emitToUsers([complaint.raisedBy, staff._id, req.user._id], 'complaint:updated', {
      ticketId: complaint.ticketId,
      status: 'assigned',
    });

    const populated = await Complaint.findById(complaint._id)
      .populate('raisedBy', 'name email')
      .populate('assignedTo', 'name email')
      .populate('timeline.by', 'name role');

    res.json({
      success: true,
      data: populated,
      message: `Ticket ${complaint.ticketId} assigned to ${staff.name}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update complaint status forward (Algorithm H)
// @route   PATCH /api/complaints/:id/status
// @access  Private (maintenance, admin)
export const updateComplaintStatus = async (req, res, next) => {
  try {
    const { status, remark } = req.body;
    const afterImages = await saveFilesToDB(req.files, req.user._id, 'complaint');

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found' });
    }

    // Role check: maintenance and tech_staff can only update their assigned tickets
    if (
      ['maintenance', 'tech_staff'].includes(req.user.role) &&
      complaint.assignedTo?.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({ success: false, message: 'You are not assigned to this ticket' });
    }

    // Algorithm H: Status transitions only forward: submitted -> assigned -> in_progress -> resolved -> closed
    // Closed only by office or complainant submitting feedback
    const currentIndex = STATUS_ORDER.indexOf(complaint.status);
    const targetIndex = STATUS_ORDER.indexOf(status);

    if (targetIndex <= currentIndex) {
      return res.status(400).json({
        success: false,
        message: `Invalid transition: Status can only advance forward (${complaint.status} -> ${status} is disallowed)`,
      });
    }

    if (status === 'closed' && req.user.role !== 'office') {
      return res.status(403).json({
        success: false,
        message: 'Tickets can only be closed by Office staff or by complainant submitting feedback',
      });
    }

    complaint.status = status;
    complaint.timeline.push({
      status,
      by: req.user._id,
      remark: remark || `Status advanced to ${status}`,
      at: new Date(),
      images: afterImages,
    });

    await complaint.save();

    await logAudit(req, `COMPLAINT_STATUS_${status.toUpperCase()}`, 'Complaint', complaint._id, {
      ticketId: complaint.ticketId,
      status,
    });

    // Notify complainant
    await notify(complaint.raisedBy, {
      title: `Complaint Status Updated: ${complaint.ticketId}`,
      message: `Your maintenance ticket in ${complaint.building} is now: ${status.replace('_', ' ').toUpperCase()}`,
      type: 'complaint',
      link: `/m4/complaints/${complaint._id}`,
      sendEmailAlert: true,
    });

    emitToUsers([complaint.raisedBy, complaint.assignedTo, req.user._id], 'complaint:updated', {
      ticketId: complaint.ticketId,
      status,
    });

    const populated = await Complaint.findById(complaint._id)
      .populate('raisedBy', 'name email')
      .populate('assignedTo', 'name email')
      .populate('timeline.by', 'name role');

    res.json({
      success: true,
      data: populated,
      message: `Complaint advanced to ${status}`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Submit feedback on resolved ticket (auto-closes ticket)
// @route   POST /api/complaints/:id/feedback
// @access  Private (complainant only)
export const submitFeedback = async (req, res, next) => {
  try {
    const { rating, comment } = req.body;

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found' });
    }

    if (complaint.raisedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Only the original complainant can submit feedback for this ticket',
      });
    }

    complaint.feedback = {
      rating: Number(rating),
      comment: comment || '',
    };

    // Auto-advance to closed upon feedback
    complaint.status = 'closed';
    complaint.timeline.push({
      status: 'closed',
      by: req.user._id,
      remark: `Ticket closed with student feedback (${rating}/5 stars): ${comment || 'No comment'}`,
      at: new Date(),
    });

    await complaint.save();

    await logAudit(req, 'COMPLAINT_FEEDBACK', 'Complaint', complaint._id, {
      ticketId: complaint.ticketId,
      rating,
    });

    emitToUsers([complaint.raisedBy, complaint.assignedTo], 'complaint:updated', {
      ticketId: complaint.ticketId,
      status: 'closed',
    });

    res.json({
      success: true,
      data: complaint,
      message: 'Feedback received! Complaint ticket has been officially closed.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Complaint analytics summary
// @route   GET /api/complaints/analytics/summary
// @access  Private (admin, maintenance)
export const getComplaintAnalytics = async (req, res, next) => {
  try {
    const [total, resolved, open, escalated, byCategory, byPriority, byStatus] = await Promise.all([
      Complaint.countDocuments(),
      Complaint.countDocuments({ status: { $in: ['resolved', 'closed'] } }),
      Complaint.countDocuments({ status: { $nin: ['resolved', 'closed'] } }),
      Complaint.countDocuments({ escalated: true }),
      Complaint.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
      Complaint.aggregate([{ $group: { _id: '$priority', count: { $sum: 1 } } }]),
      Complaint.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    const breachRate = total > 0 ? Math.round((escalated / total) * 100) : 0;

    res.json({
      success: true,
      data: {
        total,
        resolved,
        open,
        escalated,
        resolutionRate,
        breachRate,
        byCategory: byCategory.map((c) => ({ name: c._id, count: c.count })),
        byPriority: byPriority.map((p) => ({ name: p._id, count: p.count })),
        byStatus: byStatus.map((s) => ({ name: s._id, count: s.count })),
      },
      message: 'Complaint analytics generated',
    });
  } catch (error) {
    next(error);
  }
};
