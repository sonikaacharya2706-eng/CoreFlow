import React, { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { ROUTE_PERMISSIONS } from './app/permissions';

// Layouts
import DashboardLayout from './layouts/DashboardLayout';
import AuthLayout from './layouts/AuthLayout';
import ProtectedRoute from './components/ProtectedRoute';

// Public Pages
import LandingPage from './pages/LandingPage';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';

// Common / Shared Pages
import Dashboard from './pages/Dashboard';
import Profile from './pages/shared/Profile';
import NotificationsPage from './pages/shared/NotificationsPage';
import GlobalSearchPage from './pages/shared/GlobalSearchPage';

// M1 Pages
import RoomStatusBoard from './pages/m1/RoomStatusBoard';
import FreeRoomFinder from './pages/m1/FreeRoomFinder';
import TimetableViewer from './pages/m1/TimetableViewer';
import TimetableManager from './pages/m1/TimetableManager';
import MySchedule from './pages/m1/MySchedule';
import RoomBookings from './pages/m1/RoomBookings';

// M2 Pages
import LostFoundBoard from './pages/m2/LostFoundBoard';
import ReportItem from './pages/m2/ReportItem';
import ItemDetail from './pages/m2/ItemDetail';
import AdminModeration from './pages/m2/AdminModeration';

// M3 Pages
import FacultyLiveClass from './pages/m3/FacultyLiveClass';
import StudentScanQR from './pages/m3/StudentScanQR';
import MyAttendance from './pages/m3/MyAttendance';
import AttendanceReports from './pages/m3/AttendanceReports';
import VisitorRegister from './pages/m3/VisitorRegister';
import VisitorScanner from './pages/m3/VisitorScanner';
import VisitorsOnCampus from './pages/m3/VisitorsOnCampus';

// M4 Pages
import RaiseComplaint from './pages/m4/RaiseComplaint';
import MyComplaints from './pages/m4/MyComplaints';
import ComplaintDetail from './pages/m4/ComplaintDetail';
import ComplaintManager from './pages/m4/ComplaintManager';
import MaintenanceTaskBoard from './pages/m4/MaintenanceTaskBoard';
import ComplaintAnalytics from './pages/m4/ComplaintAnalytics';

// M5 Pages
import EventCalendarList from './pages/m5/EventCalendarList';
import EventDetail from './pages/m5/EventDetail';
import CreateEditEvent from './pages/m5/CreateEditEvent';
import MyEvents from './pages/m5/MyEvents';
import EventCheckin from './pages/m5/EventCheckin';

// Admin Pages
import UserManagement from './pages/admin/UserManagement';
import AuditLogs from './pages/admin/AuditLogs';

const guard = (routePath, element) => (
  <ProtectedRoute permission={ROUTE_PERMISSIONS[routePath]}>{element}</ProtectedRoute>
);

function App() {
  const { fetchMe, token } = useAuthStore();

  useEffect(() => {
    if (token) {
      fetchMe();
    }
  }, [token, fetchMe]);

  return (
    <Routes>
      {/* Public Pages */}
      <Route path="/" element={<LandingPage />} />

      {/* Auth Routes */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
      </Route>

      {/* Protected App Routes */}
      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={guard('/dashboard', <Dashboard />)} />
        <Route path="/profile" element={guard('/profile', <Profile />)} />
        <Route path="/notifications" element={guard('/notifications', <NotificationsPage />)} />
        <Route path="/search" element={guard('/search', <GlobalSearchPage />)} />

        {/* M1: Rooms & Timetable */}
        <Route path="/m1/rooms/status" element={guard('/m1/rooms/status', <RoomStatusBoard />)} />
        <Route path="/m1/rooms/finder" element={guard('/m1/rooms/finder', <FreeRoomFinder />)} />
        <Route path="/m1/timetable" element={guard('/m1/timetable', <TimetableViewer />)} />
        <Route path="/m1/my-schedule" element={guard('/m1/my-schedule', <MySchedule />)} />
        <Route path="/m1/bookings" element={guard('/m1/bookings', <RoomBookings />)} />
        <Route path="/m1/timetable/manage" element={guard('/m1/timetable/manage', <TimetableManager />)} />

        {/* M2: Lost & Found (Locked down via permissions.js) */}
        <Route path="/m2/board" element={guard('/m2/board', <LostFoundBoard />)} />
        <Route path="/m2/report" element={guard('/m2/report', <ReportItem />)} />
        <Route path="/m2/items/:id" element={guard('/m2/items/:id', <ItemDetail />)} />
        <Route path="/m2/moderation" element={guard('/m2/moderation', <AdminModeration />)} />

        {/* M3: Attendance & Visitors (Visitors On Campus locked down via permissions.js) */}
        <Route path="/m3/faculty/live" element={guard('/m3/faculty/live', <FacultyLiveClass />)} />
        <Route path="/m3/student/scan" element={guard('/m3/student/scan', <StudentScanQR />)} />
        <Route path="/m3/student/my-attendance" element={guard('/m3/student/my-attendance', <MyAttendance />)} />
        <Route path="/m3/reports" element={guard('/m3/reports', <AttendanceReports />)} />
        <Route path="/m3/visitors/register" element={guard('/m3/visitors/register', <VisitorRegister />)} />
        <Route path="/m3/visitors/scan" element={guard('/m3/visitors/scan', <VisitorScanner />)} />
        <Route path="/m3/visitors/on-campus" element={guard('/m3/visitors/on-campus', <VisitorsOnCampus />)} />

        {/* M4: Maintenance & Complaints (Complaint detail locked down; admin excluded) */}
        <Route path="/m4/raise" element={guard('/m4/raise', <RaiseComplaint />)} />
        <Route path="/m4/my-complaints" element={guard('/m4/my-complaints', <MyComplaints />)} />
        <Route path="/m4/complaints/:id" element={guard('/m4/complaints/:id', <ComplaintDetail />)} />
        <Route path="/m4/manager" element={guard('/m4/manager', <ComplaintManager />)} />
        <Route path="/m4/maintenance-board" element={guard('/m4/maintenance-board', <MaintenanceTaskBoard />)} />
        <Route path="/m4/analytics" element={guard('/m4/analytics', <ComplaintAnalytics />)} />

        {/* M5: Events */}
        <Route path="/m5/events" element={guard('/m5/events', <EventCalendarList />)} />
        <Route path="/m5/events/:id" element={guard('/m5/events/:id', <EventDetail />)} />
        <Route path="/m5/manage" element={guard('/m5/manage', <CreateEditEvent />)} />
        <Route path="/m5/my-events" element={guard('/m5/my-events', <MyEvents />)} />
        <Route path="/m5/events/:id/checkin" element={guard('/m5/events/:id/checkin', <EventCheckin />)} />
        <Route path="/m5/checkin" element={guard('/m5/checkin', <EventCheckin />)} />

        {/* Administration */}
        <Route path="/admin/users" element={guard('/admin/users', <UserManagement />)} />
        <Route path="/admin/audit-logs" element={guard('/admin/audit-logs', <AuditLogs />)} />
      </Route>

      {/* Catch-all redirect to / */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
