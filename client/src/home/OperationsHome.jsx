import React from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { ShieldCheck, Users } from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';

const OperationsHome = ({ user, dashboard }) => {
  const role = user?.role;
  const stats = dashboard.stats || {};

  if (role === 'security') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <Card className="border-l-4 border-l-emerald-600 p-4">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Visitors On-Campus</span>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{stats.onCampusVisitors ?? 0}</p>
          </Card>
          <Card className="border-l-4 border-l-brand-600 p-4">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Expected Visitors</span>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.expectedVisitors ?? 0}</p>
          </Card>
          <Card className="border-l-4 border-l-purple-600 p-4">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Found Items at Gate</span>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.reportedFoundItems ?? 0}</p>
          </Card>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link to="/m3/visitors/scan">
            <Card className="p-6 border-2 border-dashed hover:border-brand-500 cursor-pointer text-center">
              <ShieldCheck className="h-10 w-10 text-brand-600 mx-auto mb-2" />
              <h3 className="font-bold text-base">Scan Visitor Pass</h3>
              <p className="text-xs text-slate-400 mt-1">Scan visitor QR codes to check-in and check-out</p>
            </Card>
          </Link>

          <Link to="/m3/visitors/register">
            <Card className="p-6 border-2 border-dashed hover:border-teal-500 cursor-pointer text-center">
              <Users className="h-10 w-10 text-teal-600 mx-auto mb-2" />
              <h3 className="font-bold text-base">Register Walk-in Visitor</h3>
              <p className="text-xs text-slate-400 mt-1">Issue new gate pass and notify host</p>
            </Card>
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="Recent Visitor Activity">
            {dashboard.recentScans?.length ? (
              <div className="space-y-3">
                {dashboard.recentScans.map((visitor) => (
                  <div key={visitor._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                    <p className="font-bold">{visitor.name} · {visitor.purpose}</p>
                    <p className="text-slate-500">Host: {visitor.personToMeet?.name}</p>
                    <p className="text-slate-400 capitalize">{visitor.status.replace('_', ' ')}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">No visitor activity yet.</p>
            )}
          </Card>

          <Card title="Found Items Reported">
            {dashboard.foundItemsGate?.length ? (
              <div className="space-y-3">
                {dashboard.foundItemsGate.map((item) => (
                  <div key={item._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                    <p className="font-bold">{item.title}</p>
                    <p className="text-slate-500">{item.location}</p>
                    <p className="text-slate-400 capitalize">{item.status}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">No found items need attention.</p>
            )}
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="border-l-4 border-l-brand-600 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Assigned Work Orders</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.assignedTasks ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-amber-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">In Progress Tasks</span>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{stats.inProgressTasks ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-rose-600 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Overdue / Urgent</span>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">{stats.overdueTasks ?? 0}</p>
        </Card>
      </div>

      <Card
        title="Assigned Tasks"
        action={
          <Link to="/m4/maintenance-board">
            <Button size="sm">Task Board</Button>
          </Link>
        }
      >
        {dashboard.assignedList?.length ? (
          <div className="space-y-2.5">
            {dashboard.assignedList.map((t) => (
              <div
                key={t._id}
                className="p-3 rounded-lg border bg-slate-50 dark:bg-slate-900 text-xs flex justify-between items-center"
              >
                <div>
                  <span className="font-bold font-mono text-brand-600">{t.ticketId}</span>
                  <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5 capitalize">
                    {t.category} in {t.building} ({t.room})
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Due: {format(new Date(t.slaDueAt), 'MMM d, h:mm a')}
                  </p>
                </div>
                <Link to={`/m4/complaints/${t._id}`}>
                  <Button size="sm" variant="outline">Action &rarr;</Button>
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 py-6 text-center">No assigned tasks.</p>
        )}
      </Card>
    </div>
  );
};

export default OperationsHome;
