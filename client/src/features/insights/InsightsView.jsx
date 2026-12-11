import React from 'react';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import { useAuthStore } from '../../store/authStore';
import { hasPermission } from '../../app/permissions';

const InsightsView = ({ scope = 'department' }) => {
  const user = useAuthStore((state) => state.user);
  const isDepartment = scope === 'department';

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
              ? `Operational and attendance summaries for ${user?.department || 'your department'}.`
              : 'Institution-wide summary metrics and approval oversight.'}
          </p>
        </div>

        <div className="flex gap-2">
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
        </div>
      </div>

      <Card>
        <div className="py-10 text-center space-y-2">
          <BarChart3 className="h-10 w-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {isDepartment ? 'Department Insights Ready' : 'Institution Summary Ready'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Use the quick links above to inspect attendance or maintenance reports scoped to your role. Unified request analytics will populate here once the Request pipeline is active.
          </p>
        </div>
      </Card>
    </div>
  );
};

export default InsightsView;
