import React from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { QrCode, Calendar, Users, Sparkles, CheckCircle2 } from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const FacultyHome = ({ dashboard, activeSessionData, liveAttendees }) => {
  const stats = dashboard.stats || {};
  const todayClasses = dashboard.todayClasses || [];
  const classesForDisplay = todayClasses.length ? todayClasses : dashboard.upcomingClasses || [];
  const showingUpcomingClasses = todayClasses.length === 0 && classesForDisplay.length > 0;

  return (
    <div className="space-y-6">
      {activeSessionData && (
        <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-700 text-white shadow-xl space-y-4 border border-emerald-400/30">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-3.5 w-3.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-200 opacity-80" />
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-white" />
              </span>
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-200 flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Live Classroom Session Active
                </span>
                <h2 className="text-xl font-extrabold mt-0.5">{activeSessionData.subject}</h2>
                <p className="text-xs text-emerald-100">
                  Room {activeSessionData.classroom?.roomNo || 'Classroom'} &bull; Sec{' '}
                  {activeSessionData.section} ({activeSessionData.department} Yr {activeSessionData.year})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 self-end sm:self-center">
              <div className="text-right">
                <span className="text-3xl font-black block leading-none tracking-tight">
                  {liveAttendees.length}
                </span>
                <span className="text-[11px] text-emerald-200 font-medium">Students Present (Live)</span>
              </div>
              <Link to="/m3/faculty/live">
                <Button size="sm" className="bg-white text-emerald-800 hover:bg-emerald-50 border-0 font-bold shadow-md">
                  <QrCode className="h-4 w-4 mr-1.5" /> Projector View &rarr;
                </Button>
              </Link>
            </div>
          </div>

          <div className="pt-3 border-t border-white/20">
            <p className="text-[11px] text-emerald-200 mb-2 font-semibold flex items-center justify-between">
              <span>Checked-in Students:</span>
              <span className="text-[10px] font-mono text-emerald-100">Live Stream</span>
            </p>
            {liveAttendees.length === 0 ? (
              <p className="text-xs text-emerald-100/70 italic py-1">
                Waiting for students to scan the live classroom QR...
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto pr-1">
                {liveAttendees.map((rec, idx) => (
                  <span
                    key={rec._id || idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/20 text-white backdrop-blur-md shadow-sm border border-white/10"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-200 shrink-0" />
                    <span>{rec.student?.name}</span>
                    <span className="text-[10px] opacity-80">({rec.student?.rollNo || 'Roll N/A'})</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-l-4 border-l-brand-600 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Today&apos;s Lectures</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.todayClassesCount ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-teal-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">My Events</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.myEventsCount ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-purple-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Active Classrooms</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.totalClassrooms ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-emerald-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Campus Events</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.activeEvents ?? 0}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card
          title={showingUpcomingClasses ? 'Next Teaching Schedule' : "Today's Teaching Schedule"}
          action={
            <Link to="/m3/faculty/live">
              <Button size="sm">Take Attendance</Button>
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
                      Room {cls.classroom?.roomNo} &bull; Sec {cls.section} (Yr {cls.year})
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
            <Link to="/m3/faculty/live" className="p-4 rounded-xl border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
              <QrCode className="h-6 w-6 text-brand-600 mb-2" />
              <p className="font-bold">Take Attendance</p>
              <p className="text-[10px] text-slate-400">Rotating QR session</p>
            </Link>
            <Link to="/m1/bookings" className="p-4 rounded-xl border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
              <Calendar className="h-6 w-6 text-teal-600 mb-2" />
              <p className="font-bold">Book Classroom</p>
              <p className="text-[10px] text-slate-400">Reserve lab or hall</p>
            </Link>
            <Link to="/m3/reports" className="p-4 rounded-xl border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
              <Users className="h-6 w-6 text-purple-600 mb-2" />
              <p className="font-bold">Attendance Reports</p>
              <p className="text-[10px] text-slate-400">Export CSV and PDF</p>
            </Link>
            <Link to="/m5/manage" className="p-4 rounded-xl border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
              <Sparkles className="h-6 w-6 text-pink-600 mb-2" />
              <p className="font-bold">Host Event</p>
              <p className="text-[10px] text-slate-400">Create campus event</p>
            </Link>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="My Room Requests">
          {dashboard.myBookings?.length ? (
            <div className="space-y-3">
              {dashboard.myBookings.map((booking) => (
                <div key={booking._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                  <p className="font-bold">{booking.purpose}</p>
                  <p className="text-slate-500">
                    {booking.classroom?.roomNo} · {format(new Date(booking.date), 'MMM d')} · {booking.startTime}–{booking.endTime}
                  </p>
                  <p className="text-slate-400 capitalize">{booking.status}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-4 text-center">No room requests yet.</p>
          )}
        </Card>

        <Card title="Upcoming Events">
          {dashboard.myEvents?.length ? (
            <div className="space-y-3">
              {dashboard.myEvents.map((event) => (
                <div key={event._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                  <p className="font-bold">{event.title}</p>
                  <p className="text-slate-500">{event.venue}</p>
                  <p className="text-slate-400">{format(new Date(event.startAt), 'MMM d, h:mm a')}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-4 text-center">No upcoming events hosted.</p>
          )}
        </Card>
      </div>
    </div>
  );
};

export default FacultyHome;
