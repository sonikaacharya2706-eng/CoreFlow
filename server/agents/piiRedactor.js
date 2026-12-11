/**
 * PII Redaction Utility (Section 10 Privacy Rule)
 * Strips personal names, emails, phone numbers, and institutional/government IDs
 * before any text is sent to an external LLM.
 */

const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,6}\b/g;
const GOV_ID_REGEX = /\b(?:\d{4}[\s-]?\d{4}[\s-]?\d{4}|[A-Z]{5}\d{4}[A-Z]|\d{3}-\d{2}-\d{4})\b/gi;
const STUDENT_ROLL_REGEX = /\b\d[A-Z]{2}\d{2}[A-Z]{2,4}\d{2,3}\b/gi;
const CONTEXTUAL_NAME_REGEX =
  /\b(Prof\.|Dr\.|Mr\.|Mrs\.|Ms\.|Shri|Smt\.|against|complained\s+about|reported\s+by|harassed\s+by|student|faculty\s+member)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/g;

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SENSITIVE_OBJECT_KEYS = new Set([
  'name',
  'fullName',
  'requesterName',
  'email',
  'phone',
  'mobile',
  'contactNumber',
  'rollNumber',
  'usn',
  'studentId',
  'employeeId',
  'aadhaar',
  'pan',
  'address',
]);

/**
 * Redacts PII from free text without mutating inputs.
 * @param {string} text
 * @param {object} [options]
 * @param {string[]} [options.knownNames] - Explicit names (e.g. requester/coordinator names) to mask
 * @returns {{ sanitizedText: string, redactionCount: number, typesRedacted: string[] }}
 */
export const redactPII = (text = '', options = {}) => {
  if (!text || typeof text !== 'string') {
    return { sanitizedText: '', redactionCount: 0, typesRedacted: [] };
  }

  let sanitized = text;
  let redactionCount = 0;
  const typesSet = new Set();

  const replaceWith = (regex, token, label) => {
    sanitized = sanitized.replace(regex, (...args) => {
      redactionCount += 1;
      typesSet.add(label);
      return typeof token === 'function' ? token(...args) : token;
    });
  };

  // 1. Emails
  replaceWith(EMAIL_REGEX, '[REDACTED_EMAIL]', 'email');

  // 2. Explicit known names (requester, faculty coordinator, named individuals)
  const knownNames = Array.isArray(options.knownNames) ? options.knownNames : [];
  const nameTokens = new Set();
  for (const rawName of knownNames) {
    if (!rawName || typeof rawName !== 'string') continue;
    const trimmed = rawName.trim();
    if (trimmed.length >= 2) {
      nameTokens.add(trimmed);
    }
    for (const part of trimmed.split(/\s+/)) {
      if (part.length >= 3 && !/^(dr|mr|ms|mrs|prof)\.?$/i.test(part)) {
        nameTokens.add(part);
      }
    }
  }

  const sortedNameTokens = [...nameTokens].sort((a, b) => b.length - a.length);
  for (const token of sortedNameTokens) {
    const nameRegex = new RegExp(`\\b${escapeRegExp(token)}\\b`, 'gi');
    replaceWith(nameRegex, '[REDACTED_NAME]', 'name');
  }

  // 3. Contextual honorific / accusation names (e.g., "Dr. Ramesh Kumar", "against John Doe")
  replaceWith(
    CONTEXTUAL_NAME_REGEX,
    (_, prefix) => `${prefix} [REDACTED_NAME]`,
    'name'
  );

  // 4. Institutional / Government IDs (USN, Aadhaar, PAN, SSN)
  replaceWith(STUDENT_ROLL_REGEX, '[REDACTED_ID]', 'institutional_id');
  replaceWith(GOV_ID_REGEX, '[REDACTED_ID]', 'government_id');

  // 5. Phone numbers (only match >= 8 digits so small numbers like capacity "150" or year "2026" are preserved)
  sanitized = sanitized.replace(PHONE_REGEX, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) {
      redactionCount += 1;
      typesSet.add('phone');
      return '[REDACTED_PHONE]';
    }
    return match;
  });

  return {
    sanitizedText: sanitized,
    redactionCount,
    typesRedacted: [...typesSet],
  };
};

/**
 * Recursively redacts PII from structured request details before external AI processing.
 */
export const redactObjectPII = (input, options = {}) => {
  if (input === null || input === undefined) {
    return { sanitizedData: input, redactionCount: 0, typesRedacted: [] };
  }

  let totalCount = 0;
  const typesSet = new Set();

  const walk = (val) => {
    if (typeof val === 'string') {
      const res = redactPII(val, options);
      totalCount += res.redactionCount;
      res.typesRedacted.forEach((t) => typesSet.add(t));
      return res.sanitizedText;
    }
    if (Array.isArray(val)) {
      return val.map(walk);
    }
    if (val && typeof val === 'object' && !(val instanceof Date)) {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (SENSITIVE_OBJECT_KEYS.has(k)) {
          totalCount += 1;
          typesSet.add(k);
          out[k] = '[REDACTED]';
        } else {
          out[k] = walk(v);
        }
      }
      return out;
    }
    return val;
  };

  return {
    sanitizedData: walk(input),
    redactionCount: totalCount,
    typesRedacted: [...typesSet],
  };
};
