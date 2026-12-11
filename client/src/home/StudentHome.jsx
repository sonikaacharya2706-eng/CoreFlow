import React from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { QrCode, CheckCircle2, PackageSearch, AlertTriangle } from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import AcademicTimetableCard from '../components/m1/AcademicTimetableCard';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const StudentHome = ({ dashboard }) => {
  const stats = dashboard.stats || {};
  const todayClasses = dashboard.todayClasses || [];
  const classesForDisplay = todayClasses.length ? todayClasses : dashboard.upcomingClasses || [];
  const showingUpcomingClasses = todayClasses.length === 0 && classesForDisplay.length > 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-l-4 border-l-brand-600 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Today&apos;s Classes</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.todayClassesCount ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-emerald-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">My Requests</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.myComplaintsCount ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-pink-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Event RSVPs</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.myRegistrationsCount ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-teal-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Upcoming Events</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.activeEvents ?? 0}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card
          title={showingUpcomingClasses ? 'Next Scheduled Classes' : "Today's Timetable"}
          action={
            <Link to="/m1/my-schedule">
              <Button size="sm" variant="outline">Full Schedule</Button>
            </Link>
          }
        >
          {classesForDisplay.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No lectures scheduled.</p>
          ) : (
            <div className="space-y-2.5">
              {classesForDisplay.map((cls) => (
                <div
                  key={cls._id}
                  className="p-3 rounded-lg border bg-slate-50 dark:bg-slate-900 text-xs flex justify-between items-center"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-slate-100">{cls.subject}</p>
                    <p className="text-[11px] text-slate-500">
                      {showingUpcomingClasses ? `${WEEKDAYS[cls.dayOfWeek]} · ` : ''}
                      Room {cls.classroom?.roomNo} &bull; Prof. {cls.faculty?.name}
                    </p>
                  </div>
                  <span className="font-mono text-brand-600 font-bold">
                    {cls.startTime} - {cls.endTime}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Quick Actions">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <Link
              to="/m3/student/scan"
              className="p-4 rounded-xl border bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 hover:scale-[1.02] transition"
            >
              <QrCode className="h-6 w-6 text-brand-600 mb-2" />
              <p className="font-bold">Scan Attendance</p>
              <p className="text-[10px] opacity-80">Mark present in class</p>
            </Link>
            <Link
              to="/m3/student/my-attendance"
              className="p-4 rounded-xl border bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:scale-[1.02] transition"
            >
              <CheckCircle2 className="h-6 w-6 text-teal-600 mb-2" />
              <p className="font-bold">My Attendance</p>
              <p className="text-[10px] opacity-80">Check 75% threshold</p>
            </Link>
            <Link
              to="/m2/board"
              className="p-4 rounded-xl border bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 hover:scale-[1.02] transition"
            >
              <PackageSearch className="h-6 w-6 text-purple-600 mb-2" />
              <p className="font-bold">Lost &amp; Found</p>
              <p className="text-[10px] opacity-80">Search or report item</p>
            </Link>
            <Link
              to="/m4/raise"
              className="p-4 rounded-xl border bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:scale-[1.02] transition"
            >
              <AlertTriangle className="h-6 w-6 text-amber-600 mb-2" />
              <p className="font-bold">New Request</p>
              <p className="text-[10px] opacity-80">Submit campus request</p>
            </Link>
          </div>
        </Card>
      </div>

      <AcademicTimetableCard />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="My Recent Requests">
          {dashboard.myComplaints?.length ? (
            <div className="space-y-3">
              {dashboard.myComplaints.map((complaint) => (
                <div key={complaint._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                  <Link to={`/m4/complaints/${complaint._id}`} className="font-bold hover:underline">
                    {complaint.ticketId} · {complaint.category}
                  </Link>
                  <p className="text-slate-500">
                    {complaint.building}, {complaint.room}
                  </p>
                  <p className="text-slate-400 capitalize">{complaint.status.replace('_', ' ')}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-4 text-center">No requests submitted yet.</p>
          )}
        </Card>

        <Card title="My Event Registrations">
          {dashboard.myRegistrations?.length ? (
            <div className="space-y-3">
              {dashboard.myRegistrations.map((registration) => (
                <div key={registration._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                  <p className="font-bold">{registration.event?.title || 'Campus event'}</p>
                  <p className="text-slate-500 capitalize">Status: {registration.status}</p>
                  {registration.event?.startAt && (
                    <p className="text-slate-400">
                      {format(new Date(registration.event.startAt), 'MMM d, h:mm a')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-4 text-center">No event registrations yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
};

export default StudentHome;
