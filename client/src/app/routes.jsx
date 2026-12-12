import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ROUTE_PERMISSIONS } from './permissions';

// Layouts & Guards
import DashboardLayout from '../layouts/DashboardLayout';
import AuthLayout from '../layouts/AuthLayout';
import ProtectedRoute from '../components/ProtectedRoute';

// Public & Auth Pages
import LandingPage from '../pages/LandingPage';
import Login from '../pages/auth/Login';
import Register from '../pages/auth/Register';
import ForgotPassword from '../pages/auth/ForgotPassword';
import ResetPassword from '../pages/auth/ResetPassword';

// Home & Shared Pages
import HomePage from '../home/HomePage';
import Profile from '../pages/shared/Profile';
import NotificationsPage from '../pages/shared/NotificationsPage';
import GlobalSearchPage from '../pages/shared/GlobalSearchPage';

// Requests, Approvals, Insights & Admin Workflow Views
import NewRequestPage from '../features/requests/NewRequestPage';
import MyRequestsPage from '../features/requests/MyRequestsPage';
import RequestDetailPage from '../features/requests/RequestDetailPage';
import ApprovalsView from '../features/approvals/ApprovalsView';
import InsightsView from '../features/insights/InsightsView';
import ApprovalRulesPage from '../features/admin/ApprovalRulesPage';
import AdminWorkflowPlaceholder from '../features/admin/AdminWorkflowPlaceholder';
import CanteenMenuOrderPage from '../features/canteen/CanteenMenuOrderPage';
import CanteenStaffConsolePage from '../features/canteen/CanteenStaffConsolePage';
import CanteenSalesReportPage from '../features/canteen/CanteenSalesReportPage';

// Rooms & Timetable
import RoomStatusBoard from '../pages/m1/RoomStatusBoard';
import FreeRoomFinder from '../pages/m1/FreeRoomFinder';
import TimetableViewer from '../pages/m1/TimetableViewer';
import TimetableManager from '../pages/m1/TimetableManager';
import MySchedule from '../pages/m1/MySchedule';
import RoomBookings from '../pages/m1/RoomBookings';

// Lost & Found
import LostFoundBoard from '../pages/m2/LostFoundBoard';
import ReportItem from '../pages/m2/ReportItem';
import ItemDetail from '../pages/m2/ItemDetail';
import AdminModeration from '../pages/m2/AdminModeration';

// Attendance & Visitors
import FacultyLiveClass from '../pages/m3/FacultyLiveClass';
import StudentScanQR from '../pages/m3/StudentScanQR';
import MyAttendance from '../pages/m3/MyAttendance';
import AttendanceReports from '../pages/m3/AttendanceReports';
import VisitorRegister from '../pages/m3/VisitorRegister';
import VisitorScanner from '../pages/m3/VisitorScanner';
import VisitorsOnCampus from '../pages/m3/VisitorsOnCampus';

// Requests / Complaints / Maintenance
import RaiseComplaint from '../pages/m4/RaiseComplaint';
import MyComplaints from '../pages/m4/MyComplaints';
import ComplaintDetail from '../pages/m4/ComplaintDetail';
import ComplaintManager from '../pages/m4/ComplaintManager';
import MaintenanceTaskBoard from '../pages/m4/MaintenanceTaskBoard';
import ComplaintAnalytics from '../pages/m4/ComplaintAnalytics';

// Events
import EventCalendarList from '../pages/m5/EventCalendarList';
import EventDetail from '../pages/m5/EventDetail';
import CreateEditEvent from '../pages/m5/CreateEditEvent';
import MyEvents from '../pages/m5/MyEvents';
import EventCheckin from '../pages/m5/EventCheckin';

// Administration
import UserManagement from '../pages/admin/UserManagement';
import AuditLogs from '../pages/admin/AuditLogs';

const guard = (routePath, element) => (
  <ProtectedRoute permission={ROUTE_PERMISSIONS[routePath]}>{element}</ProtectedRoute>
);

const AppRoutes = () => (
  <Routes>
    {/* Public Signed-Out Pages */}
    <Route path="/" element={<LandingPage />} />

    <Route element={<AuthLayout />}>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password/:token" element={<ResetPassword />} />
    </Route>

    {/* Authenticated App Routes */}
    <Route
      element={
        <ProtectedRoute>
          <DashboardLayout />
        </ProtectedRoute>
      }
    >
      <Route path="/home" element={guard('/home', <HomePage />)} />
      <Route path="/dashboard" element={<Navigate to="/home" replace />} />
      <Route path="/profile" element={guard('/profile', <Profile />)} />
      <Route path="/notifications" element={guard('/notifications', <NotificationsPage />)} />
      <Route path="/search" element={guard('/search', <GlobalSearchPage />)} />

      {/* Unified Requests */}
      <Route path="/requests/new" element={guard('/requests/new', <NewRequestPage />)} />
      <Route path="/requests/mine" element={guard('/requests/mine', <MyRequestsPage />)} />
      <Route path="/requests/:id" element={guard('/requests/:id', <RequestDetailPage />)} />

      {/* Approvals */}
      <Route path="/approvals/pending" element={guard('/approvals/pending', <ApprovalsView mode="pending" />)} />
      <Route path="/approvals/history" element={guard('/approvals/history', <ApprovalsView mode="history" />)} />
      <Route path="/approvals/delegation" element={guard('/approvals/delegation', <ApprovalsView mode="delegation" />)} />

      {/* Insights */}
      <Route path="/insights/department" element={guard('/insights/department', <InsightsView scope="department" />)} />
      <Route path="/insights/institution" element={guard('/insights/institution', <InsightsView scope="institution" />)} />

      {/* Rooms & Timetable */}
      <Route path="/m1/rooms/status" element={guard('/m1/rooms/status', <RoomStatusBoard />)} />
      <Route path="/m1/rooms/finder" element={guard('/m1/rooms/finder', <FreeRoomFinder />)} />
      <Route path="/m1/timetable" element={guard('/m1/timetable', <TimetableViewer />)} />
      <Route path="/m1/my-schedule" element={guard('/m1/my-schedule', <MySchedule />)} />
      <Route path="/m1/bookings" element={guard('/m1/bookings', <RoomBookings />)} />
      <Route path="/m1/timetable/manage" element={guard('/m1/timetable/manage', <TimetableManager />)} />

      {/* Lost & Found */}
      <Route path="/m2/board" element={guard('/m2/board', <LostFoundBoard />)} />
      <Route path="/m2/report" element={guard('/m2/report', <ReportItem />)} />
      <Route path="/m2/items/:id" element={guard('/m2/items/:id', <ItemDetail />)} />
      <Route path="/m2/moderation" element={guard('/m2/moderation', <AdminModeration />)} />

      {/* Attendance & Visitors */}
      <Route path="/m3/faculty/live" element={guard('/m3/faculty/live', <FacultyLiveClass />)} />
      <Route path="/m3/student/scan" element={guard('/m3/student/scan', <StudentScanQR />)} />
      <Route path="/m3/student/my-attendance" element={guard('/m3/student/my-attendance', <MyAttendance />)} />
      <Route path="/m3/reports" element={guard('/m3/reports', <AttendanceReports />)} />
      <Route path="/m3/visitors/register" element={guard('/m3/visitors/register', <VisitorRegister />)} />
      <Route path="/m3/visitors/scan" element={guard('/m3/visitors/scan', <VisitorScanner />)} />
      <Route path="/m3/visitors/on-campus" element={guard('/m3/visitors/on-campus', <VisitorsOnCampus />)} />

      {/* Requests / Complaints / Maintenance */}
      <Route path="/m4/raise" element={guard('/m4/raise', <RaiseComplaint />)} />
      <Route path="/m4/my-complaints" element={guard('/m4/my-complaints', <MyComplaints />)} />
      <Route path="/m4/complaints/:id" element={guard('/m4/complaints/:id', <ComplaintDetail />)} />
      <Route path="/m4/manager" element={guard('/m4/manager', <ComplaintManager />)} />
      <Route path="/m4/maintenance-board" element={guard('/m4/maintenance-board', <MaintenanceTaskBoard />)} />
      <Route path="/m4/analytics" element={guard('/m4/analytics', <ComplaintAnalytics />)} />

      {/* Events */}
      <Route path="/m5/events" element={guard('/m5/events', <EventCalendarList />)} />
      <Route path="/m5/events/:id" element={guard('/m5/events/:id', <EventDetail />)} />
      <Route path="/m5/manage" element={guard('/m5/manage', <CreateEditEvent />)} />
      <Route path="/m5/my-events" element={guard('/m5/my-events', <MyEvents />)} />
      <Route path="/m5/events/:id/checkin" element={guard('/m5/events/:id/checkin', <EventCheckin />)} />
      <Route path="/m5/checkin" element={guard('/m5/checkin', <EventCheckin />)} />

      {/* Canteen Ordering (Unified Order Food + My Orders & Live Token Tracker) */}
      <Route path="/canteen" element={guard('/canteen', <CanteenMenuOrderPage initialTab="menu" />)} />
      <Route path="/canteen/order" element={guard('/canteen/order', <CanteenMenuOrderPage initialTab="menu" />)} />
      <Route path="/canteen/menu" element={guard('/canteen/menu', <CanteenMenuOrderPage initialTab="menu" />)} />
      <Route path="/canteen/my-orders" element={guard('/canteen/my-orders', <CanteenMenuOrderPage initialTab="orders" />)} />
      <Route path="/canteen/manage" element={guard('/canteen/manage', <CanteenStaffConsolePage />)} />
      <Route path="/canteen/reports" element={guard('/canteen/reports', <CanteenSalesReportPage />)} />

      {/* Administration */}
      <Route path="/admin/users" element={guard('/admin/users', <UserManagement />)} />
      <Route path="/admin/approval-rules" element={guard('/admin/approval-rules', <ApprovalRulesPage />)} />
      <Route path="/admin/policies" element={guard('/admin/policies', <AdminWorkflowPlaceholder section="policies" />)} />
      <Route path="/admin/audit-logs" element={guard('/admin/audit-logs', <AuditLogs />)} />
    </Route>

    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);

export default AppRoutes;
