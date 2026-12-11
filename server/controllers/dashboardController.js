import Classroom from '../models/Classroom.js';
import Timetable from '../models/Timetable.js';
import LostFoundItem from '../models/LostFoundItem.js';
import Complaint from '../models/Complaint.js';
import Event from '../models/Event.js';
import { hasPermission } from '../middleware/rbac.js';
import {
  buildRoleScopedDashboard,
  sortUpcomingClasses,
} from '../services/dashboardScopeService.js';

export { sortUpcomingClasses };

// @desc    Role-aware dashboard summary stats & recent items
// @route   GET /api/dashboard/summary
// @access  Private
export const getDashboardSummary = async (req, res, next) => {
  try {
    const summary = await buildRoleScopedDashboard(req.user);

    res.json({
      success: true,
      data: summary,
      message: `${summary.dashboardKey} dashboard summary retrieved`,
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
