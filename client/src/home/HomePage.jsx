import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import api from '../api/axios';
import Button from '../components/common/Button';
import LoadingSpinner from '../components/common/LoadingSpinner';
import { useAuthStore } from '../store/authStore';
import { useSocket } from '../hooks/useSocket';
import { hasPermission } from '../app/permissions';
import StudentHome from './StudentHome';
import FacultyHome from './FacultyHome';
import LeadershipHome from './LeadershipHome';
import OperationsHome from './OperationsHome';
import AdminHome from './AdminHome';
import RoleScopedDashboard from './RoleScopedDashboard';

const HomePage = () => {
  const user = useAuthStore((state) => state.user);
  const socket = useSocket();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeSessionData, setActiveSessionData] = useState(null);
  const [liveAttendees, setLiveAttendees] = useState([]);

  const fetchDashboard = async () => {
    try {
      const [dashRes, activeRes] = await Promise.all([
        api.get('/dashboard/summary'),
        user?.role === 'faculty'
          ? api.get('/attendance/sessions/active').catch(() => ({ data: null }))
          : Promise.resolve({ data: null }),
      ]);

      setData(dashRes.data);
      if (activeRes?.data?.session) {
        setActiveSessionData(activeRes.data.session);
        setLiveAttendees(activeRes.data.records || []);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load home summary');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [user?.role, user?.designation, user?.department]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleCanteenUpdate = () => {
      api
        .get('/dashboard/summary')
        .then((dashRes) => setData(dashRes.data))
        .catch(() => {});
    };
    socket.on('canteen:order-updated', handleCanteenUpdate);
    return () => socket.off('canteen:order-updated', handleCanteenUpdate);
  }, [socket]);

  useEffect(() => {
    if (!socket || user?.role !== 'faculty') return;

    if (activeSessionData?._id) {
      socket.emit('join', `session:${activeSessionData._id}`);
    }

    const handleAttendance = (payload) => {
      const record = payload?.record || payload;
      if (!record?.student) return;

      setLiveAttendees((prev) => {
        if (prev.some((r) => r.student?._id === record.student?._id)) return prev;
        return [record, ...prev];
      });

      toast.success(
        `✓ ${record.student?.name} (${record.student?.rollNo || 'Roll N/A'}) scanned attendance!`,
        { icon: '🎓', duration: 4000 }
      );
    };

    const handleSessionEnded = () => {
      setActiveSessionData(null);
      setLiveAttendees([]);
    };

    socket.on('attendance:marked', handleAttendance);
    socket.on('attendance:update', handleAttendance);
    socket.on('session:ended', handleSessionEnded);

    return () => {
      socket.off('attendance:marked', handleAttendance);
      socket.off('attendance:update', handleAttendance);
      socket.off('session:ended', handleSessionEnded);
      if (activeSessionData?._id) {
        socket.emit('leave', `session:${activeSessionData._id}`);
      }
    };
  }, [socket, user?.role, activeSessionData?._id]);

  if (loading) return <LoadingSpinner />;

  const dashboard = data || {};
  const role = user?.role || 'student';

  const renderRoleGroupHome = () => {
    if (dashboard.dashboardKey) {
      return (
        <div className="space-y-6">
          {role === 'faculty' && activeSessionData && (
            <FacultyHome
              dashboard={dashboard}
              activeSessionData={activeSessionData}
              liveAttendees={liveAttendees}
            />
          )}
          <RoleScopedDashboard user={user} dashboard={dashboard} />
        </div>
      );
    }

    if (role === 'admin') return <AdminHome dashboard={dashboard} />;
    if (role === 'faculty') {
      return (
        <FacultyHome
          dashboard={dashboard}
          activeSessionData={activeSessionData}
          liveAttendees={liveAttendees}
        />
      );
    }
    if (role === 'student') return <StudentHome dashboard={dashboard} />;
    if (['security', 'maintenance', 'tech_staff'].includes(role)) {
      return <OperationsHome user={user} dashboard={dashboard} />;
    }
    return <LeadershipHome user={user} dashboard={dashboard} />;
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-gradient-to-r from-brand-700 via-brand-600 to-teal-600 text-white shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase font-bold tracking-wider text-teal-200">
            {user?.designation || role} &bull; {format(new Date(), 'EEEE, MMMM d, yyyy')}
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">
            Welcome back, {user?.name}!
          </h1>
          <p className="text-xs text-brand-100 mt-1 max-w-xl">
            PeerPulse institutional workspace tailored to your role and responsibilities.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasPermission(user, 'rooms.statusBoard') && (
            <Link to="/m1/rooms/status">
              <Button variant="secondary" size="sm" className="bg-white/10 hover:bg-white/20 text-white border-0">
                Rooms
              </Button>
            </Link>
          )}
          {hasPermission(user, 'requests.submit') && (
            <Link to="/m4/raise">
              <Button variant="secondary" size="sm" className="bg-white/10 hover:bg-white/20 text-white border-0">
                New Request
              </Button>
            </Link>
          )}
        </div>
      </div>

      {renderRoleGroupHome()}
    </div>
  );
};

export default HomePage;
