import mongoose from 'mongoose';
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
import Request from '../models/Request.js';
import ApprovalStep from '../models/ApprovalStep.js';
import WorkflowRule from '../models/WorkflowRule.js';
import Policy from '../models/Policy.js';
import Notification from '../models/Notification.js';
import CanteenOrder from '../models/CanteenOrder.js';
import {
  isDemoSwitcherEmail,
  normalizeSector,
  resolveDashboardProfile,
} from '../../client/src/app/permissions.js';

const hasLiveDbOrMock = (fn) =>
  Boolean(mongoose.connection?.readyState === 1 && mongoose.connection?.db) ||
  Boolean(fn?.mock || fn?.getMockImplementation);

export const resolveDemoPersonaUsers = async (user) => {
  if (!user?.demoRoleSwitched || !isDemoSwitcherEmail(user?.email)) return [];
  if (!hasLiveDbOrMock(User.find)) return [];

  const exactFilter = {
    role: user.role,
    isActive: true,
    ...(user.designation ? { designation: user.designation } : {}),
  };
  let matches = await User.find(exactFilter).select('_id name department designation assignedStudents assignedClass committees');
  if (!Array.isArray(matches) || matches.length === 0) {
    matches = await User.find({ role: user.role, isActive: true }).select(
      '_id name department designation assignedStudents assignedClass committees'
    );
  }
  return Array.isArray(matches) ? matches : [];
};

const safeCount = async (Model, filter = {}) => {
  if (!hasLiveDbOrMock(Model.countDocuments)) return 0;
  try {
    return await Model.countDocuments(filter);
  } catch {
    return 0;
  }
};

export const sortUpcomingClasses = (classes, todayDay) =>
  [...classes]
    .sort((a, b) => {
      const getDayOffset = (day) => (day - todayDay + 7) % 7 || 7;
      const dayOffset = getDayOffset(a.dayOfWeek) - getDayOffset(b.dayOfWeek);
      return dayOffset || String(a.startTime || '').localeCompare(String(b.startTime || ''));
    })
    .slice(0, 5);

const getClassSchedule = async (filter, todayDay, populate) => {
  if (!hasLiveDbOrMock(Timetable.find)) {
    return { todayClasses: [], upcomingClasses: [] };
  }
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

/**
 * Deterministic oldest / most-urgent-first sorter for "Needs my action" queues.
 */
export const sortActionItemsUrgentFirst = (items = []) =>
  [...items].sort((a, b) => {
    const escA = a.escalated ? 0 : 1;
    const escB = b.escalated ? 0 : 1;
    if (escA !== escB) return escA - escB;

    const dlA = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
    const dlB = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
    if (dlA !== dlB) return dlA - dlB;

    const crA = a.createdAt ? new Date(a.createdAt).getTime() : Number.MAX_SAFE_INTEGER;
    const crB = b.createdAt ? new Date(b.createdAt).getTime() : Number.MAX_SAFE_INTEGER;
    return crA - crB;
  });

const getPendingStepsForUser = async (user) => {
  if (!hasLiveDbOrMock(ApprovalStep.find) || user.role === 'admin') return [];
  const demoPersonas = await resolveDemoPersonaUsers(user);
  const approverIds = [user._id, ...demoPersonas.map((p) => p._id).filter(Boolean)];
  const rawSteps = await ApprovalStep.find({
    approver: demoPersonas.length > 0 ? { $in: approverIds } : user._id,
    decision: 'pending',
  })
    .populate({
      path: 'request',
      populate: { path: 'requester', select: 'name department role' },
    })
    .sort({ deadline: 1, createdAt: 1 })
    .limit(20);

  return (rawSteps || [])
    .filter((s) => {
      const r = s.request;
      if (!r || !['in_review', 'escalated'].includes(r.status)) return false;
      if (s.order !== r.currentStepOrder) return false;
      // Exclude requester self-approval unless explicit confirmation step
      const reqUserId = (r.requester?._id || r.requester)?.toString();
      if (reqUserId === user._id?.toString() && s.approverRole !== 'requester') return false;
      return true;
    })
    .map((s) => ({
      id: s._id,
      kind: 'approval',
      requestId: s.request?.requestId || '',
      targetId: s.request?._id,
      title: s.request?.title || s.stepLabel,
      subtitle: `${s.stepLabel} · ${s.request?.requester?.name || 'Requester'}`,
      type: s.request?.type || '',
      deadline: s.deadline || s.request?.deadline || null,
      createdAt: s.createdAt,
      escalated: Boolean(s.escalated),
      link: `/requests/${s.request?._id}`,
    }));
};

const getOwnSubmittedRequests = async (userId, user = null) => {
  if (!hasLiveDbOrMock(Request.find)) return [];
  const demoPersonas = user ? await resolveDemoPersonaUsers(user) : [];
  if (demoPersonas.length > 0) {
    return Request.find({
      requester: { $in: [userId, ...demoPersonas.map((p) => p._id).filter(Boolean)] },
      isSensitive: { $ne: true },
    })
      .sort({ createdAt: -1 })
      .limit(8);
  }
  return Request.find({ requester: userId })
    .sort({ createdAt: -1 })
    .limit(8);
};

const getGlobalContext = async (userId) => {
  const [notifications, unreadCount, announcements] = await Promise.all([
    hasLiveDbOrMock(Notification.find)
      ? Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(5)
      : Promise.resolve([]),
    safeCount(Notification, { user: userId, isRead: false }),
    hasLiveDbOrMock(Event.find)
      ? Event.find({ isCancelled: false, startAt: { $gte: new Date() } })
          .select('title venue startAt category capacity targetDepartments organizer')
          .populate('organizer', 'name designation department')
          .sort({ startAt: 1 })
          .limit(5)
      : Promise.resolve([]),
  ]);

  return {
    notifications: notifications || [],
    unreadCount,
    announcements: announcements || [],
    myRequestsLink: '/requests/mine',
    newRequestLink: '/requests/new',
  };
};

const SCOPE_LABELS = {
  student: 'Own Records Only',
  ca: 'Own Class / Section Advisees',
  tg: 'Assigned Mentee Cohort',
  faculty: 'Own Classes & Assigned Requests',
  hod: 'Department Queue Only',
  dean: 'Academic Area Overview',
  principal: 'Institution Overview (Grievance Count Only)',
  admin_officer: 'Administrative & Office Queue',
  office_superintendent: 'Office Processing Queue',
  office_clerk: 'Office Desk Queue',
  pa_principal: 'Principal Schedule & Escalations',
  grievance_member: 'Assigned Grievance Cases Only',
  admin: 'System Accounts & Logs (No Grievance Content)',
  canteen_manager: 'Canteen Sector Only',
  counter_staff: 'Canteen Counter Queue',
  kitchen_staff: 'Canteen Kitchen Prep Queue',
  security_officer: 'Gate & Lost-Item Security Queue',
  guard: 'Gate Check-In & Patrol Scope',
  maintenance_supervisor: 'Maintenance Sector Dispatch',
  maintenance_worker: 'Assigned Work Orders Only',
  librarian: 'Library Sector Queue',
  library_staff: 'Library Circulation Queue',
  tpo: 'Placement Sector Queue',
  placement_coordinator: 'Department Placement Scope',
  chief_warden: 'Hostel Sector Overview',
  warden: 'Assigned Hostel Block Scope',
  hostel_office: 'Hostel Office Queue',
  management: 'High-Value Sanctions Only (Zero Student Data)',
};

/**
 * Build a strictly role-scoped 3-part dashboard payload:
 *   1. needsMyAction (oldest/most urgent first)
 *   2. myWork (own requests, classes, orders, or assigned items)
 *   3. summary (concise role-scoped KPIs; never full-system dumps)
 *   + global (user's notifications, public announcements, My Requests / New Request links)
 */
export const buildRoleScopedDashboard = async (user) => {
  const role = user.role;
  const userId = user._id;
  const { dashboardKey, variant } = resolveDashboardProfile(user);
  const userSector = normalizeSector(user.sector || user.department || '');
  const scopeLabel = SCOPE_LABELS[dashboardKey] || 'Role-Scoped Access';
  const todayDay = new Date().getDay();

  const [
    global,
    pendingApprovals,
    totalClassrooms,
    activeEventsCount,
    reportedLostFoundCount,
  ] = await Promise.all([
    getGlobalContext(userId),
    getPendingStepsForUser(user),
    safeCount(Classroom, { isActive: true }),
    safeCount(Event, { isCancelled: false, startAt: { $gte: new Date() } }),
    safeCount(LostFoundItem, { status: 'reported' }),
  ]);

  let needsMyAction = [...pendingApprovals];
  const myWork = {
    myRequests: role === 'admin' ? [] : await getOwnSubmittedRequests(userId, user),
    assignedItems: [],
    menteeRequests: [],
    todayClasses: [],
    upcomingClasses: [],
  };
  let summary = [];
  let legacyExtras = {};
  let stats = {};

  // 1. System Admin — strictly IT accounts, settings & audit logs; ZERO grievance/student content
  if (dashboardKey === 'admin') {
    const [totalUsers, activeUsers, auditLogsCount, activeRulesCount, activePoliciesCount] =
      await Promise.all([
        safeCount(User),
        safeCount(User, { isActive: true }),
        safeCount(AuditLog),
        safeCount(WorkflowRule, { isActive: true }),
        safeCount(Policy, { isActive: true }),
      ]);

    needsMyAction = [];
    myWork.myRequests = [];
    summary = [
      { key: 'totalUsers', label: 'Campus Accounts', value: totalUsers, tone: 'brand' },
      { key: 'activeUsers', label: 'Active Accounts', value: activeUsers, tone: 'emerald' },
      { key: 'activeRulesCount', label: 'Approval Rules', value: activeRulesCount, tone: 'teal' },
      { key: 'auditLogsCount', label: 'System Log Entries', value: auditLogsCount, tone: 'slate' },
    ];
    stats = {
      totalUsers,
      activeUsers,
      totalClassrooms,
      auditLogsCount,
      activeRulesCount,
      activePoliciesCount,
    };
  }

  // 2. Managing Trust Member — aggregate governance + high-value approvals only; ZERO student-level data
  else if (dashboardKey === 'management') {
    summary = [
      { key: 'highValuePending', label: 'Awaiting Trust Sanction', value: pendingApprovals.length, tone: 'amber' },
      { key: 'totalClassrooms', label: 'Active Classrooms', value: totalClassrooms, tone: 'brand' },
      { key: 'activeEvents', label: 'Campus Events', value: activeEventsCount, tone: 'teal' },
      { key: 'myRequests', label: 'My Submissions', value: myWork.myRequests.length, tone: 'emerald' },
    ];
    stats = {
      totalClassrooms,
      activeEvents: activeEventsCount,
      pendingApprovals: pendingApprovals.length,
      pendingBookings: 0,
      openComplaints: 0,
      escalatedComplaints: 0,
      reportedLostFound: 0,
    };
    legacyExtras = { pendingBookingsList: [], recentComplaints: [] };
  }

  // 3. Student / CR — strictly own classes, own complaints/requests, own event registrations
  else if (dashboardKey === 'student') {
    const [schedule, myComplaints, myRegistrations] = await Promise.all([
      getClassSchedule(
        {
          department: user.department || 'ISE',
          ...(user.year && { year: user.year }),
        },
        todayDay,
        'classroom faculty'
      ),
      hasLiveDbOrMock(Complaint.find)
        ? Complaint.find({ raisedBy: userId }).sort({ createdAt: -1 }).limit(5)
        : Promise.resolve([]),
      hasLiveDbOrMock(EventRegistration.find)
        ? EventRegistration.find({ user: userId, status: { $in: ['registered', 'waitlisted'] } })
            .populate('event')
            .limit(5)
        : Promise.resolve([]),
    ]);

    // Pending requester repair confirmation steps go into needsMyAction
    myWork.todayClasses = schedule.todayClasses;
    myWork.upcomingClasses = schedule.upcomingClasses;
    myWork.myComplaints = myComplaints;
    myWork.myRegistrations = myRegistrations;

    summary = [
      { key: 'todayClassesCount', label: "Today's Classes", value: schedule.todayClasses.length, tone: 'brand' },
      { key: 'myRequestsCount', label: 'My Requests', value: myWork.myRequests.length || myComplaints.length, tone: 'emerald' },
      { key: 'myRegistrationsCount', label: 'Event RSVPs', value: myRegistrations.length, tone: 'pink' },
      { key: 'activeEvents', label: 'Upcoming Events', value: activeEventsCount, tone: 'teal' },
    ];
    stats = {
      todayClassesCount: schedule.todayClasses.length,
      myComplaintsCount: myComplaints.length,
      myRequestsCount: myWork.myRequests.length,
      myRegistrationsCount: myRegistrations.length,
      activeEvents: activeEventsCount,
    };
    legacyExtras = {
      todayClasses: schedule.todayClasses,
      upcomingClasses: schedule.upcomingClasses,
      myComplaints,
      myRegistrations,
    };
  }

  // 4. CA, TG, Faculty, & Dept Placement Coordinator — own classes + assigned mentees only (non-sensitive)
  else if (['ca', 'tg', 'faculty', 'placement_coordinator'].includes(dashboardKey)) {
    const demoPersonas = await resolveDemoPersonaUsers(user);
    const personaIds = demoPersonas.map((p) => p._id);
    const assignedStudentIds =
      Array.isArray(user.assignedStudents) && user.assignedStudents.length > 0
        ? user.assignedStudents
        : demoPersonas.flatMap((p) => p.assignedStudents || []);
    const classLookupFilter =
      user.demoRoleSwitched && isDemoSwitcherEmail(user.email)
        ? { department: user.department || 'ISE' }
        : { faculty: userId };

    const [schedule, myBookings, myEvents, menteeRequests] = await Promise.all([
      getClassSchedule(classLookupFilter, todayDay, 'classroom'),
      hasLiveDbOrMock(RoomBooking.find)
        ? RoomBooking.find({
            requestedBy: personaIds.length ? { $in: [userId, ...personaIds] } : userId,
          })
            .sort({ createdAt: -1 })
            .limit(5)
            .populate('classroom')
        : Promise.resolve([]),
      hasLiveDbOrMock(Event.find)
        ? Event.find({
            organizer: personaIds.length ? { $in: [userId, ...personaIds] } : userId,
            isCancelled: false,
            startAt: { $gte: new Date() },
          })
            .sort({ startAt: 1 })
            .limit(5)
        : Promise.resolve([]),
      ['ca', 'tg'].includes(dashboardKey) &&
      assignedStudentIds.length > 0 &&
      hasLiveDbOrMock(Request.find)
        ? Request.find({
            requester: { $in: assignedStudentIds },
            isSensitive: { $ne: true },
          })
            .populate('requester', 'name rollNo department')
            .sort({ createdAt: -1 })
            .limit(8)
        : Promise.resolve([]),
    ]);

    myWork.todayClasses = schedule.todayClasses;
    myWork.upcomingClasses = schedule.upcomingClasses;
    myWork.myBookings = myBookings;
    myWork.myEvents = myEvents;
    myWork.menteeRequests = menteeRequests;

    summary = [
      { key: 'pendingApprovals', label: 'Needs My Action', value: needsMyAction.length, tone: 'amber' },
      { key: 'todayClassesCount', label: "Today's Lectures", value: schedule.todayClasses.length, tone: 'brand' },
      ...(dashboardKey === 'ca' || dashboardKey === 'tg'
        ? [{ key: 'menteesCount', label: 'Assigned Mentees', value: assignedStudentIds.length, tone: 'purple' }]
        : [{ key: 'myEventsCount', label: 'My Events', value: myEvents.length, tone: 'teal' }]),
      { key: 'myBookingsCount', label: 'My Room Bookings', value: myBookings.length, tone: 'emerald' },
    ];
    stats = {
      todayClassesCount: schedule.todayClasses.length,
      totalClassrooms,
      activeEvents: activeEventsCount,
      myEventsCount: myEvents.length,
      pendingApprovals: needsMyAction.length,
      assignedMenteesCount: assignedStudentIds.length,
    };
    legacyExtras = {
      todayClasses: schedule.todayClasses,
      upcomingClasses: schedule.upcomingClasses,
      myBookings,
      myEvents,
    };
  }

  // 5. Security (Officer & Guard) — Gate passes, On-campus visitors, Lost & Found handovers ONLY
  else if (['security_officer', 'guard'].includes(dashboardKey)) {
    const [onCampusCount, expectedCount, recentScans, foundItemsGate] = await Promise.all([
      safeCount(Visitor, { status: 'checked_in' }),
      safeCount(Visitor, { status: 'expected' }),
      hasLiveDbOrMock(Visitor.find)
        ? Visitor.find().sort({ updatedAt: -1 }).limit(6).populate('personToMeet')
        : Promise.resolve([]),
      hasLiveDbOrMock(LostFoundItem.find)
        ? LostFoundItem.find({ type: 'found', status: 'reported' }).sort({ createdAt: -1 }).limit(5)
        : Promise.resolve([]),
    ]);

    if (dashboardKey === 'guard' && needsMyAction.length === 0) {
      // Expected gate visitors awaiting check-in
      const expectedItems = (recentScans || [])
        .filter((v) => v.status === 'expected')
        .map((v) => ({
          id: v._id,
          kind: 'visitor_checkin',
          title: `Check-in: ${v.name}`,
          subtitle: `Host: ${v.personToMeet?.name || 'Campus'} · Pass ${v.passCode}`,
          deadline: v.expectedDate,
          createdAt: v.createdAt,
          escalated: false,
          link: '/m3/visitors/scan',
        }));
      needsMyAction.push(...expectedItems);
    }

    myWork.assignedItems = recentScans;
    summary = [
      { key: 'onCampusVisitors', label: 'Visitors On-Campus', value: onCampusCount, tone: 'emerald' },
      { key: 'expectedVisitors', label: 'Expected at Gate', value: expectedCount, tone: 'brand' },
      { key: 'reportedFoundItems', label: 'Found Items at Gate', value: foundItemsGate.length, tone: 'purple' },
      { key: 'pendingSecurityApprovals', label: 'Pending Verifications', value: pendingApprovals.length, tone: 'amber' },
    ];
    stats = {
      onCampusVisitors: onCampusCount,
      expectedVisitors: expectedCount,
      reportedFoundItems: foundItemsGate.length,
    };
    legacyExtras = { recentScans, foundItemsGate };
  }

  // 6. Canteen (Manager, Counter Staff, Kitchen Staff) — Scoped ONLY to Canteen sector requests/orders
  else if (['canteen_manager', 'counter_staff', 'kitchen_staff'].includes(dashboardKey)) {
    const [sectorRequests, activeOrders] = await Promise.all([
      hasLiveDbOrMock(Request.find)
        ? Request.find({
            $or: [{ sector: 'canteen' }, { department: 'canteen' }, { type: 'canteen_complaint' }],
            isSensitive: { $ne: true },
          })
            .populate('requester', 'name department')
            .sort({ createdAt: 1 })
            .limit(10)
        : Promise.resolve([]),
      hasLiveDbOrMock(CanteenOrder.find)
        ? CanteenOrder.find({
            status: { $in: ['Placed', 'Accepted', 'Preparing', 'Ready'] },
          })
            .populate('user', 'name department')
            .sort({ createdAt: 1 })
            .limit(15)
        : Promise.resolve([]),
    ]);

    const openCanteenItems = (sectorRequests || []).filter((r) =>
      ['submitted', 'in_review', 'escalated'].includes(r.status)
    );
    myWork.assignedItems = [...(activeOrders || []), ...(sectorRequests || [])];

    for (const ord of activeOrders || []) {
      needsMyAction.push({
        id: ord._id,
        kind: 'canteen_order',
        requestId: ord.token,
        targetId: ord._id,
        title: `Order ${ord.token} (₹${ord.total}) · ${ord.status}`,
        subtitle: `Pickup ${ord.pickupTime} · ${ord.paymentStatus} (${ord.paymentMethod})`,
        deadline: null,
        createdAt: ord.createdAt,
        escalated: false,
        link: '/canteen/manage',
      });
    }

    if (dashboardKey !== 'canteen_manager') {
      // Counter & Kitchen staff see operational canteen requests sorted oldest first
      for (const r of openCanteenItems) {
        if (!needsMyAction.some((a) => String(a.targetId) === String(r._id))) {
          needsMyAction.push({
            id: r._id,
            kind: 'canteen_item',
            requestId: r.requestId,
            targetId: r._id,
            title: r.title,
            subtitle: `${r.type.replace(/_/g, ' ')} · ${r.requester?.name || 'Campus'}`,
            deadline: r.deadline,
            createdAt: r.createdAt,
            escalated: r.escalated,
            link: `/requests/${r._id}`,
          });
        }
      }
    }

    summary = [
      { key: 'needsAction', label: 'Pending Queue', value: needsMyAction.length, tone: 'amber' },
      { key: 'activeOrders', label: 'Active Canteen Orders', value: (activeOrders || []).length, tone: 'emerald' },
      { key: 'openCanteen', label: 'Open Canteen Requests', value: openCanteenItems.length, tone: 'brand' },
      { key: 'totalCanteen', label: 'Recent Activity', value: (sectorRequests || []).length + (activeOrders || []).length, tone: 'teal' },
    ];
    stats = {
      activeCanteenOrders: (activeOrders || []).length,
      openCanteenItems: openCanteenItems.length,
      pendingApprovals: pendingApprovals.length,
    };
  }

  // 7. Maintenance Supervisor, Maintenance Worker & IT Support — Scoped to assigned tickets / maintenance SLA queue
  else if (['maintenance_supervisor', 'maintenance_worker'].includes(dashboardKey)) {
    const demoPersonas = await resolveDemoPersonaUsers(user);
    const workerIds = [userId, ...demoPersonas.map((p) => p._id)];
    const ticketFilter =
      dashboardKey === 'maintenance_supervisor'
        ? { status: { $in: ['submitted', 'assigned', 'in_progress'] } }
        : {
            assignedTo: demoPersonas.length ? { $in: workerIds } : userId,
            status: { $in: ['assigned', 'in_progress'] },
          };

    const [assignedCount, inProgressCount, overdueCount, assignedList] = await Promise.all([
      safeCount(Complaint, {
        assignedTo: demoPersonas.length ? { $in: workerIds } : userId,
        status: 'assigned',
      }),
      safeCount(Complaint, {
        assignedTo: demoPersonas.length ? { $in: workerIds } : userId,
        status: 'in_progress',
      }),
      safeCount(Complaint, {
        ...(dashboardKey === 'maintenance_worker'
          ? { assignedTo: demoPersonas.length ? { $in: workerIds } : userId }
          : {}),
        escalated: true,
      }),
      hasLiveDbOrMock(Complaint.find)
        ? Complaint.find(ticketFilter).sort({ slaDueAt: 1, createdAt: 1 }).limit(10)
        : Promise.resolve([]),
    ]);

    myWork.assignedItems = assignedList || [];
    for (const t of assignedList || []) {
      needsMyAction.push({
        id: t._id,
        kind: 'maintenance_ticket',
        title: `${t.ticketId || 'Ticket'}: ${t.category || 'Repair'} (${t.building || ''} ${t.room || ''})`,
        subtitle: `Priority: ${t.priority} · Status: ${t.status}`,
        deadline: t.slaDueAt,
        createdAt: t.createdAt,
        escalated: Boolean(t.escalated),
        link: `/m4/complaints/${t._id}`,
      });
    }

    summary = [
      { key: 'assignedTasks', label: 'Assigned Work Orders', value: assignedCount, tone: 'brand' },
      { key: 'inProgressTasks', label: 'In Progress', value: inProgressCount, tone: 'amber' },
      { key: 'overdueTasks', label: 'Escalated / Overdue', value: overdueCount, tone: 'rose' },
    ];
    stats = { assignedTasks: assignedCount, inProgressTasks: inProgressCount, overdueTasks: overdueCount };
    legacyExtras = { assignedList };
  }

  // 8. Sector Light & Specialized Queues (Library, Placement, Hostel)
  else if (
    ['librarian', 'library_staff', 'tpo', 'chief_warden', 'warden', 'hostel_office'].includes(
      dashboardKey
    )
  ) {
    const sectorFilter = {
      isSensitive: { $ne: true },
      $or: [
        { sector: userSector },
        { department: user.department },
        ...(userSector === 'hostel' ? [{ type: { $in: ['hostel_leave', 'hostel_complaint'] } }] : []),
        ...(userSector === 'library' ? [{ type: 'library_book' }] : []),
        ...(userSector === 'placement' ? [{ type: 'placement_activity' }] : []),
      ],
    };

    // Hostel Warden / Block isolation: if assignedClass / hostel block is set, filter block-matched items
    const sectorRequests = hasLiveDbOrMock(Request.find)
      ? await Request.find(sectorFilter)
          .populate('requester', 'name department')
          .sort({ createdAt: 1 })
          .limit(12)
      : [];

    const scopedSectorRequests =
      dashboardKey === 'warden' && user.assignedClass
        ? sectorRequests.filter(
            (r) =>
              !r.details?.hostelBlock ||
              r.details.hostelBlock.toLowerCase() === user.assignedClass.toLowerCase()
          )
        : sectorRequests;

    myWork.assignedItems = scopedSectorRequests;
    const openSectorItems = scopedSectorRequests.filter((r) =>
      ['submitted', 'in_review', 'escalated'].includes(r.status)
    );
    const openCount = openSectorItems.length;

    if (user.demoRoleSwitched && isDemoSwitcherEmail(user.email)) {
      for (const sr of openSectorItems) {
        if (!needsMyAction.some((a) => String(a.targetId) === String(sr._id))) {
          needsMyAction.push({
            id: sr._id,
            kind: 'sector_item',
            requestId: sr.requestId,
            targetId: sr._id,
            title: sr.title,
            subtitle: `${(sr.type || '').replace(/_/g, ' ')} · ${sr.requester?.name || 'Campus'}`,
            deadline: sr.deadline,
            createdAt: sr.createdAt,
            escalated: Boolean(sr.escalated),
            link: `/requests/${sr._id}`,
          });
        }
      }
    }

    summary = [
      { key: 'needsAction', label: 'Needs My Action', value: needsMyAction.length, tone: 'amber' },
      { key: 'openSectorQueue', label: `Open ${userSector || 'Sector'} Queue`, value: openCount, tone: 'brand' },
      { key: 'mySubmissions', label: 'My Submissions', value: myWork.myRequests.length, tone: 'emerald' },
    ];
    stats = {
      pendingApprovals: needsMyAction.length,
      openSectorQueue: openCount,
    };
  }

  // 9. Grievance Committee Member — strictly assigned grievance cases only
  else if (dashboardKey === 'grievance_member') {
    summary = [
      { key: 'assignedGrievances', label: 'Assigned Cases', value: needsMyAction.length, tone: 'rose' },
      { key: 'mySubmissions', label: 'My Submissions', value: myWork.myRequests.length, tone: 'brand' },
    ];
    stats = {
      pendingApprovals: needsMyAction.length,
    };
  }

  // 10. Principal, Dean, HOD, & Office Hierarchy (AO, Office Superintendent, Clerk/Registrar, PA to Principal)
  else {
    const isPrincipalScope = dashboardKey === 'principal';
    const isHodScope = dashboardKey === 'hod';

    const complaintScopeFilter = { status: { $nin: ['resolved', 'closed'] } };
    const deptRequests =
      isHodScope && hasLiveDbOrMock(Request.find)
        ? await Request.find({
            department: user.department,
            isSensitive: { $ne: true },
          })
            .populate('requester', 'name department')
            .sort({ createdAt: -1 })
            .limit(8)
        : [];

    const [pendingBookings, openComplaints, escalatedComplaints, pendingBookingsList, recentComplaints] =
      await Promise.all([
        safeCount(RoomBooking, { status: 'pending' }),
        safeCount(Complaint, complaintScopeFilter),
        safeCount(Complaint, { escalated: true }),
        hasLiveDbOrMock(RoomBooking.find)
          ? RoomBooking.find({ status: 'pending' })
              .sort({ date: 1 })
              .limit(5)
              .populate('classroom', 'roomNo')
              .populate('requestedBy', 'name')
          : Promise.resolve([]),
        // PRIVACY RULE: Principal sees open grievances ONLY as a count (never raw complaint list)
        isPrincipalScope || !hasLiveDbOrMock(Complaint.find)
          ? Promise.resolve([])
          : Complaint.find(complaintScopeFilter)
              .sort({ createdAt: -1 })
              .limit(5)
              .populate('raisedBy', 'name department'),
      ]);

    const hodScopedComplaints = isHodScope
      ? (recentComplaints || []).filter(
          (c) =>
            !user.department ||
            !c.raisedBy?.department ||
            c.raisedBy.department.toLowerCase() === user.department.toLowerCase()
        )
      : recentComplaints;

    if (dashboardKey === 'pa_principal' || dashboardKey === 'principal' || dashboardKey === 'dean') {
      myWork.assignedItems = (pendingBookingsList || []).slice(0, 5);
    } else if (isHodScope) {
      myWork.assignedItems = deptRequests;
    } else if (['admin_officer', 'office_superintendent', 'office_clerk'].includes(dashboardKey)) {
      const officeRequests = hasLiveDbOrMock(Request.find)
        ? await Request.find({
            $or: [{ sector: 'office' }, { type: { $in: ['certificate_request', 'purchase'] } }],
            isSensitive: { $ne: true },
          })
            .populate('requester', 'name department')
            .sort({ createdAt: -1 })
            .limit(8)
        : [];
      myWork.assignedItems = officeRequests || [];
    }

    summary = [
      { key: 'needsAction', label: 'Needs My Action', value: needsMyAction.length, tone: 'amber' },
      { key: 'pendingBookings', label: 'Pending Room Bookings', value: pendingBookings, tone: 'brand' },
      ...(isPrincipalScope
        ? [
            {
              key: 'openGrievancesCount',
              label: 'Open Grievances (Count Only)',
              value: openComplaints,
              tone: 'rose',
            },
            {
              key: 'escalatedCount',
              label: 'Escalated Items',
              value: escalatedComplaints,
              tone: 'rose',
            },
          ]
        : [
            { key: 'openTickets', label: 'Open Tickets', value: hodScopedComplaints.length, tone: 'rose' },
            { key: 'activeEvents', label: 'Upcoming Events', value: activeEventsCount, tone: 'teal' },
          ]),
    ];

    stats = {
      totalClassrooms,
      activeEvents: activeEventsCount,
      pendingBookings,
      openComplaints: isPrincipalScope ? openComplaints : hodScopedComplaints.length,
      openGrievancesCount: openComplaints,
      escalatedComplaints,
      reportedLostFound: reportedLostFoundCount,
    };
    legacyExtras = {
      pendingBookingsList,
      recentComplaints: isPrincipalScope ? [] : hodScopedComplaints,
    };
  }

  return {
    role,
    designation: user.designation || '',
    department: user.department || '',
    dashboardKey,
    variant,
    scopeLabel,
    needsMyAction: sortActionItemsUrgentFirst(needsMyAction),
    myWork,
    summary,
    global,
    stats,
    ...legacyExtras,
  };
};
