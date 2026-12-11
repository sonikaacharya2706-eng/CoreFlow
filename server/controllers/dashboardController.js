import User from '../models/User.js';
import Classroom from '../models/Classroom.js';
import Timetable from '../models/Timetable.js';
import RoomBooking from '../models/RoomBooking.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Visitor from '../models/Visitor.js';
import Complaint from '../models/Complaint.js';
import Event from '../models/Event.js';
import EventRegistration from '../models/EventRegistration.js';
import AuditLog from '../models/AuditLog.js';
import { hasPermission } from '../middleware/rbac.js';

export const sortUpcomingClasses = (classes, todayDay) =>
  [...classes]
    .sort((a, b) => {
      const getDayOffset = (day) => (day - todayDay + 7) % 7 || 7;
      const dayOffset = getDayOffset(a.dayOfWeek) - getDayOffset(b.dayOfWeek);
      return dayOffset || a.startTime.localeCompare(b.startTime);
    })
    .slice(0, 5);

const getClassSchedule = async (filter, todayDay, populate) => {
  const todayClasses = await Timetable.find({
    ...filter,
    dayOfWeek: todayDay,
    status: 'active',
  }).populate(populate);

  const upcomingClasses = todayClasses.length
    ? []
    : sortUpcomingClasses(
        await Timetable.find({ ...filter, status: 'active' }).populate(populate),
        todayDay
      );

  return { todayClasses, upcomingClasses };
};

// @desc    Role-aware dashboard summary stats & recent items
// @route   GET /api/dashboard/summary
// @access  Private
export const getDashboardSummary = async (req, res, next) => {
  try {
    const role = req.user.role;
    const userId = req.user._id;
    let summary = {};

    const [totalClassrooms, activeEventsCount, reportedLostFoundCount] = await Promise.all([
      Classroom.countDocuments({ isActive: true }),
      Event.countDocuments({ isCancelled: false, startAt: { $gte: new Date() } }),
      LostFoundItem.countDocuments({ status: 'reported' }),
    ]);

    if (role === 'admin') {
      // System Admin sees accounts, settings, and system logs only (no grievance content)
      const [totalUsers, activeUsers, auditLogsCount] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ isActive: true }),
        AuditLog.countDocuments(),
      ]);

      summary = {
        role,
        stats: {
          totalUsers,
          activeUsers,
          totalClassrooms,
          auditLogsCount,
        },
      };
    } else if (role === 'faculty') {
      const todayDay = new Date().getDay();
      const [schedule, myBookings, myEvents] = await Promise.all([
        getClassSchedule({ faculty: userId }, todayDay, 'classroom'),
        RoomBooking.find({ requestedBy: userId }).sort({ createdAt: -1 }).limit(5).populate('classroom'),
        Event.find({ organizer: userId, isCancelled: false, startAt: { $gte: new Date() } })
          .sort({ startAt: 1 })
          .limit(5),
      ]);

      summary = {
        role,
        stats: {
          todayClassesCount: schedule.todayClasses.length,
          totalClassrooms,
          activeEvents: activeEventsCount,
          myEventsCount: myEvents.length,
        },
        ...schedule,
        myBookings,
        myEvents,
      };
    } else if (role === 'student') {
      const todayDay = new Date().getDay();
      const [schedule, myComplaints, myRegistrations] = await Promise.all([
        getClassSchedule(
          {
            department: req.user.department,
            ...(req.user.year && { year: req.user.year }),
          },
          todayDay,
          'classroom faculty'
        ),
        Complaint.find({ raisedBy: userId }).sort({ createdAt: -1 }).limit(5),
        EventRegistration.find({ user: userId, status: { $in: ['registered', 'waitlisted'] } })
          .populate('event')
          .limit(5),
      ]);

      summary = {
        role,
        stats: {
          todayClassesCount: schedule.todayClasses.length,
          myComplaintsCount: myComplaints.length,
          myRegistrationsCount: myRegistrations.length,
          activeEvents: activeEventsCount,
        },
        ...schedule,
        myComplaints,
        myRegistrations,
      };
    } else if (role === 'security') {
      const [onCampusCount, expectedCount, recentScans, foundItemsGate] = await Promise.all([
        Visitor.countDocuments({ status: 'checked_in' }),
        Visitor.countDocuments({ status: 'expected' }),
        Visitor.find().sort({ updatedAt: -1 }).limit(6).populate('personToMeet'),
        LostFoundItem.find({ type: 'found', status: 'reported' }).limit(5),
      ]);

      summary = {
        role,
        stats: {
          onCampusVisitors: onCampusCount,
          expectedVisitors: expectedCount,
          reportedFoundItems: foundItemsGate.length,
        },
        recentScans,
        foundItemsGate,
      };
    } else if (['maintenance', 'tech_staff'].includes(role)) {
      const [assignedCount, inProgressCount, overdueCount, assignedList] = await Promise.all([
        Complaint.countDocuments({ assignedTo: userId, status: 'assigned' }),
        Complaint.countDocuments({ assignedTo: userId, status: 'in_progress' }),
        Complaint.countDocuments({ assignedTo: userId, escalated: true }),
        Complaint.find({ assignedTo: userId, status: { $in: ['assigned', 'in_progress'] } }).sort({
          slaDueAt: 1,
        }),
      ]);

      summary = {
        role,
        stats: {
          assignedTasks: assignedCount,
          inProgressTasks: inProgressCount,
          overdueTasks: overdueCount,
        },
        assignedList,
      };
    } else {
      // Institutional governance & office roles: hod, dean, principal, management, office
      const [pendingBookings, openComplaints, escalatedComplaints, pendingBookingsList, recentComplaints] =
        await Promise.all([
          RoomBooking.countDocuments({ status: 'pending' }),
          Complaint.countDocuments({ status: { $nin: ['resolved', 'closed'] } }),
          Complaint.countDocuments({ escalated: true }),
          RoomBooking.find({ status: 'pending' })
            .sort({ date: 1 })
            .limit(5)
            .populate('classroom', 'roomNo')
            .populate('requestedBy', 'name'),
          role === 'management'
            ? Promise.resolve([])
            : Complaint.find({ status: { $nin: ['resolved', 'closed'] } })
                .sort({ createdAt: -1 })
                .limit(5)
                .populate('raisedBy', 'name department'),
        ]);

      summary = {
        role,
        stats: {
          totalClassrooms,
          activeEvents: activeEventsCount,
          pendingBookings,
          openComplaints: role === 'management' ? 0 : openComplaints,
          escalatedComplaints: role === 'management' ? 0 : escalatedComplaints,
          reportedLostFound: reportedLostFoundCount,
        },
        pendingBookingsList,
        recentComplaints,
      };
    }

    res.json({
      success: true,
      data: summary,
      message: `${role} dashboard summary retrieved`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Global campus search scoped by role permissions
// @route   GET /api/search?q=
// @access  Private
export const globalSearch = async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q || !q.trim()) {
      return res.json({
        success: true,
        data: { classrooms: [], events: [], lostFound: [], complaints: [], timetables: [] },
      });
    }

    const regex = new RegExp(q.trim(), 'i');
    const canSearchRooms = hasPermission(req.user, 'rooms.freeFinder') || hasPermission(req.user, 'rooms.statusBoard');
    const canSearchEvents = hasPermission(req.user, 'events.view');
    const canSearchLostFound = hasPermission(req.user, 'lostfound.view');
    const canSearchTimetable = hasPermission(req.user, 'timetable.view');
    const canSearchComplaints = hasPermission(req.user, 'complaints.viewDetail') && req.user.role !== 'admin';

    let complaintFilter = {
      $or: [{ ticketId: regex }, { building: regex }, { room: regex }, { description: regex }],
    };
    if (['maintenance', 'tech_staff'].includes(req.user.role)) {
      complaintFilter = { $and: [{ assignedTo: req.user._id }, complaintFilter] };
    } else if (!['office', 'hod', 'dean', 'principal'].includes(req.user.role)) {
      complaintFilter = { $and: [{ raisedBy: req.user._id }, complaintFilter] };
    }

    const [classrooms, events, lostFound, complaints, timetables] = await Promise.all([
      canSearchRooms
        ? Classroom.find({
            $or: [{ roomNo: regex }, { building: regex }, { facilities: { $in: [regex] } }],
          }).limit(5)
        : Promise.resolve([]),
      canSearchEvents
        ? Event.find({
            isCancelled: false,
            $or: [{ title: regex }, { description: regex }, { venue: regex }],
          }).limit(5)
        : Promise.resolve([]),
      canSearchLostFound
        ? LostFoundItem.find({
            $or: [{ title: regex }, { description: regex }, { location: regex }],
          }).limit(5)
        : Promise.resolve([]),
      canSearchComplaints ? Complaint.find(complaintFilter).limit(5) : Promise.resolve([]),
      canSearchTimetable
        ? Timetable.find({
            $or: [{ subject: regex }, { department: regex }],
          })
            .populate('classroom faculty')
            .limit(5)
        : Promise.resolve([]),
    ]);

    res.json({
      success: true,
      data: {
        query: q,
        classrooms,
        events,
        lostFound,
        complaints,
        timetables,
      },
      message: 'Global search completed',
    });
  } catch (error) {
    next(error);
  }
};
