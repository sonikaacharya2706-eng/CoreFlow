import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, History, ArrowRightLeft } from 'lucide-react';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import { useAuthStore } from '../../store/authStore';

const MODE_META = {
  pending: {
    title: 'Pending Approvals',
    subtitle: 'Requests awaiting your human decision in the institutional approval chain.',
    icon: Clock,
  },
  history: {
    title: 'Approval History',
    subtitle: 'Completed approval and rejection decisions with recorded reasons.',
    icon: History,
  },
  delegation: {
    title: 'Approval Delegation',
    subtitle: 'Delegate approval authority while absent without breaking chain rules.',
    icon: ArrowRightLeft,
  },
};

const ApprovalsView = ({ mode = 'pending' }) => {
  const user = useAuthStore((state) => state.user);
  const meta = MODE_META[mode] || MODE_META.pending;
  const Icon = meta.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Icon className="h-6 w-6 text-brand-600" /> {meta.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{meta.subtitle}</p>
        </div>

        <Link to="/m1/bookings">
          <Button variant="outline" size="sm">
            Room Bookings Queue
          </Button>
        </Link>
      </div>

      <Card>
        <div className="py-10 text-center space-y-2">
          <Icon className="h-10 w-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            No {mode} workflow items yet for {user?.designation || user?.role}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Unified Request &amp; Approval Engine items will appear here as institutional request workflows are connected.
          </p>
        </div>
      </Card>
    </div>
  );
};

export default ApprovalsView;
