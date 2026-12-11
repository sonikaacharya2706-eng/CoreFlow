import Policy from '../models/Policy.js';
import { DEFAULT_POLICIES } from '../workflows/defaultPolicies.js';
import {
  DEFAULT_DEPARTMENT_PURCHASE_LIMIT,
  DEFAULT_HIGH_VALUE_PURCHASE_LIMIT,
} from '../workflows/defaultRules.js';

const tokenize = (text = '') =>
  String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

const scoreClause = (clause, { effectiveType, amount, tokens }) => {
  let score = 0;

  if (Array.isArray(clause.requestTypes) && clause.requestTypes.includes(effectiveType)) {
    score += 10;
  }

  // Purchase tier clause disambiguation
  if (effectiveType === 'purchase') {
    if (amount > DEFAULT_HIGH_VALUE_PURCHASE_LIMIT && clause.clauseId === 'POL-PUR-03') score += 8;
    else if (
      amount > DEFAULT_DEPARTMENT_PURCHASE_LIMIT &&
      amount <= DEFAULT_HIGH_VALUE_PURCHASE_LIMIT &&
      clause.clauseId === 'POL-PUR-02'
    ) {
      score += 8;
    } else if (amount <= DEFAULT_DEPARTMENT_PURCHASE_LIMIT && clause.clauseId === 'POL-PUR-01') {
      score += 8;
    }
  }

  const tagSet = new Set((clause.tags || []).map((t) => t.toLowerCase()));
  const clauseTextLower = `${clause.title || ''} ${clause.text || ''}`.toLowerCase();

  for (const token of tokens) {
    if (tagSet.has(token)) score += 3;
    else if (clauseTextLower.includes(token)) score += 1;
  }

  return score;
};

/**
 * Policy Agent (Section 10)
 * Job: Finds and quotes the matching institutional policy clause.
 * If it fails: Says no policy was found.
 */
export const retrieveMatchingPolicyClause = async (input = {}, options = {}) => {
  try {
    if (options.forceError) {
      throw new Error('Policy retrieval service unavailable');
    }

    const {
      type = 'general',
      title = '',
      rawText = '',
      details = {},
      amount = 0,
      isSensitive = false,
    } = input;

    const effectiveType = isSensitive ? 'sensitive_grievance' : type;

    let policies = options.policiesOverride;
    if (!policies) {
      const dbPolicies = await Policy.find({ isActive: true }).lean();
      policies = dbPolicies && dbPolicies.length > 0 ? dbPolicies : DEFAULT_POLICIES;
    }

    const searchText = [title, rawText, details?.description, details?.venue, details?.location]
      .filter(Boolean)
      .join(' ');
    const tokens = tokenize(searchText);
    const numericAmount = Number(amount || details?.amount || 0);

    let bestMatch = null;
    let bestScore = 0;

    for (const pol of policies) {
      if (pol.isActive === false) continue;
      for (const clause of pol.clauses || []) {
        const s = scoreClause(clause, {
          effectiveType,
          amount: numericAmount,
          tokens,
        });
        if (s > bestScore) {
          bestScore = s;
          bestMatch = { policy: pol, clause };
        }
      }
    }

    if (!bestMatch || bestScore <= 0) {
      return {
        found: false,
        clauseId: '',
        policyTitle: '',
        clauseTitle: '',
        citedClause: 'No matching policy clause was found.',
        excerpt: '',
        fallback: true,
        fallbackMessage: 'No policy was found',
      };
    }

    const { policy, clause } = bestMatch;
    const citedClause = `${clause.clauseId} (${policy.title} v${policy.version || '1.0'}): "${clause.text}"`;

    return {
      found: true,
      clauseId: clause.clauseId,
      policyTitle: policy.title,
      policyVersion: policy.version || '1.0',
      clauseTitle: clause.title,
      citedClause,
      excerpt: clause.text,
      score: bestScore,
      fallback: false,
      fallbackMessage: '',
    };
  } catch (error) {
    return {
      found: false,
      clauseId: '',
      policyTitle: '',
      clauseTitle: '',
      citedClause: 'No matching policy clause was found.',
      excerpt: '',
      fallback: true,
      fallbackMessage: `No policy was found (${error.message})`,
    };
  }
};
