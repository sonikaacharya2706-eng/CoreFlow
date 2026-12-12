import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ListChecks, Plus, Clock, CheckCircle2, XCircle, AlertTriangle, ChevronRight } from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';

const STATUS_BADGE = {
  submitted: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  in_review: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  rejected: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  escalated: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  executed: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
};

const TYPE_LABELS = {
  student_event: 'Student Event',
  purchase: 'Purchase',
  academic_grievance: 'Academic Grievance',
  student_grievance: 'Student Grievance',
  sensitive_grievance: 'Sensitive Grievance',
  maintenance: 'Maintenance',
  visitor_entry: 'Visitor / Appointment Pass',
  hostel_leave: 'Hostel Leave / Outpass',
  hostel_complaint: 'Hostel Complaint',
  library_book: 'Library Book Request',
  placement_activity: 'Placement Activity',
  certificate_request: 'Bonafide / Certificate',
  canteen_complaint: 'Canteen Feedback',
  attendance_correction: 'Attendance Correction',
};

const MyRequestsPage = () => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    const fetchRequests = async () => {
      setLoading(true);
      try {
        const res = await api.get('/requests', {
          params: {
            mine: 'true',
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        });
        setRequests((res.data || []).filter((item) => item.type !== 'lost_item_claim'));
      } catch {
        setRequests([]);
      } finally {
        setLoading(false);
      }
    };
    fetchRequests();
  }, [statusFilter]);

  const getStatusIcon = (status) => {
    if (status === 'approved' || status === 'executed') {
      return <CheckCircle2 className="h-3.5 w-3.5" />;
    }
    if (status === 'rejected') return <XCircle className="h-3.5 w-3.5" />;
    if (status === 'escalated') return <AlertTriangle className="h-3.5 w-3.5" />;
    return <Clock className="h-3.5 w-3.5" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ListChecks className="h-6 w-6 text-brand-600" /> My Requests
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track submitted institutional requests and inspect each approval step.
          </p>
        </div>

        <Link to="/requests/new">
          <Button size="sm">
            <Plus className="h-4 w-4 mr-1.5" /> New Request
          </Button>
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { value: '', label: 'All' },
          { value: 'in_review', label: 'In Review' },
          { value: 'approved', label: 'Approved' },
          { value: 'rejected', label: 'Rejected' },
          { value: 'escalated', label: 'Escalated' },
        ].map((tab) => (
          <button
            key={tab.value || 'all'}
            type="button"
            onClick={() => setStatusFilter(tab.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === tab.value
                ? 'bg-brand-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Card>
          <div className="py-12 flex justify-center">
            <LoadingSpinner />
          </div>
        </Card>
      ) : requests.length === 0 ? (
        <Card>
          <div className="py-10 text-center space-y-3">
            <ListChecks className="h-10 w-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No requests found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Submit a Student Event, Purchase, Maintenance, or Grievance request to start an approval chain.
            </p>
            <div className="pt-1">
              <Link to="/requests/new">
                <Button size="sm">Submit First Request</Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {requests.map((reqItem) => (
            <Link key={reqItem._id} to={`/requests/${reqItem._id}`} className="block">
              <Card className="hover:border-brand-400 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-brand-600 dark:text-brand-400">
                        {reqItem.requestId}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                        {TYPE_LABELS[reqItem.type] || reqItem.type}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-medium capitalize ${
                          STATUS_BADGE[reqItem.status] || STATUS_BADGE.submitted
                        }`}
                      >
                        {getStatusIcon(reqItem.status)}
                        {reqItem.status.replace('_', ' ')}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {reqItem.title}
                    </h3>

                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Rule: {reqItem.ruleSnapshot?.name || reqItem.ruleSnapshot?.ruleName || 'Deterministic Chain'} · Step{' '}
                      {reqItem.currentStepOrder || 1} · Submitted{' '}
                      {new Date(reqItem.createdAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-medium text-brand-600 dark:text-brand-400 shrink-0">
                    View Chain <ChevronRight className="h-4 w-4" />
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyRequestsPage;
