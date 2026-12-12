import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Lock,
  Megaphone,
  Plus,
  ShieldCheck,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import { hasPermission } from '../app/permissions';
import { DASHBOARD_CONFIGS } from './dashboardConfigs';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const TONE_BORDER = {
  brand: 'border-l-brand-600',
  emerald: 'border-l-emerald-500',
  teal: 'border-l-teal-500',
  amber: 'border-l-amber-500',
  rose: 'border-l-rose-500',
  purple: 'border-l-purple-500',
  pink: 'border-l-pink-500',
  slate: 'border-l-slate-500',
};

const RoleScopedDashboard = ({ user, dashboard = {} }) => {
  const key = dashboard.dashboardKey || user?.role || 'student';
  const config = DASHBOARD_CONFIGS[key] || DASHBOARD_CONFIGS.student;
  const isLight = (dashboard.variant || config.variant) === 'light';

  const needsMyAction = dashboard.needsMyAction || [];
  const myWork = dashboard.myWork || {};
  const summary = dashboard.summary || [];
  const global = dashboard.global || {};
  const todayClasses = myWork.todayClasses || dashboard.todayClasses || [];
  const classesForDisplay = todayClasses.length
    ? todayClasses
    : myWork.upcomingClasses || dashboard.upcomingClasses || [];

  const permittedLinks = (config.quickLinks || []).filter(
    (lnk) => !lnk.permission || hasPermission(user, lnk.permission)
  );

  return (
    <div className="space-y-6">
      {/* Scope & Global Quick Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-brand-600" />
            {config.title}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-800 dark:bg-brand-950/60 dark:text-brand-300 font-medium">
            Scope: {dashboard.scopeLabel || 'Role-Scoped'}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium capitalize">
            {isLight ? 'Light View' : 'Full View'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPermission(user, 'canteen.browse') && (
            <Link to="/canteen/order">
              <Button size="sm" variant="outline">
                <UtensilsCrossed className="h-3.5 w-3.5 mr-1" /> Order Food
              </Button>
            </Link>
          )}
          {hasPermission(user, 'requests.viewOwn') && (
            <Link to={global.myRequestsLink || '/requests/mine'}>
              <Button size="sm" variant="outline">
                <ClipboardList className="h-3.5 w-3.5 mr-1" /> My Requests
              </Button>
            </Link>
          )}
          <Link to="/notifications">
            <Button size="sm" variant="outline">
              <Bell className="h-3.5 w-3.5 mr-1" />
              Notifications{global.unreadCount > 0 ? ` (${global.unreadCount})` : ''}
            </Button>
          </Link>
        </div>
      </div>

      {/* Part 3 (Top Strip): Role-Relevant Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {summary.map((item) => (
          <Card key={item.key} className={`border-l-4 ${TONE_BORDER[item.tone] || 'border-l-brand-600'} p-4`}>
            <span className="text-[11px] font-semibold text-slate-400 uppercase">{item.label}</span>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              {item.value ?? 0}
            </p>
          </Card>
        ))}
      </div>

      {/* Main 3-Part Grid: Needs My Action + My Work */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Part 1: Needs My Action (oldest / most urgent first) */}
        <Card
          title={config.needsActionTitle}
          subtitle="Ordered oldest and most urgent first"
        >
          {key === 'admin' ? (
            <div className="py-6 text-xs text-slate-500 flex items-center gap-2">
              <Lock className="h-4 w-4 text-slate-400 shrink-0" />
              System Admin sits outside institutional approval &amp; grievance chains. Use Administration shortcuts cleanly.
            </div>
          ) : needsMyAction.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 space-y-1">
              <CheckCircle2 className="h-7 w-7 text-emerald-500 mx-auto" />
              <p className="font-medium text-slate-600 dark:text-slate-300">All caught up!</p>
              <p>No urgent items require your action right now.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {needsMyAction.slice(0, isLight ? 5 : 8).map((item) => (
                <Link
                  key={item.id}
                  to={item.link || '/approvals/pending'}
                  className="block p-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-brand-400 transition text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.requestId ? `${item.requestId} · ` : ''}
                      {item.title}
                    </span>
                    {item.escalated ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold text-[10px] shrink-0">
                        <AlertTriangle className="h-3 w-3" /> Escalated
                      </span>
                    ) : item.deadline ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-600 shrink-0">
                        <Clock className="h-3 w-3" /> Due {new Date(item.deadline).toLocaleDateString()}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-1 truncate">{item.subtitle}</p>
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* Part 2: My Work (Own requests, classes, mentees, or assigned items) */}
        <Card title={config.myWorkTitle} subtitle={config.dutySummary}>
          <div className="space-y-4">
            {/* Timetable for teaching / student / CA / TG roles */}
            {!isLight && ['student', 'ca', 'tg', 'faculty'].includes(key) && classesForDisplay.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase mb-2">
                  {todayClasses.length ? "Today's Timetable" : 'Upcoming Classes'}
                </p>
                <div className="space-y-2">
                  {classesForDisplay.slice(0, 3).map((cls) => (
                    <div
                      key={cls._id}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs flex justify-between items-center"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{cls.subject}</p>
                        <p className="text-[11px] text-slate-500">
                          {!todayClasses.length ? `${WEEKDAYS[cls.dayOfWeek]} · ` : ''}
                          Room {cls.classroom?.roomNo || 'TBD'}
                        </p>
                      </div>
                      <span className="font-mono text-brand-600 font-semibold">
                        {cls.startTime}–{cls.endTime}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Mentee Cohort for CA / TG */}
            {['ca', 'tg'].includes(key) && (
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase mb-1.5 flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> Assigned Mentees Requests
                </p>
                {myWork.menteeRequests?.length ? (
                  <div className="space-y-1.5">
                    {myWork.menteeRequests.slice(0, 4).map((mr) => (
                      <Link
                        key={mr._id}
                        to={`/requests/${mr._id}`}
                        className="flex items-center justify-between text-xs p-2 rounded border border-slate-200 dark:border-slate-700 hover:border-brand-400"
                      >
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {mr.requester?.name}: {mr.title}
                        </span>
                        <span className="text-[11px] capitalize text-slate-500">{mr.status}</span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No recent mentee submissions.</p>
                )}
              </div>
            )}

            {/* User's own requests (except System Admin & Managing Trust) */}
            {key !== 'admin' && key !== 'management' && (
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase mb-1.5">
                  My Recent Submissions
                </p>
                {myWork.myRequests?.length ? (
                  <div className="space-y-1.5">
                    {myWork.myRequests.slice(0, isLight ? 3 : 4).map((r) => (
                      <Link
                        key={r._id}
                        to={`/requests/${r._id}`}
                        className="flex items-center justify-between text-xs p-2 rounded border border-slate-200 dark:border-slate-700 hover:border-brand-400"
                      >
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          <span className="font-mono text-brand-600">{r.requestId}</span> · {r.title}
                        </span>
                        <span className="text-[11px] capitalize px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {r.status.replace('_', ' ')}
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">You have not submitted any requests yet.</p>
                )}
              </div>
            )}

            {/* Sector / Assigned Work Items (scoped per role; never personal food orders) */}
            {Array.isArray(myWork.assignedItems) && myWork.assignedItems.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase mb-1.5">
                  Assigned Queue &amp; Tasks
                </p>
                <div className="space-y-1.5">
                  {myWork.assignedItems.slice(0, 5).map((item, idx) => {
                    const targetLink =
                      item.link ||
                      (item.ticketId && item._id
                        ? `/m4/complaints/${item._id}`
                        : item.requestId && item._id
                          ? `/requests/${item._id}`
                          : item.passCode
                            ? '/m3/visitors/on-campus'
                            : item.token
                              ? '/canteen/manage'
                              : item.classroom
                                ? '/m1/bookings'
                                : null);

                    const rowContent = (
                      <>
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {item.requestId || item.ticketId || item.token || item.passCode ? (
                            <span className="font-mono text-brand-600 mr-1">
                              {item.requestId || item.ticketId || item.token || item.passCode}
                            </span>
                          ) : null}
                          {item.title ||
                            item.description ||
                            item.name ||
                            item.purpose ||
                            (item.classroom?.roomNo ? `Room ${item.classroom.roomNo}` : 'Assigned Item')}
                        </span>
                        <span className="text-[11px] capitalize px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 ml-2">
                          {(item.status || 'active').replace('_', ' ')}
                        </span>
                      </>
                    );

                    return targetLink ? (
                      <Link
                        key={item._id || item.ticketId || item.requestId || `assigned-${idx}`}
                        to={targetLink}
                        className="flex items-center justify-between text-xs p-2 rounded border border-slate-200 dark:border-slate-700 hover:border-brand-400"
                      >
                        {rowContent}
                      </Link>
                    ) : (
                      <div
                        key={item._id || item.ticketId || item.requestId || `assigned-${idx}`}
                        className="flex items-center justify-between text-xs p-2 rounded border border-slate-200 dark:border-slate-700"
                      >
                        {rowContent}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Organized Events (Faculty / CA / TG / Placement Coord) */}
            {Array.isArray(myWork.myEvents) && myWork.myEvents.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase mb-1.5">
                  Organized Events
                </p>
                <div className="space-y-1.5">
                  {myWork.myEvents.slice(0, 3).map((ev) => (
                    <Link
                      key={ev._id}
                      to={`/m5/events/${ev._id}`}
                      className="flex items-center justify-between text-xs p-2 rounded border border-slate-200 dark:border-slate-700 hover:border-brand-400"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {ev.title}
                      </span>
                      <span className="text-[11px] text-slate-500 shrink-0 ml-2">{ev.venue}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Student Event RSVPs */}
            {Array.isArray(myWork.myRegistrations) && myWork.myRegistrations.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase mb-1.5">
                  My Event RSVPs
                </p>
                <div className="space-y-1.5">
                  {myWork.myRegistrations.slice(0, 3).map((reg) => (
                    <Link
                      key={reg._id}
                      to={`/m5/events/${reg.event?._id || ''}`}
                      className="flex items-center justify-between text-xs p-2 rounded border border-slate-200 dark:border-slate-700 hover:border-brand-400"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {reg.event?.title || 'Registered Event'}
                      </span>
                      <span className="text-[11px] capitalize text-emerald-600 shrink-0 ml-2">
                        {reg.status}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Privacy note for Principal / Management */}
            {key === 'principal' && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Open grievances are summarized by count only. Restricted grievance details stay isolated to assigned committee members.
              </div>
            )}

            {key === 'management' && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Trust view displays aggregate counts and high-value sanctions only; student-level records are excluded.
              </div>
            )}

            {/* Role Quick Actions */}
            {permittedLinks.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {permittedLinks.map((lnk) => (
                  <Link key={lnk.path} to={lnk.path}>
                    <Button size="sm" variant="outline">
                      {lnk.label}
                    </Button>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Global Elements: User Notifications & Public Campus Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card
          title="Recent Notifications"
          action={
            <Link to="/notifications">
              <Button size="sm" variant="outline">All Alerts</Button>
            </Link>
          }
        >
          {global.notifications?.length ? (
            <div className="space-y-2 text-xs">
              {global.notifications.map((n) => (
                <div
                  key={n._id}
                  className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40"
                >
                  <p className="font-semibold text-slate-800 dark:text-slate-100">{n.title}</p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">{n.message}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-4 text-center">No recent notifications.</p>
          )}
        </Card>

        <Card
          title="Campus Events & Announcements"
          action={
            hasPermission(user, 'events.view') ? (
              <Link to="/m5/events">
                <Button size="sm" variant="outline">All Events</Button>
              </Link>
            ) : null
          }
        >
          {global.announcements?.length ? (
            <div className="space-y-2 text-xs">
              {global.announcements.map((ev) => (
                <Link
                  key={ev._id}
                  to={`/m5/events/${ev._id}`}
                  className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700 hover:bg-slate-50/70 dark:hover:bg-slate-900/60 transition flex items-center justify-between gap-3 block"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 truncate">
                        <Megaphone className="h-3.5 w-3.5 text-brand-600 shrink-0" /> {ev.title}
                      </p>
                      {ev.category && (
                        <span className="px-1.5 py-0.5 rounded bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 text-[10px] font-semibold uppercase shrink-0">
                          {ev.category}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-500 truncate mt-0.5">
                      {ev.venue}
                      {ev.organizer?.name ? ` · Organized by ${ev.organizer.name}` : ''}
                      {ev.targetDepartments?.length ? ` · ${ev.targetDepartments.join(', ')}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1 shrink-0">
                    <Calendar className="h-3 w-3" /> {new Date(ev.startAt).toLocaleDateString()}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 py-4 text-center">No upcoming announcements.</p>
          )}
        </Card>
      </div>
    </div>
  );
};

export default RoleScopedDashboard;
