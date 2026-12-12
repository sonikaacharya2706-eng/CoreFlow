import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Clock,
  History,
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  ExternalLink,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useAuthStore } from '../../store/authStore';
import { FALLBACK_STAFF_DIRECTORY } from '../../app/permissions';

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

  const [items, setItems] = useState([]);
  const [overdueItems, setOverdueItems] = useState([]);
  const [delegations, setDelegations] = useState([]);
  const [eligibleUsers, setEligibleUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Action modals
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [delegateStepTarget, setDelegateStepTarget] = useState(null);
  const [stepDelegateId, setStepDelegateId] = useState('');
  const [stepDelegateReason, setStepDelegateReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Delegation schedule form
  const [delegateId, setDelegateId] = useState('');
  const [startAt, setStartAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [endAt, setEndAt] = useState(() =>
    new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
  );
  const [delegationReason, setDelegationReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'pending') {
        const [res, overdueRes] = await Promise.all([
          api.get('/approvals/pending'),
          api.get('/approvals/overdue').catch(() => ({ data: [] })),
        ]);
        setItems(res.data || []);
        setOverdueItems(overdueRes.data || []);
      } else if (mode === 'history') {
        const res = await api.get('/approvals/history');
        setItems(res.data || []);
      } else {
        const res = await api.get('/approvals/delegations');
        const payload = res.data || {};
        setDelegations(payload.delegations || []);
        let elig = payload.eligibleUsers || [];
        if (elig.length === 0) {
          const dirRes = await api.get('/users/directory?scope=hosts').catch(() => ({ data: [] }));
          elig = Array.isArray(dirRes.data) && dirRes.data.length > 0 ? dirRes.data : FALLBACK_STAFF_DIRECTORY;
        }
        setEligibleUsers(elig);
        if (!delegateId && elig.length > 0) {
          setDelegateId(elig[0]._id);
        }
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [mode, delegateId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openStepDelegateModal = async (step) => {
    setDelegateStepTarget(step);
    setStepDelegateReason('');
    if (eligibleUsers.length === 0) {
      try {
        const res = await api.get('/approvals/delegations');
        let list = res.data?.eligibleUsers || [];
        if (list.length === 0) {
          const dirRes = await api.get('/users/directory?scope=hosts').catch(() => ({ data: [] }));
          list = Array.isArray(dirRes.data) && dirRes.data.length > 0 ? dirRes.data : FALLBACK_STAFF_DIRECTORY;
        }
        setEligibleUsers(list);
        if (list.length > 0) setStepDelegateId(list[0]._id);
      } catch {
        setEligibleUsers([]);
      }
    } else if (!stepDelegateId && eligibleUsers.length > 0) {
      setStepDelegateId(eligibleUsers[0]._id);
    }
  };

  const handleApproveStep = async (step) => {
    setSubmitting(true);
    try {
      const res = await api.post(`/approvals/${step._id}/decide`, {
        decision: 'approved',
        reason: '',
      });
      toast.success(res.message || 'Approved');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Approval failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) {
      toast.error('Please provide a reason for rejection.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(`/approvals/${rejectTarget._id}/decide`, {
        decision: 'rejected',
        reason: rejectReason.trim(),
      });
      toast.success(res.message || 'Rejected');
      setRejectTarget(null);
      setRejectReason('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Rejection failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStepDelegateSubmit = async (e) => {
    e.preventDefault();
    if (!stepDelegateId) {
      toast.error('Please select a delegate user.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(`/approvals/${delegateStepTarget._id}/delegate`, {
        delegateId: stepDelegateId,
        reason: stepDelegateReason.trim(),
      });
      toast.success(res.message || 'Step delegated');
      setDelegateStepTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Delegation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEscalateOverdue = async () => {
    try {
      const res = await api.post('/approvals/escalate-overdue');
      toast.success(res.message || 'Escalation sweep finished');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Escalation sweep failed');
    }
  };

  const handleCreateDelegation = async (e) => {
    e.preventDefault();
    if (!delegateId || !startAt || !endAt) {
      toast.error('Select a delegate and time window.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/approvals/delegations', {
        delegateId,
        startAt,
        endAt,
        reason: delegationReason.trim(),
      });
      toast.success(res.message || 'Delegation created');
      setDelegationReason('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not create delegation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivateDelegation = async (id) => {
    try {
      await api.delete(`/approvals/delegations/${id}`);
      toast.success('Delegation deactivated');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to deactivate');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Icon className="h-6 w-6 text-brand-600" /> {meta.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{meta.subtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {mode === 'pending' && user?.role === 'principal' && (
            <Button variant="outline" size="sm" onClick={handleEscalateOverdue}>
              <AlertTriangle className="h-4 w-4 mr-1.5 text-amber-600" />
              Escalate Overdue
            </Button>
          )}
          <Link to="/m1/bookings">
            <Button variant="outline" size="sm">
              Room Bookings Queue
            </Button>
          </Link>
        </div>
      </div>

      {mode === 'pending' && overdueItems.length > 0 && (
        <Card className="border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4" /> Overdue Requests ({overdueItems.length})
            </h2>
            <span className="text-[11px] text-rose-600 dark:text-rose-400">
              Monitor SLA Watchlist
            </span>
          </div>
          <div className="space-y-1.5">
            {overdueItems.map((ov) => (
              <div key={ov._id} className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-800 dark:text-slate-200 truncate">
                  <strong>{ov.request?.requestId}</strong> — {ov.request?.title} ({ov.stepLabel})
                </span>
                <Link
                  to={`/requests/${ov.request?._id}`}
                  className="text-brand-600 dark:text-brand-400 hover:underline shrink-0"
                >
                  Open
                </Link>
              </div>
            ))}
          </div>
        </Card>
      )}

      {loading ? (
        <Card>
          <div className="py-12 flex justify-center">
            <LoadingSpinner />
          </div>
        </Card>
      ) : mode === 'delegation' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Assign Absence Delegation
            </h2>
            <form onSubmit={handleCreateDelegation} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Delegate Approver
                </label>
                <select
                  value={delegateId}
                  onChange={(e) => setDelegateId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {eligibleUsers.length === 0 ? (
                    <option value="">No eligible approvers found</option>
                  ) : (
                    eligibleUsers.map((u) => (
                      <option key={u._id} value={u._id}>
                        {u.name} — {u.designation || u.role} ({u.department || 'Campus'})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  From
                </label>
                <input
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Until
                </label>
                <input
                  type="datetime-local"
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reason
                </label>
                <input
                  type="text"
                  value={delegationReason}
                  onChange={(e) => setDelegationReason(e.target.value)}
                  placeholder="Conference leave / Academic duty"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? 'Saving...' : 'Create Delegation'}
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Delegation Rules
            </h2>
            {delegations.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No delegations configured yet.
              </p>
            ) : (
              <div className="space-y-3">
                {delegations.map((d) => (
                  <div
                    key={d._id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {d.delegator?.name} → {d.delegate?.name}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {new Date(d.startAt).toLocaleString()} to {new Date(d.endAt).toLocaleString()}
                      </p>
                      {d.reason && <p className="text-slate-600 dark:text-slate-300 mt-0.5">{d.reason}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          d.isActive
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                        }`}
                      >
                        {d.isActive ? 'Active' : 'Inactive'}
                      </span>
                      {d.isActive && (
                        <button
                          type="button"
                          onClick={() => handleDeactivateDelegation(d._id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                          title="Deactivate delegation"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : items.length === 0 ? (
        <Card>
          <div className="py-10 text-center space-y-2">
            <Icon className="h-10 w-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No {mode} workflow items for {user?.designation || user?.role}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Institutional requests routed to your role or committee will appear here automatically.
            </p>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((step) => {
            const reqDoc = step.request || {};
            return (
              <Card key={step._id}>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-brand-600 dark:text-brand-400">
                        {reqDoc.requestId}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium capitalize">
                        {(reqDoc.type || '').replace(/_/g, ' ')}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 font-medium">
                        Step {step.order}: {step.stepLabel}
                      </span>
                      {step.escalated && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-semibold">
                          Escalated
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {reqDoc.title}
                    </h3>

                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Requester: {reqDoc.requester?.name || 'User'} ({reqDoc.department || 'General'})
                      {step.originalApprover && (
                        <> · Delegated from {step.originalApprover.name}</>
                      )}
                    </p>

                    {mode === 'history' && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Decision: <strong className="capitalize">{step.decision}</strong>
                        {step.reason ? ` — "${step.reason}"` : ''} ·{' '}
                        {step.decidedAt ? new Date(step.decidedAt).toLocaleString() : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {reqDoc._id && (
                      <Link to={`/requests/${reqDoc._id}`}>
                        <Button variant="outline" size="sm">
                          <ExternalLink className="h-3.5 w-3.5 mr-1" /> Details
                        </Button>
                      </Link>
                    )}

                    {mode === 'pending' && (
                      <>
                        <Button
                          size="sm"
                          disabled={submitting}
                          onClick={() => handleApproveStep(step)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={submitting}
                          onClick={() => {
                            setRejectTarget(step);
                            setRejectReason('');
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5 mr-1 text-rose-600" /> Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={submitting}
                          onClick={() => openStepDelegateModal(step)}
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5 mr-1" /> Delegate
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Mandatory Rejection Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Reject {rejectTarget.request?.requestId}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              A rejection reason is mandatory and will be logged in the audit trail.
            </p>
            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <textarea
                rows={3}
                required
                autoFocus
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Enter rejection reason..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setRejectTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting ? 'Submitting...' : 'Confirm Reject'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Step Delegation Modal */}
      {delegateStepTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Delegate {delegateStepTarget.request?.requestId}
            </h3>
            <form onSubmit={handleStepDelegateSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Select Delegate
                </label>
                <select
                  value={stepDelegateId}
                  onChange={(e) => setStepDelegateId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {eligibleUsers.length === 0 ? (
                    <option value="">No eligible approvers found</option>
                  ) : (
                    eligibleUsers.map((u) => (
                      <option key={u._id} value={u._id}>
                        {u.name} — {u.designation || u.role} ({u.department || 'Campus'})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={stepDelegateReason}
                  onChange={(e) => setStepDelegateReason(e.target.value)}
                  placeholder="Delegating during leave"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDelegateStepTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting ? 'Delegating...' : 'Delegate Step'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ApprovalsView;
