import React from 'react';
import { Link } from 'react-router-dom';
import { Users, Clock, Sliders, FileText } from 'lucide-react';
import Card from '../components/common/Card';

const AdminHome = ({ dashboard }) => {
  const stats = dashboard.stats || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-l-4 border-l-brand-600 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Campus Users</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.totalUsers ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-emerald-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Active Accounts</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.activeUsers ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-teal-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Active Classrooms</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.totalClassrooms ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-rose-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">System Log Entries</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.auditLogsCount ?? 0}</p>
        </Card>
      </div>

      <Card title="System Administration">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <Link to="/admin/users" className="p-4 rounded-lg border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
            <Users className="h-5 w-5 text-brand-600 mb-1" />
            <p className="font-bold">Users</p>
            <p className="text-[10px] text-slate-400">Accounts, roles, hierarchy</p>
          </Link>
          <Link to="/admin/approval-rules" className="p-4 rounded-lg border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
            <Sliders className="h-5 w-5 text-teal-600 mb-1" />
            <p className="font-bold">Approval Rules</p>
            <p className="text-[10px] text-slate-400">Deterministic routing chains</p>
          </Link>
          <Link to="/admin/policies" className="p-4 rounded-lg border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
            <FileText className="h-5 w-5 text-purple-600 mb-1" />
            <p className="font-bold">Policies</p>
            <p className="text-[10px] text-slate-400">Institutional policy documents</p>
          </Link>
          <Link to="/admin/audit-logs" className="p-4 rounded-lg border bg-slate-50 dark:bg-slate-900 hover:bg-brand-50 transition">
            <Clock className="h-5 w-5 text-rose-600 mb-1" />
            <p className="font-bold">System Logs</p>
            <p className="text-[10px] text-slate-400">Immutable audit trail</p>
          </Link>
        </div>
      </Card>
    </div>
  );
};

export default AdminHome;
