import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  ArrowRightLeft,
  ShieldCheck,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useAuthStore } from '../../store/authStore';

const STATUS_STYLE = {
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  rejected: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  in_review: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  escalated: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  submitted: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const RequestDetailPage = () => {
  const { id } = useParams();
  const user = useAuthStore((state) => state.user);

  const [requestDoc, setRequestDoc] = useState(null);
  const [steps, setSteps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [rejectStep, setRejectStep] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approveNote, setApproveNote] = useState('');
  const [acting, setActing] = useState(false);

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get(`/requests/${id}`);
      setRequestDoc(res.data?.request || null);
      setSteps(res.data?.steps || []);
    } catch (err) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Unable to load request');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const userIdStr = user?._id || user?.id || '';
  const activeStep = steps.find(
    (s) => s.decision === 'pending' && s.order === requestDoc?.currentStepOrder
  );

  const canActOnActiveStep = (() => {
    if (!activeStep || !requestDoc || !user) return false;
    if (!['in_review', 'escalated'].includes(requestDoc.status)) return false;
    if (user.role === 'admin') return false;
    const isRequester =
      (requestDoc.requester?._id || requestDoc.requester)?.toString() === userIdStr;
    if (isRequester && activeStep.approverRole !== 'requester') return false;
    const isAssigned = (activeStep.approver?._id || activeStep.approver)?.toString() === userIdStr;
    const isPrincipalEscalated = activeStep.escalated && user.role === 'principal';
    return isAssigned || isPrincipalEscalated;
  })();

  const handleApprove = async (step) => {
    setActing(true);
    try {
      const res = await api.post(`/approvals/${step._id}/decide`, {
        decision: 'approved',
        reason: approveNote.trim(),
      });
      toast.success(res.message || 'Step approved');
      setApproveNote('');
      await fetchDetail();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Approval failed');
    } finally {
      setActing(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) {
      toast.error('A rejection reason is mandatory.');
      return;
    }
    setActing(true);
    try {
      const res = await api.post(`/approvals/${rejectStep._id}/decide`, {
        decision: 'rejected',
        reason: rejectReason.trim(),
      });
      toast.success(res.message || 'Request rejected');
      setRejectStep(null);
      setRejectReason('');
      await fetchDetail();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Rejection failed');
    } finally {
      setActing(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (errorMsg || !requestDoc) {
    return (
      <Card>
        <div className="py-10 text-center space-y-3">
          <AlertTriangle className="h-10 w-10 text-rose-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {errorMsg || 'Request not found'}
          </p>
          <Link to="/requests/mine">
            <Button variant="outline" size="sm">
              Back to My Requests
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  const details = requestDoc.details || {};

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/requests/mine">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-brand-600 dark:text-brand-400">
                {requestDoc.requestId}
              </span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-semibold capitalize ${
                  STATUS_STYLE[requestDoc.status] || STATUS_STYLE.submitted
                }`}
              >
                {requestDoc.status.replace('_', ' ')}
              </span>
              {requestDoc.isSensitive && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 font-medium">
                  Sensitive / Confidential
                </span>
              )}
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              {requestDoc.title}
            </h1>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-5">
          {/* Request Metadata */}
          <Card>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Request Summary
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Requester</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {requestDoc.requester?.name} ({requestDoc.requester?.designation || requestDoc.requester?.role})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Department</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {requestDoc.department || 'General'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Request Type</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 capitalize">
                  {requestDoc.type.replace(/_/g, ' ')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Workflow Rule</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {requestDoc.ruleSnapshot?.name || requestDoc.ruleSnapshot?.ruleName || 'Institutional Chain'}
                </dd>
              </div>
              {requestDoc.amount > 0 && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Amount</dt>
                  <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    ₹{Number(requestDoc.amount).toLocaleString('en-IN')}
                  </dd>
                </div>
              )}
              {details.venue && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Venue</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {details.venue}
                  </dd>
                </div>
              )}
              {details.eventDate && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Schedule</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {details.eventDate} ({details.startTime || ''} – {details.endTime || ''})
                  </dd>
                </div>
              )}
              {details.location && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Location</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {details.location}
                  </dd>
                </div>
              )}
            </dl>

            {details.description && (
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Description</p>
                <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {details.description}
                </p>
              </div>
            )}

            {(requestDoc.citedClause || requestDoc.agentSuggestion) && (
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                {requestDoc.citedClause && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Cited Policy Clause:{' '}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {requestDoc.citedClause}
                    </span>
                  </div>
                )}
                {requestDoc.executionResult?.executed && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1.5">
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                      Post-Approval Module Actions Executed
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-emerald-700 dark:text-emerald-300">
                      {requestDoc.executionResult.roomBookingId && (
                        <span>Room Booking Confirmed</span>
                      )}
                      {requestDoc.executionResult.eventId && (
                        <Link
                          to={`/m5/events/${requestDoc.executionResult.eventId}`}
                          className="underline font-medium"
                        >
                          View Published Event
                        </Link>
                      )}
                      {requestDoc.executionResult.guestPassesEnabled && (
                        <Link
                          to={`/m3/visitors/register?eventRequestId=${requestDoc._id}`}
                          className="underline font-medium"
                        >
                          Issue Event Guest Visitor Pass
                        </Link>
                      )}
                    </div>
                  </div>
                )}
                {requestDoc.agentSuggestion?.classification && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Classifier: <strong>{requestDoc.agentSuggestion.classification.suggestedType}</strong>
                    </span>
                    <span>· Risk: {requestDoc.agentSuggestion.classification.risk}</span>
                    {requestDoc.agentSuggestion.bypassedExternalAI && (
                      <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
                        External AI Bypassed
                      </span>
                    )}
                    {requestDoc.agentSuggestion.requiresManualHandling && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        Manual Handling Fallback
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Active Human Approval Controls */}
          {canActOnActiveStep && (
            <Card className="border-brand-300 dark:border-brand-700 bg-brand-50/40 dark:bg-brand-950/20">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand-600" />
                Action Required: {activeStep.stepLabel}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Only human decision-makers can approve or reject this step. Rejecting requires a recorded reason.
              </p>

              <div className="mt-3">
                <input
                  type="text"
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="Optional remark when approving..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-2.5">
                <Button size="sm" disabled={acting} onClick={() => handleApprove(activeStep)}>
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                  {acting ? 'Processing...' : 'Approve Step'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={acting}
                  onClick={() => {
                    setRejectStep(activeStep);
                    setRejectReason('');
                  }}
                >
                  <XCircle className="h-4 w-4 mr-1.5 text-rose-600" />
                  Reject Step
                </Button>
              </div>
            </Card>
          )}
        </div>

        {/* Ordered Approval Stepper */}
        <Card>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Approval Chain Progress
          </h2>
          <ol className="space-y-3">
            {steps.map((step) => {
              const isCurrent =
                step.decision === 'pending' && step.order === requestDoc.currentStepOrder;
              return (
                <li
                  key={step._id}
                  className={`p-3 rounded-xl border text-xs ${
                    step.decision === 'approved'
                      ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20'
                      : step.decision === 'rejected'
                      ? 'border-rose-200 bg-rose-50/50 dark:border-rose-900 dark:bg-rose-950/20'
                      : isCurrent
                      ? 'border-brand-400 bg-brand-50/60 dark:border-brand-700 dark:bg-brand-950/30'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {step.order}. {step.stepLabel}
                    </span>
                    <span className="capitalize font-medium text-[11px] flex items-center gap-1">
                      {step.decision === 'approved' && (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Approved
                        </>
                      )}
                      {step.decision === 'rejected' && (
                        <>
                          <XCircle className="h-3.5 w-3.5 text-rose-600" /> Rejected
                        </>
                      )}
                      {step.decision === 'pending' && (
                        <>
                          <Clock className="h-3.5 w-3.5 text-amber-600" />{' '}
                          {isCurrent ? 'Awaiting' : 'Queued'}
                        </>
                      )}
                    </span>
                  </div>

                  <p className="text-slate-600 dark:text-slate-300 mt-1">
                    Approver: {step.approver?.name || step.approverRole}
                  </p>

                  {step.originalApprover && (
                    <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-0.5 flex items-center gap-1">
                      <ArrowRightLeft className="h-3 w-3" />
                      Delegated from {step.originalApprover.name}
                    </p>
                  )}

                  {step.escalated && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                      Escalated after SLA deadline
                    </p>
                  )}

                  {step.reason && (
                    <p className="mt-1.5 p-2 rounded bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300">
                      Reason: {step.reason}
                    </p>
                  )}

                  {step.decidedAt && (
                    <p className="text-[11px] text-slate-400 mt-1">
                      Decided {new Date(step.decidedAt).toLocaleString()}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      </div>

      {/* Mandatory Rejection Reason Modal */}
      {rejectStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Reject {requestDoc.requestId} — {rejectStep.stepLabel}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rejecting a step requires a clear reason recorded in the audit trail.
            </p>
            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <textarea
                rows={3}
                required
                autoFocus
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Enter mandatory rejection reason..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRejectStep(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={acting}>
                  {acting ? 'Rejecting...' : 'Confirm Rejection'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default RequestDetailPage;
