import { REQUEST_TYPES } from '../models/Request.js';
import { redactPII, redactObjectPII } from './piiRedactor.js';

const SENSITIVE_KEYWORDS = [
  'harassment',
  'sexual',
  'ragging',
  'discrimination',
  'bullying',
  'assault',
  'threat',
  'confidential',
  'sensitive grievance',
  'whistleblow',
  'abuse',
  'misconduct',
];

const KEYWORD_RULES = [
  {
    type: 'student_event',
    keywords: [
      'event',
      'hackathon',
      'workshop',
      'seminar',
      'conference',
      'symposium',
      'summit',
      'cultural',
      'fest',
      'tournament',
      'club',
      'guest lecture',
      'tech talk',
      'expo',
      'orientation',
      'auditorium',
      'audi-',
      'organize',
      'host ',
    ],
  },
  {
    type: 'purchase',
    keywords: [
      'purchase',
      'buy',
      'procure',
      'procurement',
      'quotation',
      'vendor',
      'invoice',
      'budget',
      'laptop',
      'server',
      'license',
      'furniture',
      'reimbursement',
      'equipment',
    ],
  },
  {
    type: 'academic_grievance',
    keywords: [
      'grievance',
      'attendance shortage',
      're-evaluation',
      'revaluation',
      'marks',
      'grading',
      'exam',
      'timetable clash',
      'academic complaint',
      'internal assessment',
    ],
  },
  {
    type: 'maintenance',
    keywords: [
      'maintenance',
      'broken',
      'repair',
      'leak',
      'leakage',
      'electrical',
      'plumbing',
      'wifi',
      'network down',
      'projector',
      'air conditioner',
      'hvac',
      'fan',
      'light',
      'washroom',
    ],
  },
  {
    type: 'lost_item_claim',
    keywords: [
      'lost item',
      'found item',
      'claim',
      'missing wallet',
      'missing phone',
      'missing laptop',
      'lost id',
      'lost bag',
      'belonging',
    ],
  },
  {
    type: 'attendance_correction',
    keywords: ['attendance correction', 'missed attendance', 'mark present', 'biometric mismatch'],
  },
  {
    type: 'hostel_leave',
    keywords: ['hostel leave', 'outing pass', 'night out', 'home leave', 'warden leave'],
  },
  {
    type: 'hostel_complaint',
    keywords: ['hostel complaint', 'dormitory', 'hostel room', 'warden complaint', 'hostel mess'],
  },
  {
    type: 'library_book',
    keywords: ['library book', 'issue book', 'borrow book', 'journal request', 'reference book'],
  },
  {
    type: 'visitor_entry',
    keywords: ['visitor entry', 'gate pass', 'guest entry', 'parent visit', 'security gate'],
  },
  {
    type: 'placement_activity',
    keywords: ['placement drive', 'internship drive', 'campus placement', 'tpo', 'recruitment drive'],
  },
  {
    type: 'certificate_request',
    keywords: ['bonafide', 'study certificate', 'transfer certificate', 'transcript', 'character certificate'],
  },
  {
    type: 'canteen_complaint',
    keywords: ['canteen', 'food quality', 'cafeteria hygiene', 'catering'],
  },
];

const extractAmount = (text = '', fallbackAmount = 0) => {
  if (fallbackAmount && Number(fallbackAmount) > 0) return Number(fallbackAmount);
  const match = text.match(/(?:\u20b9|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)/i);
  if (match && match[1]) {
    const parsed = Number(match[1].replace(/,/g, ''));
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return 0;
};

const extractCapacity = (text = '', fallbackCapacity = 0) => {
  if (fallbackCapacity && Number(fallbackCapacity) > 0) return Number(fallbackCapacity);
  const match = text.match(/\b(\d{2,4})\s+(?:students|participants|attendees|people|seats)\b/i);
  if (match && match[1]) {
    const parsed = Number(match[1]);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return 0;
};

const extractVenueOrLocation = (text = '', existing = '') => {
  if (existing && typeof existing === 'string' && existing.trim()) return existing.trim();
  const knownVenues = [
    'Main Campus Auditorium',
    'Main Auditorium',
    'Auditorium',
    'Open Air Amphitheatre',
    'Seminar Hall',
    'Conference Hall',
    'LHC-101',
    'CS-LAB-1',
    'Computer Center',
    'Football Ground',
    'Indoor Sports Complex',
  ];
  const lower = text.toLowerCase();
  for (const v of knownVenues) {
    if (lower.includes(v.toLowerCase())) return v;
  }
  const atMatch = text.match(/\b(?:in|at)\s+(?:the\s+)?([A-Z][A-Za-z0-9\-\s]{2,35}(?:Hall|Lab|Block|Room|Auditorium|Ground|Center))/);
  if (atMatch && atMatch[1]) return atMatch[1].trim();
  return '';
};

const computeRisk = ({ type, amount, isSensitive, text }) => {
  const lower = (text || '').toLowerCase();
  if (isSensitive || type === 'sensitive_grievance') return 'high';
  if (/\b(urgent|emergency|fire|short circuit|safety hazard|critical)\b/i.test(lower)) {
    return 'critical';
  }
  if (type === 'purchase' && amount > 100000) return 'high';
  if (type === 'purchase' && amount > 25000) return 'medium';
  if (type === 'academic_grievance') return 'medium';
  return 'low';
};

const computeMissingFields = ({ type, details = {}, amount = 0 }) => {
  const missing = [];
  if (type === 'student_event') {
    if (!details.venue) missing.push('venue');
    if (!details.eventDate) missing.push('eventDate');
    if (!details.facultyCoordinatorId) missing.push('facultyCoordinatorId');
  } else if (type === 'purchase') {
    if (!amount || Number(amount) <= 0) missing.push('amount');
  } else if (type === 'maintenance') {
    if (!details.location && !details.venue) missing.push('location');
  }
  return missing;
};

/**
 * Optional External LLM Call (Gemini or OpenAI) using ONLY PII-redacted text.
 * Never invoked for sensitive grievances.
 */
const callExternalLLM = async ({ sanitizedText, redactedDetails }) => {
  const prompt = [
    'Classify this campus institutional request into JSON.',
    `Allowed types: ${REQUEST_TYPES.join(', ')}.`,
    'Respond ONLY with compact JSON: {"type": "...", "risk": "low|medium|high|critical", "summary": "...", "amount": 0, "venue": "", "missingFields": []}.',
    `Request text (PII redacted): ${sanitizedText}`,
    `Additional redacted details: ${JSON.stringify(redactedDetails || {})}`,
  ].join('\n');

  if (process.env.GEMINI_API_KEY) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      process.env.GEMINI_API_KEY
    )}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!response.ok) {
      throw new Error(`Gemini API HTTP ${response.status}`);
    }
    const payload = await response.json();
    const raw = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return JSON.parse(raw);
  }

  if (process.env.OPENAI_API_KEY) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!response.ok) {
      throw new Error(`OpenAI API HTTP ${response.status}`);
    }
    const payload = await response.json();
    const raw = payload?.choices?.[0]?.message?.content || '';
    return JSON.parse(raw);
  }

  return null;
};

/**
 * Classifier Agent (Section 10)
 * Job: Finds type, details, and risk; asks for missing information.
 * If it fails: User picks the type (manual fallback).
 * Privacy: Sensitive grievances bypass external AI completely; non-sensitive text is PII-redacted first.
 */
export const classifyRequest = async (input = {}, options = {}) => {
  const {
    rawText = '',
    title = '',
    type: explicitType = '',
    details = {},
    amount: explicitAmount = 0,
    isSensitive: explicitSensitive = false,
    knownNames = [],
  } = input;

  const combinedRaw = [title, rawText, details?.description].filter(Boolean).join(' ').trim();
  const lowerCombined = combinedRaw.toLowerCase();

  const detectedSensitive =
    Boolean(explicitSensitive) ||
    explicitType === 'sensitive_grievance' ||
    SENSITIVE_KEYWORDS.some((kw) => lowerCombined.includes(kw));

  const redaction = redactPII(combinedRaw, { knownNames });
  const detailsRedaction = redactObjectPII(details, { knownNames });

  // Privacy Rule: Sensitive grievances bypass external AI completely
  if (detectedSensitive) {
    const amount = extractAmount(redaction.sanitizedText, explicitAmount);
    return {
      suggestedType: 'sensitive_grievance',
      confidence: 1,
      risk: 'high',
      isSensitive: true,
      bypassedExternalAI: true,
      redactedText: redaction.sanitizedText,
      redactionCount: redaction.redactionCount + detailsRedaction.redactionCount,
      extractedDetails: {
        amount,
      },
      missingFields: [],
      source: 'sensitive_bypass',
      fallback: false,
      fallbackMessage: '',
    };
  }

  // Simulate or catch external AI failures gracefully -> User picks the type
  const hasExternalProvider = Boolean(
    options.llmClient || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY
  );

  if (options.forceAiFailure) {
    return {
      suggestedType: explicitType && REQUEST_TYPES.includes(explicitType) ? explicitType : 'general',
      confidence: 0,
      risk: 'low',
      isSensitive: false,
      bypassedExternalAI: false,
      redactedText: redaction.sanitizedText,
      redactionCount: redaction.redactionCount + detailsRedaction.redactionCount,
      extractedDetails: {
        amount: extractAmount(redaction.sanitizedText, explicitAmount),
      },
      missingFields: [],
      source: 'manual_fallback',
      fallback: true,
      fallbackMessage: 'AI classifier unavailable. User picks the request type manually.',
    };
  }

  if (hasExternalProvider) {
    try {
      const llmFn = options.llmClient || callExternalLLM;
      const aiResult = await llmFn({
        sanitizedText: redaction.sanitizedText,
        redactedDetails: detailsRedaction.sanitizedData,
      });

      if (aiResult && REQUEST_TYPES.includes(aiResult.type)) {
        const parsedAmount = extractAmount(
          redaction.sanitizedText,
          aiResult.amount || explicitAmount
        );
        const mergedDetails = {
          ...(details || {}),
          amount: parsedAmount,
          venue: aiResult.venue || extractVenueOrLocation(redaction.sanitizedText, details?.venue),
          capacity: extractCapacity(redaction.sanitizedText, details?.capacity),
        };
        const missingFields =
          Array.isArray(aiResult.missingFields) && aiResult.missingFields.length > 0
            ? aiResult.missingFields
            : computeMissingFields({ type: aiResult.type, details: mergedDetails, amount: parsedAmount });

        return {
          suggestedType: aiResult.type,
          confidence: 0.9,
          risk: ['low', 'medium', 'high', 'critical'].includes(aiResult.risk)
            ? aiResult.risk
            : computeRisk({ type: aiResult.type, amount: parsedAmount, isSensitive: false, text: redaction.sanitizedText }),
          isSensitive: aiResult.type === 'sensitive_grievance',
          bypassedExternalAI: false,
          redactedText: redaction.sanitizedText,
          redactionCount: redaction.redactionCount + detailsRedaction.redactionCount,
          extractedDetails: mergedDetails,
          missingFields,
          summary: aiResult.summary || '',
          source: 'external_llm',
          fallback: false,
          fallbackMessage: '',
        };
      }
    } catch (err) {
      return {
        suggestedType: explicitType && REQUEST_TYPES.includes(explicitType) ? explicitType : 'general',
        confidence: 0,
        risk: 'low',
        isSensitive: false,
        bypassedExternalAI: false,
        redactedText: redaction.sanitizedText,
        redactionCount: redaction.redactionCount + detailsRedaction.redactionCount,
        extractedDetails: {
          amount: extractAmount(redaction.sanitizedText, explicitAmount),
        },
        missingFields: [],
        source: 'manual_fallback',
        fallback: true,
        fallbackMessage: `AI classifier failed (${err.message}). User picks the type manually.`,
      };
    }
  }

  // Deterministic local classification heuristic (when no external LLM key is configured)
  const scores = KEYWORD_RULES.map((rule) => {
    const hits = rule.keywords.filter((kw) => lowerCombined.includes(kw)).length;
    return { type: rule.type, hits };
  }).sort((a, b) => b.hits - a.hits);

  const amount = extractAmount(redaction.sanitizedText, explicitAmount);
  const top = scores[0];

  let suggestedType =
    explicitType && REQUEST_TYPES.includes(explicitType) ? explicitType : 'general';
  let confidence = 0.4;
  let fallback = false;
  let fallbackMessage = '';

  if (top && top.hits > 0) {
    suggestedType = top.type;
    confidence = Math.min(0.95, 0.55 + top.hits * 0.15);
  } else if (amount > 0 && !explicitType) {
    suggestedType = 'purchase';
    confidence = 0.7;
  } else if (!explicitType) {
    fallback = true;
    confidence = 0.2;
    fallbackMessage = 'Classifier is unsure. Please pick the request type manually.';
  }

  const venue = extractVenueOrLocation(redaction.sanitizedText, details?.venue || details?.location);
  const capacity = extractCapacity(redaction.sanitizedText, details?.capacity);

  const extractedDetails = {
    ...(amount > 0 ? { amount } : {}),
    ...(venue ? { venue, ...(suggestedType === 'maintenance' ? { location: venue } : {}) } : {}),
    ...(capacity > 0 ? { capacity } : {}),
  };

  const mergedForMissing = { ...(details || {}), ...extractedDetails };
  const missingFields = computeMissingFields({
    type: suggestedType,
    details: mergedForMissing,
    amount,
  });

  return {
    suggestedType,
    confidence,
    risk: computeRisk({ type: suggestedType, amount, isSensitive: false, text: redaction.sanitizedText }),
    isSensitive: false,
    bypassedExternalAI: false,
    redactedText: redaction.sanitizedText,
    redactionCount: redaction.redactionCount + detailsRedaction.redactionCount,
    extractedDetails,
    missingFields,
    source: 'local_heuristic',
    fallback,
    fallbackMessage,
  };
};
