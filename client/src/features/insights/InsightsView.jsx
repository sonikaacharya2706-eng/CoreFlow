import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Calendar, ClipboardCheck, ShieldCheck } from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useAuthStore } from '../../store/authStore';
import { hasPermission } from '../../app/permissions';

const InsightsView = ({ scope = 'department' }) => {
  const user = useAuthStore((state) => state.user);
  const isDepartment = scope === 'department';
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const fetchInsights = async () => {
      setLoading(true);
      try {
        const res = await api.get('/dashboard/summary');
        if (active) setSummaryData(res.data || {});
      } catch {
        if (active) setSummaryData({});
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchInsights();
    return () => {
      active = false;
    };
  }, [user?.role, user?.department, scope]);

  const kpis = summaryData?.summary || [];
  const announcements = summaryData?.global?.announcements || [];
  const pendingItems = summaryData?.needsMyAction || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-brand-600" />
            {isDepartment ? 'Department Reports' : 'Institution Reports'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isDepartment
              ? `Scoped operational, attendance, and workflow summaries for ${user?.department || 'your department'}.`
              : 'Institution-wide summary metrics, active workflows, and approval oversight.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {hasPermission(user, 'attendance.reports') && (
            <Link to="/m3/reports">
              <Button variant="outline" size="sm">Attendance Reports</Button>
            </Link>
          )}
          {hasPermission(user, 'complaints.analytics') && (
            <Link to="/m4/analytics">
              <Button variant="outline" size="sm">Ticket Analytics</Button>
            </Link>
          )}
          {hasPermission(user, 'canteen.reports') && (
            <Link to="/canteen/reports">
              <Button variant="outline" size="sm">Canteen Sales Split</Button>
            </Link>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpis.length > 0 ? (
              kpis.map((item) => (
                <Card key={item.key} className="border-l-4 border-l-brand-600 p-4">
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    {item.label}
                  </span>
                  <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {item.value ?? 0}
                  </p>
                </Card>
              ))
            ) : (
              <Card className="col-span-full p-4">
                <p className="text-xs text-slate-500">Scoped summary ready for {user?.designation || user?.role}.</p>
              </Card>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card title="Active Action Items" subtitle={`Scope: ${summaryData?.scopeLabel || (isDepartment ? 'Department' : 'Institution')}`}>
              {pendingItems.length > 0 ? (
                <div className="space-y-2 text-xs">
                  {pendingItems.slice(0, 6).map((item) => (
                    <Link
                      key={item.id}
                      to={item.link || '/approvals/pending'}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-brand-400"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {item.requestId ? `${item.requestId} · ` : ''}{item.title}
                      </span>
                      <span className="text-[11px] text-slate-500 shrink-0 ml-2 flex items-center gap-1">
                        <ClipboardCheck className="h-3.5 w-3.5 text-brand-600" /> Open
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-500 flex flex-col items-center gap-1.5">
                  <ShieldCheck className="h-6 w-6 text-emerald-500" />
                  No pending escalations in this scope.
                </div>
              )}
            </Card>

            <Card title="Scheduled Campus Events">
              {announcements.length > 0 ? (
                <div className="space-y-2 text-xs">
                  {announcements.map((ev) => (
                    <Link
                      key={ev._id}
                      to={`/m5/events/${ev._id}`}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-brand-400"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {ev.title}
                        </p>
                        <p className="text-slate-500 truncate">{ev.venue}</p>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0 ml-2 flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {new Date(ev.startAt).toLocaleDateString()}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center">No scheduled upcoming events.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default InsightsView;
