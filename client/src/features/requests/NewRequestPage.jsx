import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Send,
  Calendar,
  ShoppingBag,
  FileWarning,
  ShieldAlert,
  Wrench,
  PackageSearch,
  ArrowRight,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useAuthStore } from '../../store/authStore';

const REQUEST_TYPE_OPTIONS = [
  {
    value: 'student_event',
    label: 'Student Event',
    description: 'Clubs, workshops, hackathons, or student-led campus events.',
    icon: Calendar,
  },
  {
    value: 'purchase',
    label: 'Purchase Requisition',
    description: 'Lab gear, supplies, software, or event procurement.',
    icon: ShoppingBag,
  },
  {
    value: 'academic_grievance',
    label: 'Academic Grievance',
    description: 'Attendance, evaluation, lab access, or academic concerns.',
    icon: FileWarning,
  },
  {
    value: 'sensitive_grievance',
    label: 'Sensitive Grievance',
    description: 'Confidential complaint routed exclusively to the Grievance Committee.',
    icon: ShieldAlert,
  },
  {
    value: 'maintenance',
    label: 'Facility / Maintenance',
    description: 'Electrical, plumbing, Wi-Fi, HVAC, or equipment repair.',
    icon: Wrench,
  },
  {
    value: 'lost_item_claim',
    label: 'Lost Item Claim',
    description: 'Claim verification routed through Campus Security.',
    icon: PackageSearch,
  },
];

const NewRequestPage = () => {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const [type, setType] = useState('student_event');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState(user?.department || 'ISE');
  const [amount, setAmount] = useState('');
  const [isSensitive, setIsSensitive] = useState(false);
  const [risk, setRisk] = useState('low');

  // Event-specific details
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('13:00');
  const [capacity, setCapacity] = useState('100');
  const [facultyCoordinatorId, setFacultyCoordinatorId] = useState('');

  // Extra type-specific details
  const [vendorName, setVendorName] = useState('');
  const [location, setLocation] = useState('');

  const [coordinators, setCoordinators] = useState([]);
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const fetchCoordinators = async () => {
      try {
        const res = await api.get('/requests/coordinators');
        const list = res.data || [];
        setCoordinators(list);
        if (list.length > 0 && !facultyCoordinatorId) {
          const sameDept = list.find(
            (c) =>
              user?.department &&
              c.department?.toLowerCase() === user.department.toLowerCase()
          );
          setFacultyCoordinatorId((sameDept || list[0])._id);
        }
      } catch {
        // Non-blocking fallback: backend resolves department faculty automatically
      }
    };
    fetchCoordinators();
  }, [user?.department]);

  useEffect(() => {
    const sensitiveFlag = isSensitive || type === 'sensitive_grievance';
    const numericAmount = type === 'purchase' ? Number(amount || 0) : 0;

    let cancelled = false;
    const fetchPreview = async () => {
      setPreviewLoading(true);
      try {
        const res = await api.get('/requests/preview-chain', {
          params: {
            type,
            amount: numericAmount,
            isSensitive: sensitiveFlag ? 'true' : 'false',
          },
        });
        if (!cancelled) {
          setPreview(res.data);
        }
      } catch {
        if (!cancelled) setPreview(null);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    };
    fetchPreview();
    return () => {
      cancelled = true;
    };
  }, [type, amount, isSensitive]);

  const handleTypeChange = (nextType) => {
    setType(nextType);
    if (nextType === 'sensitive_grievance') {
      setIsSensitive(true);
    } else if (type === 'sensitive_grievance') {
      setIsSensitive(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || title.trim().length < 3) {
      toast.error('Please enter a descriptive request title (at least 3 characters).');
      return;
    }

    const details = {
      description: description.trim(),
    };

    if (type === 'student_event') {
      details.venue = venue.trim();
      details.eventDate = eventDate;
      details.startTime = startTime;
      details.endTime = endTime;
      details.capacity = Number(capacity) || 0;
      if (facultyCoordinatorId) {
        details.facultyCoordinatorId = facultyCoordinatorId;
      }
    } else if (type === 'purchase') {
      details.vendorName = vendorName.trim();
    } else if (type === 'maintenance') {
      details.location = location.trim();
    }

    setSubmitting(true);
    try {
      const res = await api.post('/requests', {
        type,
        title: title.trim(),
        details,
        department: department.trim(),
        amount: type === 'purchase' ? Number(amount || 0) : 0,
        isSensitive: isSensitive || type === 'sensitive_grievance',
        risk,
      });

      const created = res.data?.request;
      toast.success(`Request ${created?.requestId || ''} submitted into the approval chain!`);
      navigate(`/requests/${created._id}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to submit request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Send className="h-6 w-6 text-brand-600" /> New Institutional Request
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Submit a request and track it step-by-step through the deterministic human approval chain.
          </p>
        </div>

        <Link to="/requests/mine">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4 mr-1.5" /> My Requests
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-2 space-y-5">
          <Card>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              1. Request Category
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {REQUEST_TYPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = type === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleTypeChange(opt.value)}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      active
                        ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-950/30 ring-1 ring-brand-500'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-slate-100">
                      <Icon className={`h-4 w-4 ${active ? 'text-brand-600' : 'text-slate-400'}`} />
                      {opt.label}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              2. Request Details
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Request Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    type === 'student_event'
                      ? 'e.g., AI & Robotics Campus Hackathon 2026'
                      : 'Brief summary of your request'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="ISE / CSE / ECE"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Urgency / Risk Level
                  </label>
                  <select
                    value={risk}
                    onChange={(e) => setRisk(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              {type === 'student_event' && (
                <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Faculty Coordinator *
                      </label>
                      <select
                        value={facultyCoordinatorId}
                        onChange={(e) => setFacultyCoordinatorId(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      >
                        {coordinators.length === 0 ? (
                          <option value="">Auto-assign Department Faculty</option>
                        ) : (
                          coordinators.map((c) => (
                            <option key={c._id} value={c._id}>
                              {c.name} ({c.department || 'Faculty'})
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Proposed Venue
                      </label>
                      <input
                        type="text"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        placeholder="e.g., Main Campus Auditorium"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Event Date
                      </label>
                      <input
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Start
                      </label>
                      <input
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        End
                      </label>
                      <input
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Expected Participants
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      className="w-full sm:w-44 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {type === 'purchase' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Estimated Amount (INR) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="e.g., 18000"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Vendor / Supplier (Optional)
                    </label>
                    <input
                      type="text"
                      value={vendorName}
                      onChange={(e) => setVendorName(e.target.value)}
                      placeholder="Vendor name"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {type === 'maintenance' && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Building / Room Location
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., ISE Block Lab 2"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              {type === 'academic_grievance' && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={isSensitive}
                    onChange={(e) => setIsSensitive(e.target.checked)}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  Mark as confidential / sensitive (routes exclusively to Grievance Committee)
                </label>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description / Justification
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Provide agenda, objective, justification, or supporting notes..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Request'}
              </Button>
            </div>
          </Card>
        </form>

        {/* Deterministic Approval Chain Preview */}
        <div className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Deterministic Approval Chain
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Determined strictly by institutional Workflow Rules (never AI). Nobody may approve their own request.
            </p>

            {previewLoading ? (
              <div className="py-8 flex justify-center">
                <LoadingSpinner size="sm" />
              </div>
            ) : preview ? (
              <div className="mt-4 space-y-3">
                <div className="text-xs font-medium text-brand-700 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/40 px-2.5 py-1.5 rounded-lg">
                  Rule: {preview.ruleName}
                </div>

                <ol className="space-y-2.5">
                  {(preview.chain || []).map((step, idx) => (
                    <li
                      key={`${step.order}-${step.role}`}
                      className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50"
                    >
                      <span className="h-5 w-5 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {step.order || idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          {step.label}
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Role: {step.role} · SLA {step.slaHours || 24}h
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>

                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 pt-1">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Audit trail logged at submission and every human decision.
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-4">Unable to preview chain right now.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default NewRequestPage;
