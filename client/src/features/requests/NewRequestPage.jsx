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
  ArrowRight,
  CheckCircle2,
  ArrowLeft,
  Sparkles,
  BookOpen,
  ShieldCheck,
  AlertTriangle,
  UserCheck,
  Building2,
  Briefcase,
  Award,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useAuthStore } from '../../store/authStore';
import { FALLBACK_STAFF_DIRECTORY } from '../../app/permissions';

const DEPARTMENT_OPTIONS = [
  'ISE',
  'CSE',
  'ECE',
  'ME',
  'Education',
  'Hostel',
  'Library',
  'Placement',
  'Maintenance',
  'Office',
  'Security',
  'Canteen',
  'Administration',
];

const BUILDING_OPTIONS = [
  'ISE Academic Block',
  'CSE Block',
  'Lecture Hall Complex',
  'Central Library',
  'Admin & Office Block',
  'Hostel Block A',
  'Hostel Block B',
  'Hostel Block C',
  'Campus Canteen',
  'Auditorium',
];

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
    description: 'Lab gear, library books, canteen supplies, or event procurement.',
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
    value: 'visitor_entry',
    label: 'Visitor / Appointment Pass',
    description: 'Schedule a campus guest or select a person to meet for pass approval.',
    icon: UserCheck,
  },
  {
    value: 'hostel_leave',
    label: 'Hostel Leave / Outpass',
    description: 'Outstation or overnight leave approval routed through Wardens.',
    icon: Building2,
  },
  {
    value: 'library_book',
    label: 'Library Book Request',
    description: 'Book procurement or edition request routed to Chief Librarian.',
    icon: BookOpen,
  },
  {
    value: 'placement_activity',
    label: 'Placement Activity',
    description: 'Pre-placement talk, drive, or training request routed to TPO.',
    icon: Briefcase,
  },
  {
    value: 'certificate_request',
    label: 'Bonafide / Certificate',
    description: 'Official bonafide, transcript, or verification letter from Office.',
    icon: Award,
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
  const [location, setLocation] = useState('ISE Academic Block');
  const [roomLocation, setRoomLocation] = useState('');
  const [hosts, setHosts] = useState([]);
  const [personToMeetId, setPersonToMeetId] = useState('');
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [visitDate, setVisitDate] = useState('');
  const [visitCategory, setVisitCategory] = useState('Friend / Family');
  const [hostelBlock, setHostelBlock] = useState('Block-A');
  const [hostelRoom, setHostelRoom] = useState('');
  const [departureDate, setDepartureDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [bookTitle, setBookTitle] = useState('');
  const [isbn, setIsbn] = useState('');
  const [copies, setCopies] = useState('1');
  const [companyName, setCompanyName] = useState('');
  const [expectedStudents, setExpectedStudents] = useState('60');
  const [certificateType, setCertificateType] = useState('Bonafide Certificate');

  const [coordinators, setCoordinators] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [classroomId, setClassroomId] = useState('');
  const [requiresCatering, setRequiresCatering] = useState(false);
  const [cateringHeadcount, setCateringHeadcount] = useState('50');
  const [cateringNotes, setCateringNotes] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Smart Request Assistant (Free-text Classifier + Policy retrieval + Manual Fallback)
  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [analysisError, setAnalysisError] = useState(false);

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
    const fetchClassrooms = async () => {
      try {
        const res = await api.get('/classrooms');
        setClassrooms(res.data || []);
      } catch {
        setClassrooms([]);
      }
    };
    const fetchHosts = async () => {
      try {
        const res = await api.get('/users/directory?scope=hosts');
        const list = Array.isArray(res.data) && res.data.length > 0 ? res.data : FALLBACK_STAFF_DIRECTORY;
        setHosts(list);
        if (list.length > 0 && !personToMeetId) {
          setPersonToMeetId(list[0]._id);
        }
      } catch {
        setHosts(FALLBACK_STAFF_DIRECTORY);
        if (!personToMeetId) {
          setPersonToMeetId(FALLBACK_STAFF_DIRECTORY[0]._id);
        }
      }
    };
    fetchCoordinators();
    fetchClassrooms();
    fetchHosts();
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

  const runAnalysis = async (textToAnalyze = rawText) => {
    const trimmed = textToAnalyze.trim();
    if (!trimmed) return;
    setAnalyzing(true);
    setAnalysisError(false);
    try {
      const res = await api.post('/requests/analyze', {
        rawText: trimmed,
        title: title.trim(),
        details: { venue, location, capacity },
        amount: Number(amount || 0),
        isSensitive: isSensitive || type === 'sensitive_grievance',
      });
      const data = res.data;
      setAnalysis(data);

      const cls = data?.classification || {};
      if (
        !cls.fallback &&
        cls.suggestedType &&
        REQUEST_TYPE_OPTIONS.some((opt) => opt.value === cls.suggestedType)
      ) {
        handleTypeChange(cls.suggestedType);
      }
      if (cls.isSensitive) {
        setIsSensitive(true);
      }
      if (cls.risk) {
        setRisk(cls.risk);
      }
      if (!title.trim()) {
        setTitle(trimmed.slice(0, 80));
      }
      if (!description.trim()) {
        setDescription(trimmed);
      }
      if (cls.extractedDetails?.amount && !amount) {
        setAmount(String(cls.extractedDetails.amount));
      }
      if (cls.extractedDetails?.venue && !venue) {
        setVenue(cls.extractedDetails.venue);
      }
      if (cls.extractedDetails?.location && !location) {
        setLocation(cls.extractedDetails.location);
      }
      if (cls.extractedDetails?.capacity) {
        setCapacity(String(cls.extractedDetails.capacity));
      }
    } catch {
      setAnalysisError(true);
      setAnalysis({
        requiresManualHandling: true,
        classification: {
          fallback: true,
          fallbackMessage: 'AI service unavailable — please select the request category manually below.',
        },
        policy: {
          found: false,
          citedClause: 'No matching policy clause was found.',
        },
      });
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    if (rawText.trim().length < 15) return undefined;
    const timer = setTimeout(() => {
      runAnalysis(rawText);
    }, 650);
    return () => clearTimeout(timer);
  }, [rawText]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || title.trim().length < 3) {
      toast.error('Please enter a descriptive request title (at least 3 characters).');
      return;
    }

    const details = {
      description: (description || rawText).trim(),
    };

    if (type === 'student_event') {
      details.venue = venue.trim();
      if (classroomId) details.classroomId = classroomId;
      details.eventDate = eventDate;
      details.startTime = startTime;
      details.endTime = endTime;
      details.capacity = Number(capacity) || 0;
      if (facultyCoordinatorId) {
        details.facultyCoordinatorId = facultyCoordinatorId;
      }
      if (requiresCatering) {
        details.requiresCatering = true;
        details.cateringHeadcount = Number(cateringHeadcount || capacity) || 50;
        details.cateringNotes = cateringNotes.trim();
        details.cateringPickupTime = `${eventDate || 'Event Day'} ${startTime || '10:00'}`.trim();
      }
    } else if (type === 'purchase') {
      details.vendorName = vendorName.trim();
    } else if (type === 'maintenance') {
      details.location = roomLocation.trim() ? `${location} — ${roomLocation.trim()}` : location;
    } else if (type === 'visitor_entry') {
      const selectedHost = hosts.find((h) => h._id === personToMeetId);
      details.personToMeetId = personToMeetId || undefined;
      details.personToMeet = selectedHost
        ? `${selectedHost.name} (${selectedHost.designation || selectedHost.role}, ${selectedHost.department || 'Campus'})`
        : '';
      details.visitorName = visitorName.trim();
      details.visitorPhone = visitorPhone.trim();
      details.visitDate = visitDate;
      details.visitCategory = visitCategory;
    } else if (type === 'hostel_leave') {
      details.hostelBlock = hostelBlock;
      details.roomNumber = hostelRoom.trim();
      details.departureDate = departureDate;
      details.returnDate = returnDate;
    } else if (type === 'library_book') {
      details.bookTitle = bookTitle.trim();
      details.isbn = isbn.trim();
      details.copies = Number(copies) || 1;
    } else if (type === 'placement_activity') {
      details.companyName = companyName.trim();
      details.expectedStudents = Number(expectedStudents) || 0;
    } else if (type === 'certificate_request') {
      details.certificateType = certificateType;
    }

    const suggested = analysis?.classification?.suggestedType;
    const overrideReason =
      suggested && !analysis?.classification?.fallback && suggested !== type
        ? `Requester selected '${type}' manually instead of agent suggestion '${suggested}'`
        : '';

    setSubmitting(true);
    try {
      const res = await api.post('/requests', {
        type,
        rawText: rawText.trim(),
        title: title.trim(),
        details,
        department: department.trim(),
        amount: type === 'purchase' ? Number(amount || 0) : 0,
        isSensitive: isSensitive || type === 'sensitive_grievance',
        risk,
        overrideReason,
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
          {/* Smart Free-Text Classifier + Policy Retrieval */}
          <Card className="border-brand-200 dark:border-brand-800/70 bg-brand-50/30 dark:bg-brand-950/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-brand-600" />
                Describe Your Request in Plain Text (Optional)
              </h2>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" /> PII auto-redacted · Sensitive grievances stay private
              </span>
            </div>

            <textarea
              rows={3}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="e.g., Organize a 2-day AI Hackathon in Main Auditorium for 150 students next week..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={analyzing || !rawText.trim()}
                onClick={() => runAnalysis(rawText)}
              >
                <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                {analyzing ? 'Analyzing...' : 'Classify & Check Policy'}
              </Button>

              {analysis && (
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  {analysis.bypassedExternalAI
                    ? 'External AI bypassed (sensitive grievance)'
                    : analysis.redactionCount > 0
                    ? `${analysis.redactionCount} PII item(s) masked before AI`
                    : 'Classified & policy checked'}
                </span>
              )}
            </div>

            {(analysis?.classification?.fallback || analysisError) && (
              <div className="mt-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  {analysis?.classification?.fallbackMessage ||
                    'AI assistant could not auto-classify — select a category manually below.'}
                </div>
              </div>
            )}

            {analysis?.classification?.missingFields?.length > 0 && (
              <div className="mt-3 p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs text-sky-800 dark:text-sky-300">
                <strong>Missing details detected by Classifier:</strong>{' '}
                {analysis.classification.missingFields.join(', ')} — please fill these in below.
              </div>
            )}
          </Card>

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
                    Department / Sector
                  </label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    {!DEPARTMENT_OPTIONS.includes(department) && department ? (
                      <option value={department}>{department}</option>
                    ) : null}
                    {DEPARTMENT_OPTIONS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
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
                              {c.name} — {c.designation || 'Faculty'} ({c.department || 'Campus'})
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Classroom / Venue (Checks Timetable &amp; Booking Clashes)
                      </label>
                      {classrooms.length > 0 && (
                        <select
                          value={classroomId}
                          onChange={(e) => {
                            const selectedId = e.target.value;
                            setClassroomId(selectedId);
                            const roomObj = classrooms.find((c) => c._id === selectedId);
                            if (roomObj) {
                              setVenue(`${roomObj.roomNo} (${roomObj.building})`);
                            }
                          }}
                          className="w-full mb-2 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="">-- Custom venue or select campus room --</option>
                          {classrooms.map((rm) => (
                            <option key={rm._id} value={rm._id}>
                              {rm.roomNo} · {rm.building} (Cap {rm.capacity})
                            </option>
                          ))}
                        </select>
                      )}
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

                  <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requiresCatering}
                        onChange={(e) => setRequiresCatering(e.target.checked)}
                        className="rounded border-amber-300 text-brand-600"
                      />
                      Auto-raise Bulk Event Catering Order routed to Canteen Manager upon final approval
                    </label>
                    {requiresCatering && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <input
                          type="number"
                          min="1"
                          value={cateringHeadcount}
                          onChange={(e) => setCateringHeadcount(e.target.value)}
                          placeholder="Catering headcount"
                          className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900"
                        />
                        <input
                          type="text"
                          value={cateringNotes}
                          onChange={(e) => setCateringNotes(e.target.value)}
                          placeholder="Menu / refreshment notes for Canteen Manager"
                          className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900"
                        />
                      </div>
                    )}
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
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {Number(amount || 0) > 100000
                        ? 'High-value tier (> ₹100,000): escalates through Principal & Management Trust.'
                        : Number(amount || 0) > 25000
                        ? 'Above department limit (₹25,001–₹100,000): includes Office & Principal.'
                        : 'Within department limit (<= ₹25,000): Faculty -> HOD -> Office.'}
                    </p>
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Building / Block
                    </label>
                    <select
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      {BUILDING_OPTIONS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Room / Lab No.
                    </label>
                    <input
                      type="text"
                      value={roomLocation}
                      onChange={(e) => setRoomLocation(e.target.value)}
                      placeholder="e.g., Lab 204 / Seminar Room"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {type === 'visitor_entry' && (
                <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Person to Meet *
                      </label>
                      <select
                        value={personToMeetId}
                        onChange={(e) => setPersonToMeetId(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      >
                        {hosts.length === 0 ? (
                          <option value="">Loading institutional directory...</option>
                        ) : (
                          hosts.map((h) => (
                            <option key={h._id} value={h._id}>
                              {h.name} — {h.designation || h.role} ({h.department || h.sector || 'Campus'})
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Visitor Category / Visit Type
                      </label>
                      <select
                        value={visitCategory}
                        onChange={(e) => setVisitCategory(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      >
                        <option value="Friend / Family">Friend / Family</option>
                        <option value="Parent / Guardian">Parent / Guardian</option>
                        <option value="Academic / Guest Lecture">Academic / Guest Lecture</option>
                        <option value="Placement / Recruiter">Placement / Recruiter</option>
                        <option value="Official / Accreditation">Official / Accreditation</option>
                        <option value="Vendor / Maintenance">Vendor / Maintenance</option>
                        <option value="Alumni">Alumni</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Visitor Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={visitorName}
                        onChange={(e) => setVisitorName(e.target.value)}
                        placeholder="Guest / Parent / Recruiter name"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Visitor Contact Phone
                      </label>
                      <input
                        type="tel"
                        value={visitorPhone}
                        onChange={(e) => setVisitorPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Visit Date
                      </label>
                      <input
                        type="date"
                        value={visitDate}
                        onChange={(e) => setVisitDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              )}

              {type === 'hostel_leave' && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Hostel Block *
                    </label>
                    <select
                      value={hostelBlock}
                      onChange={(e) => setHostelBlock(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      <option value="Block-A">Hostel Block-A</option>
                      <option value="Block-B">Hostel Block-B</option>
                      <option value="Block-C">Hostel Block-C</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Room Number
                    </label>
                    <input
                      type="text"
                      value={hostelRoom}
                      onChange={(e) => setHostelRoom(e.target.value)}
                      placeholder="e.g., B-204"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Departure Date
                    </label>
                    <input
                      type="date"
                      value={departureDate}
                      onChange={(e) => setDepartureDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Return Date
                    </label>
                    <input
                      type="date"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {type === 'library_book' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Book / Reference Title
                    </label>
                    <input
                      type="text"
                      value={bookTitle}
                      onChange={(e) => setBookTitle(e.target.value)}
                      placeholder="e.g., Designing Data-Intensive Applications"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      ISBN (Optional)
                    </label>
                    <input
                      type="text"
                      value={isbn}
                      onChange={(e) => setIsbn(e.target.value)}
                      placeholder="978-1449373320"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Copies
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={copies}
                      onChange={(e) => setCopies(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {type === 'placement_activity' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Recruiter / Company Name
                    </label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g., Acme Cloud Systems"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Expected Eligible Students
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={expectedStudents}
                      onChange={(e) => setExpectedStudents(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {type === 'certificate_request' && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Certificate Type *
                  </label>
                  <select
                    value={certificateType}
                    onChange={(e) => setCertificateType(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Bonafide Certificate">Bonafide Certificate</option>
                    <option value="Official Transcript / Grade Card">Official Transcript / Grade Card</option>
                    <option value="Transfer / Migration Certificate">Transfer / Migration Certificate</option>
                    <option value="Fee Payment / Scholarship Letter">Fee Payment / Scholarship Letter</option>
                    <option value="Character & Conduct Certificate">Character & Conduct Certificate</option>
                  </select>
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

          {/* Policy Agent Clause Citation */}
          <Card>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-brand-600" /> Matching Policy Clause
            </h2>
            {analysis?.policy ? (
              <div className="mt-2.5 text-xs space-y-1.5">
                {analysis.policy.found ? (
                  <>
                    <div className="font-semibold text-brand-700 dark:text-brand-300">
                      {analysis.policy.clauseId} — {analysis.policy.clauseTitle}
                    </div>
                    <p className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                      “{analysis.policy.excerpt}”
                    </p>
                  </>
                ) : (
                  <p className="text-amber-700 dark:text-amber-400">
                    {analysis.policy.citedClause || 'No matching policy clause was found.'}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                Type a description above or submit the request to quote the applicable institutional policy clause automatically.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default NewRequestPage;
