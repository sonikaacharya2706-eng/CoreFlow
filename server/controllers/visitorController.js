import mongoose from 'mongoose';
import Visitor from '../models/Visitor.js';
import User from '../models/User.js';
import Request from '../models/Request.js';
import { logAudit } from '../middleware/audit.js';
import { notify } from '../services/notificationService.js';
import { generateVisitorPassCode } from '../services/attendanceCrypto.js';
import { generateQRCodeBuffer, generateQRCodeDataURL } from '../utils/qr.js';

const buildVisitorQrPayload = (visitor) =>
  JSON.stringify({
    sandbox: true,
    system: 'CoreFlow',
    type: 'visitor_pass',
    passId: String(visitor._id || ''),
    passCode: visitor.passCode || '',
    visitorName: visitor.name || '',
    host: visitor.personToMeet?.name || 'Campus Host',
    visitDate: visitor.expectedDate
      ? new Date(visitor.expectedDate).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0],
  });

// @desc    Register a new visitor or pre-register by host
// @route   POST /api/visitors
// @access  Private (security, faculty, student, admin)
export const registerVisitor = async (req, res, next) => {
  try {
    const {
      name,
      phone,
      email,
      purpose,
      personToMeet,
      idProofType,
      idProofNumber,
      expectedDate,
      eventRequestId,
    } = req.body;

    let finalPurpose = purpose;
    if (eventRequestId) {
      const eventReq = await Request.findById(eventRequestId);
      if (
        !eventReq ||
        eventReq.type !== 'student_event' ||
        eventReq.status !== 'approved' ||
        !eventReq.executionResult?.guestPassesEnabled
      ) {
        return res.status(400).json({
          success: false,
          message: 'Guest visitor passes can only be issued for approved Student Event requests',
        });
      }
      finalPurpose = purpose || `Event Guest (${eventReq.requestId}): ${eventReq.title}`;
    }

    let resolvedHostId = personToMeet;
    if (!mongoose.Types.ObjectId.isValid(resolvedHostId)) {
      const roleHint = String(personToMeet || '')
        .replace(/^fallback[-_]/i, '')
        .trim()
        .toLowerCase();
      const matchedHost = await User.findOne({
        isActive: true,
        role: roleHint && roleHint !== 'student' ? roleHint : { $in: ['principal', 'hod', 'faculty', 'office'] },
      }).select('_id');
      if (!matchedHost) {
        return res.status(400).json({
          success: false,
          message: 'Selected host was not found. Please pick a staff member from the list.',
        });
      }
      resolvedHostId = matchedHost._id;
    }

    const passCode = generateVisitorPassCode();
    const isPreRegistered = req.user.role !== 'security';

    const visitor = await Visitor.create({
      name,
      phone,
      email: email || '',
      purpose: finalPurpose,
      personToMeet: resolvedHostId,
      idProofType: idProofType || 'National ID',
      idProofNumber: idProofNumber || 'TEMP-ID',
      passCode,
      preRegistered: isPreRegistered,
      expectedDate: expectedDate ? new Date(expectedDate) : new Date(),
      status: 'expected',
      registeredBy: req.user._id,
    });

    const populated = await Visitor.findById(visitor._id)
      .populate('personToMeet', 'name email department phone')
      .populate('registeredBy', 'name email role');

    const populatedObj =
      typeof populated?.toObject === 'function'
        ? populated.toObject()
        : populated || visitor?.toObject?.() || visitor;

    const qrPayload = buildVisitorQrPayload(populatedObj);
    let qrDataUrl = '';
    try {
      qrDataUrl = await generateQRCodeDataURL(qrPayload);
    } catch {
      qrDataUrl = '';
    }

    await logAudit(req, 'REGISTER_VISITOR', 'Visitor', visitor._id, {
      passCode,
      name,
      personToMeet: resolvedHostId,
    });

    // Notify host if registered by security
    if (req.user.role === 'security') {
      await notify(resolvedHostId, {
        title: 'Visitor Registered to Meet You',
        message: `${name} has registered at security gate to meet you for: '${finalPurpose}'. Pass: ${passCode}`,
        type: 'visitor',
        link: '/m3/visitors/on-campus',
        sendEmailAlert: true,
      });
    }

    res.status(201).json({
      success: true,
      data: {
        ...populatedObj,
        qrPayload,
        qrDataUrl,
      },
      message: 'Visitor registered successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get visitors with search/filter
// @route   GET /api/visitors
// @access  Private
export const getVisitors = async (req, res, next) => {
  try {
    const { status, search, page = 1, limit = 20 } = req.query;
    const conditions = [];

    // Only security can view all visitor logs; requesters/hosts see only their own records
    if (req.user.role !== 'security') {
      conditions.push({
        $or: [{ registeredBy: req.user._id }, { personToMeet: req.user._id }],
      });
    }

    if (status) conditions.push({ status });
    if (search) {
      conditions.push({
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { phone: { $regex: search, $options: 'i' } },
          { passCode: { $regex: search, $options: 'i' } },
        ],
      });
    }

    const query = conditions.length > 0 ? { $and: conditions } : {};

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.max(1, parseInt(limit, 10));
    const skip = (pageNum - 1) * limitNum;

    const [visitors, total] = await Promise.all([
      Visitor.find(query)
        .populate('personToMeet', 'name email department phone')
        .populate('registeredBy', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Visitor.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: visitors,
      meta: {
        total,
        page: pageNum,
        pages: Math.ceil(total / limitNum),
      },
      message: 'Visitors retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Scan visitor pass (Algorithm F)
// @route   POST /api/visitors/scan
// @access  Private (security, admin)
// Algorithm F:
// Scan once -> checked_in (store time, notify host)
// Scan again -> checked_out
// Third scan -> error "Pass already used"
export const scanVisitorPass = async (req, res, next) => {
  try {
    const { passCode } = req.body;
    if (!passCode) {
      return res.status(400).json({
        success: false,
        message: 'Pass code is required',
      });
    }

    let rawPassInput = String(passCode || '').trim();
    if (rawPassInput.startsWith('{')) {
      try {
        const parsed = JSON.parse(rawPassInput);
        if (parsed?.passCode) rawPassInput = String(parsed.passCode).trim();
      } catch {
        // Keep raw string if not valid JSON
      }
    }

    const cleanPassCode = rawPassInput.toUpperCase().trim();
    const visitor = await Visitor.findOne({ passCode: cleanPassCode }).populate(
      'personToMeet',
      'name email department phone'
    );

    if (!visitor) {
      return res.status(404).json({
        success: false,
        message: 'Invalid visitor pass code: No record found',
      });
    }

    // 1st Scan: expected -> checked_in
    if (visitor.status === 'expected') {
      visitor.status = 'checked_in';
      visitor.checkInAt = new Date();
      await visitor.save();

      await logAudit(req, 'VISITOR_CHECK_IN', 'Visitor', visitor._id, { passCode: cleanPassCode });

      // Notify host
      if (visitor.personToMeet?._id) {
        await notify(visitor.personToMeet._id, {
          title: 'Your Visitor Has Checked In',
          message: `${visitor.name} has checked in at the campus security gate and is heading to meet you.`,
          type: 'visitor',
          link: '/m3/visitors/on-campus',
          sendEmailAlert: true,
        });
      }

      return res.json({
        success: true,
        action: 'checked_in',
        data: visitor,
        message: `Check-in successful: Welcome ${visitor.name}. Host ${visitor.personToMeet?.name} notified.`,
      });
    }

    // 2nd Scan: checked_in -> checked_out
    if (visitor.status === 'checked_in') {
      visitor.status = 'checked_out';
      visitor.checkOutAt = new Date();
      await visitor.save();

      await logAudit(req, 'VISITOR_CHECK_OUT', 'Visitor', visitor._id, { passCode: cleanPassCode });

      return res.json({
        success: true,
        action: 'checked_out',
        data: visitor,
        message: `Check-out successful: Goodbye ${visitor.name}. Pass has been completed.`,
      });
    }

    // 3rd Scan onwards: checked_out or cancelled -> error (Acceptance Test 5)
    if (visitor.status === 'checked_out' || visitor.status === 'cancelled') {
      return res.status(400).json({
        success: false,
        action: 'error',
        message: 'Pass already used. This visitor pass has already been checked out and expired.',
      });
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Get currently on-campus visitors
// @route   GET /api/visitors/on-campus
// @access  Private (security, admin, faculty)
export const getOnCampusVisitors = async (req, res, next) => {
  try {
    const onCampus = await Visitor.find({ status: 'checked_in' })
      .populate('personToMeet', 'name email department phone')
      .sort({ checkInAt: -1 });

    res.json({
      success: true,
      data: onCampus,
      meta: {
        totalOnCampus: onCampus.length,
      },
      message: 'On-campus visitors retrieved',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Generate Visitor Pass QR PNG Image Buffer or Data URL
// @route   GET /api/visitors/:id/pass
// @access  Private
export const getVisitorPassQR = async (req, res, next) => {
  try {
    const visitor = await Visitor.findById(req.params.id).populate('personToMeet', 'name');
    if (!visitor) {
      return res.status(404).json({ success: false, message: 'Visitor not found' });
    }

    const isOwnerOrHost =
      visitor.registeredBy?.toString() === req.user._id.toString() ||
      visitor.personToMeet?._id?.toString() === req.user._id.toString();

    if (req.user.role !== 'security' && !isOwnerOrHost) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to access this visitor pass',
      });
    }

    // Generate PNG Buffer encoding the full Sandbox Visitor Pass payload
    const qrPayload = buildVisitorQrPayload(visitor);
    const qrBuffer = await generateQRCodeBuffer(qrPayload);

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="Visitor_Pass_${visitor.passCode}.png"`);
    res.send(qrBuffer);
  } catch (error) {
    next(error);
  }
};
