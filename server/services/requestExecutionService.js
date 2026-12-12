import crypto from 'crypto';
import mongoose from 'mongoose';
import Classroom from '../models/Classroom.js';
import Timetable from '../models/Timetable.js';
import RoomBooking from '../models/RoomBooking.js';
import Event from '../models/Event.js';
import Visitor from '../models/Visitor.js';
import Claim from '../models/Claim.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Complaint from '../models/Complaint.js';
import MenuItem from '../models/MenuItem.js';
import CanteenOrder from '../models/CanteenOrder.js';
import Payment from '../models/Payment.js';
import AuditLog from '../models/AuditLog.js';
import { timeToMinutes } from '../controllers/classroomController.js';
import { generateVisitorPassCode } from './attendanceCrypto.js';
import { emitToUsers } from './socket.js';
import { notify } from './notificationService.js';
import { WorkflowError } from '../workflows/approvalEngine.js';
import {
  findCanteenManager,
  reserveMenuItemsForOrder,
  createCanteenOrderWithPayment,
  alertOrderParticipants,
} from './canteenOrderService.js';

const hasLiveDbOrMock = (fn) =>
  Boolean(mongoose.connection?.readyState === 1 && mongoose.connection?.db) ||
  Boolean(fn?.mock || fn?.getMockImplementation);

const toIdStr = (val) => (val?._id ? val._id.toString() : val ? val.toString() : '');

export const isTimeWindowClashing = (startA, endA, startB, endB) => {
  const sA = timeToMinutes(startA);
  const eA = timeToMinutes(endA);
  const sB = timeToMinutes(startB);
  const eB = timeToMinutes(endB);
  return sA < eB && sB < eA;
};

const resolveClassroomForDetails = async (details = {}) => {
  if (details.classroomId && hasLiveDbOrMock(Classroom.findById)) {
    const byId = await Classroom.findById(details.classroomId);
    if (byId) return byId;
  }

  const venue = (details.venue || '').trim();
  if (!venue) return null;

  if (hasLiveDbOrMock(Classroom.findOne)) {
    const exact = await Classroom.findOne({
      isActive: true,
      roomNo: venue.toUpperCase(),
    });
    if (exact) return exact;
  }

  if (hasLiveDbOrMock(Classroom.find)) {
    const allRooms = await Classroom.find({ isActive: true });
    if (Array.isArray(allRooms)) {
      const lowerVenue = venue.toLowerCase();
      return (
        allRooms.find(
          (r) =>
            r.roomNo?.toLowerCase() === lowerVenue ||
            lowerVenue.includes(r.roomNo?.toLowerCase() || '__none__') ||
            (r.building && lowerVenue.includes(r.building.toLowerCase()))
        ) || null
      );
    }
  }

  return null;
};

const checkClassroomSlotClashes = async ({ classroom, eventDate, startTime, endTime }) => {
  if (!classroom || !eventDate || !startTime || !endTime) return;

  if (timeToMinutes(startTime) >= timeToMinutes(endTime)) {
    throw new WorkflowError('Event start time must be before end time', 400);
  }

  const dateObj = new Date(eventDate);
  if (Number.isNaN(dateObj.getTime())) {
    throw new WorkflowError('Invalid eventDate format', 400);
  }

  const dayOfWeek = dateObj.getDay();
  const startOfDay = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const endOfDay = new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate(),
    23,
    59,
    59,
    999
  );

  if (hasLiveDbOrMock(Timetable.find)) {
    const timetables = await Timetable.find({
      classroom: classroom._id,
      dayOfWeek,
      status: 'active',
    });
    for (const slot of timetables || []) {
      if (isTimeWindowClashing(startTime, endTime, slot.startTime, slot.endTime)) {
        throw new WorkflowError(
          `Room clash: ${classroom.roomNo} is occupied by timetable class '${slot.subject}' (${slot.startTime}-${slot.endTime})`,
          409
        );
      }
    }
  }

  if (hasLiveDbOrMock(RoomBooking.find)) {
    const existingBookings = await RoomBooking.find({
      classroom: classroom._id,
      date: { $gte: startOfDay, $lte: endOfDay },
      status: 'approved',
    });
    for (const booking of existingBookings || []) {
      if (isTimeWindowClashing(startTime, endTime, booking.startTime, booking.endTime)) {
        throw new WorkflowError(
          `Room clash: ${classroom.roomNo} already has an approved booking (${booking.startTime}-${booking.endTime})`,
          409
        );
      }
    }
  }
};

/**
 * Section 9 Pre-Submit Hook: Check timetable & approved booking clashes for Event / Room requests.
 */
export const checkEventRoomAvailability = async ({ type, details = {} }) => {
  if (!['student_event', 'room_booking'].includes(type)) {
    return { classroom: null };
  }

  const eventDate = details.eventDate || details.date;
  const startTime = details.startTime;
  const endTime = details.endTime;

  if (startTime && endTime && timeToMinutes(startTime) >= timeToMinutes(endTime)) {
    throw new WorkflowError('Start time must be before end time', 400);
  }

  const classroom = await resolveClassroomForDetails(details);
  if (classroom && eventDate && startTime && endTime) {
    await checkClassroomSlotClashes({ classroom, eventDate, startTime, endTime });
  }

  return { classroom };
};

const combineDateAndTime = (dateInput, timeStr = '09:00', fallbackHoursOffset = 0) => {
  const base = dateInput ? new Date(dateInput) : new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const safeBase = Number.isNaN(base.getTime()) ? new Date(Date.now() + 7 * 24 * 3600 * 1000) : base;
  const [hh, mm] = String(timeStr || '09:00')
    .split(':')
    .map((n) => parseInt(n, 10));
  const result = new Date(
    safeBase.getFullYear(),
    safeBase.getMonth(),
    safeBase.getDate(),
    Number.isNaN(hh) ? 9 + fallbackHoursOffset : hh,
    Number.isNaN(mm) ? 0 : mm,
    0,
    0
  );
  return result;
};

const EVENT_CATEGORIES = new Set(['academic', 'cultural', 'sports', 'technical', 'workshop', 'club', 'other']);

/**
 * Section 9 Post-Step & Final Approval Execution Hook:
 * - Student Event: books classroom (with clash verification), creates Event, enables Guest Visitor passes.
 * - Lost Item Claim: verifies Claim and marks LostFoundItem as claimed.
 * - Maintenance: advances linked Complaint through resolved -> closed on requester confirmation.
 */
export const executePostStepSideEffects = async ({
  requestDoc,
  step,
  nextStep,
  isFinalApproval,
  actor,
}) => {
  if (!requestDoc || requestDoc.executionResult?.executed) {
    return requestDoc?.executionResult || null;
  }

  const details = requestDoc.details || {};
  const requesterId = toIdStr(requestDoc.requester);

  // Mid-chain maintenance status sync (Office assign -> Maintenance resolve -> Requester close)
  if (!isFinalApproval && requestDoc.type === 'maintenance' && details.complaintId) {
    if (hasLiveDbOrMock(Complaint.findById)) {
      const complaint = await Complaint.findById(details.complaintId);
      if (complaint) {
        if (step.approverRole === 'office' && nextStep?.approver) {
          complaint.status = 'assigned';
          complaint.assignedTo = nextStep.approver;
          complaint.timeline.push({
            status: 'assigned',
            by: actor._id,
            remark: step.reason || `Assigned via ${requestDoc.requestId}`,
            at: new Date(),
          });
          await complaint.save();
        } else if (step.approverRole === 'maintenance') {
          complaint.status = 'resolved';
          complaint.timeline.push({
            status: 'resolved',
            by: actor._id,
            remark: step.reason || `Resolved via ${requestDoc.requestId}; awaiting requester confirmation`,
            at: new Date(),
          });
          await complaint.save();
        }
      }
    }
    return null;
  }

  if (!isFinalApproval) {
    return null;
  }

  // Final Approval Execution Hooks
  if (requestDoc.type === 'student_event' || requestDoc.type === 'room_booking') {
    const eventDate = details.eventDate || details.date || new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const startTime = details.startTime || '10:00';
    const endTime = details.endTime || '13:00';
    const startAt = combineDateAndTime(eventDate, startTime, 0);
    const endAt = combineDateAndTime(eventDate, endTime, 3);

    const classroom = await resolveClassroomForDetails(details);
    let roomBooking = null;

    if (classroom && hasLiveDbOrMock(RoomBooking.create)) {
      await checkClassroomSlotClashes({ classroom, eventDate, startTime, endTime });

      roomBooking = await RoomBooking.create({
        classroom: classroom._id,
        requestedBy: requestDoc.requester?._id || requestDoc.requester,
        date: startAt,
        startTime,
        endTime,
        purpose: requestDoc.title,
        expectedStrength: Math.max(1, Number(details.capacity || 50)),
        status: 'approved',
        adminRemark: `Auto-booked upon final approval of ${requestDoc.requestId}`,
      });
    }

    let createdEvent = null;
    if (requestDoc.type === 'student_event' && hasLiveDbOrMock(Event.create)) {
      const cat = EVENT_CATEGORIES.has(details.category) ? details.category : 'academic';
      const organizerId = details.facultyCoordinatorId || requestDoc.requester?._id || requestDoc.requester;

      createdEvent = await Event.create({
        title: requestDoc.title,
        description: details.description || requestDoc.title,
        category: cat,
        venue: details.venue || classroom?.roomNo || 'Campus Auditorium',
        startAt,
        endAt,
        organizer: organizerId,
        capacity: Math.max(1, Number(details.capacity || 50)),
        registrationDeadline: startAt,
        targetDepartments: requestDoc.department ? [requestDoc.department] : [],
        qrSecret: crypto.randomBytes(16).toString('hex'),
      });
    }

    // Auto-issue pre-requested guest visitor passes if provided on approved event
    const createdVisitors = [];
    if (
      requestDoc.type === 'student_event' &&
      Array.isArray(details.expectedGuests) &&
      details.expectedGuests.length > 0 &&
      hasLiveDbOrMock(Visitor.create)
    ) {
      const hostId = details.facultyCoordinatorId || requestDoc.requester?._id || requestDoc.requester;
      for (const guest of details.expectedGuests) {
        if (!guest?.name || !guest?.phone) continue;
        const visitor = await Visitor.create({
          name: guest.name,
          phone: guest.phone,
          email: guest.email || '',
          purpose: `Event Guest (${requestDoc.requestId}): ${requestDoc.title}`,
          personToMeet: hostId,
          idProofType: guest.idProofType || 'Institutional Invite',
          idProofNumber: guest.idProofNumber || requestDoc.requestId,
          passCode: generateVisitorPassCode(),
          preRegistered: true,
          expectedDate: startAt,
          status: 'expected',
          registeredBy: requestDoc.requester?._id || requestDoc.requester,
        });
        createdVisitors.push(visitor._id);
      }
    }

    // Auto-raise bulk event catering order routed to Canteen Manager when requested on an approved student event
    let createdCatering = null;
    const wantsCatering =
      requestDoc.type === 'student_event' &&
      (Boolean(details.requiresCatering) ||
        (Array.isArray(details.cateringItems) && details.cateringItems.length > 0));

    if (
      wantsCatering &&
      hasLiveDbOrMock(CanteenOrder.create) &&
      hasLiveDbOrMock(Payment.create) &&
      hasLiveDbOrMock(MenuItem.find)
    ) {
      try {
        let itemsInput = Array.isArray(details.cateringItems)
          ? details.cateringItems.filter((i) => i?.menuItem && Number(i?.quantity) > 0)
          : [];

        if (itemsInput.length === 0) {
          const fallbackCatalog = await MenuItem.find({ availability: true, stock: { $gt: 0 } });
          if (Array.isArray(fallbackCatalog) && fallbackCatalog.length > 0) {
            const preferred =
              fallbackCatalog.find((m) => /meal|box|thali|lunch|combo/i.test(m.name || '')) ||
              fallbackCatalog[0];
            const headcount = Math.max(1, Number(details.cateringHeadcount || details.capacity || 20));
            const qty = Math.min(preferred.stock, Math.max(1, Math.ceil(headcount / 5)));
            itemsInput = [{ menuItem: preferred._id, quantity: qty }];
          }
        }

        if (itemsInput.length > 0) {
          const { resolvedItems, total } = await reserveMenuItemsForOrder(itemsInput);
          const canteenManager = await findCanteenManager();
          const customerId =
            details.facultyCoordinatorId || requestDoc.requester?._id || requestDoc.requester;

          const { order: cateringOrder, payment: cateringPayment } =
            await createCanteenOrderWithPayment({
              customerId,
              actorId: actor?._id || customerId,
              resolvedItems,
              total,
              pickupTime:
                details.cateringPickupTime ||
                `${new Date(startAt).toISOString().slice(0, 10)} ${startTime}`,
              method: details.cateringPaymentMethod === 'cash' ? 'cash' : 'online',
              payNow: false,
              notes: details.cateringNotes || `Auto-raised for approved event ${requestDoc.requestId}`,
              orderType: 'event_catering',
              linkedRequest: requestDoc._id,
              linkedEvent: createdEvent?._id || null,
              eventTitle: requestDoc.title,
              routedTo: canteenManager?._id || null,
              expectedHeadcount: Number(details.cateringHeadcount || details.capacity || 0),
            });

          createdCatering = {
            orderId: cateringOrder._id,
            paymentId: cateringPayment._id,
            token: cateringOrder.token,
            routedTo: canteenManager?._id || null,
          };

          if (hasLiveDbOrMock(AuditLog.create)) {
            await AuditLog.create({
              actor: actor?._id || null,
              action: 'CANTEEN_EVENT_CATERING_AUTO_CREATED',
              entity: 'CanteenOrder',
              entityId: cateringOrder._id,
              meta: {
                token: cateringOrder.token,
                requestId: requestDoc.requestId,
                linkedEventId: createdEvent?._id || null,
                routedTo: canteenManager?._id || null,
                total: cateringOrder.total,
              },
              ip: '',
            });
          }

          await alertOrderParticipants({
            customerId,
            extraRecipientIds: [requesterId, canteenManager?._id],
            actorId: actor?._id,
            title: `Event Catering Raised: ${cateringOrder.token}`,
            message: `Approved event '${requestDoc.title}' automatically raised bulk catering order ${cateringOrder.token} (₹${cateringOrder.total}) routed to Canteen Manager.`,
            order: cateringOrder,
            link: '/canteen/manage',
          });
        }
      } catch (cateringErr) {
        console.error('[Event Catering Auto-Hook Error]:', cateringErr.message);
      }
    }

    const result = {
      executed: true,
      executedAt: new Date(),
      roomBookingId: roomBooking?._id || null,
      classroomId: classroom?._id || null,
      eventId: createdEvent?._id || null,
      guestPassesEnabled: requestDoc.type === 'student_event',
      visitorPassIds: createdVisitors,
      cateringOrderId: createdCatering?.orderId || null,
      cateringToken: createdCatering?.token || null,
    };

    requestDoc.executionResult = result;
    await requestDoc.save();

    const involvedIds = [requesterId, toIdStr(details.facultyCoordinatorId)].filter(Boolean);
    emitToUsers(involvedIds, 'room:status-changed', {
      reason: 'request_event_approved',
      requestId: requestDoc.requestId,
      roomBookingId: result.roomBookingId,
      eventId: result.eventId,
    });

    if (createdEvent?._id) {
      await notify(involvedIds, {
        title: `Event & Venue Confirmed: ${requestDoc.requestId}`,
        message: `'${requestDoc.title}' has been published to Campus Events${
          roomBooking ? ' and its room booking is confirmed.' : '.'
        } Guest visitor passes are now enabled.`,
        type: 'event',
        link: `/m5/events/${createdEvent._id}`,
      });
    }

    return result;
  }

  if (requestDoc.type === 'lost_item_claim') {
    let updatedClaim = null;
    if (details.claimId && hasLiveDbOrMock(Claim.findById)) {
      updatedClaim = await Claim.findById(details.claimId);
      if (updatedClaim) {
        updatedClaim.status = 'approved';
        updatedClaim.verifiedBy = actor._id;
        updatedClaim.remark = step.reason || `Verified via ${requestDoc.requestId}`;
        await updatedClaim.save();
      }
    }

    const itemId = details.itemId || updatedClaim?.item;
    if (itemId && hasLiveDbOrMock(LostFoundItem.findByIdAndUpdate)) {
      await LostFoundItem.findByIdAndUpdate(itemId, { status: 'claimed' });
    }

    const result = {
      executed: true,
      executedAt: new Date(),
      claimId: details.claimId || null,
      itemId: itemId || null,
      verifiedBy: actor._id,
    };
    requestDoc.executionResult = result;
    await requestDoc.save();
    return result;
  }

  if (requestDoc.type === 'maintenance') {
    if (details.complaintId && hasLiveDbOrMock(Complaint.findById)) {
      const complaint = await Complaint.findById(details.complaintId);
      if (complaint) {
        complaint.status = 'closed';
        complaint.timeline.push({
          status: 'closed',
          by: actor._id,
          remark: step.reason || `Closed after requester confirmation on ${requestDoc.requestId}`,
          at: new Date(),
        });
        await complaint.save();
      }
    }

    const result = {
      executed: true,
      executedAt: new Date(),
      complaintId: details.complaintId || null,
      closedByRequester: true,
    };
    requestDoc.executionResult = result;
    await requestDoc.save();
    return result;
  }

  return null;
};
