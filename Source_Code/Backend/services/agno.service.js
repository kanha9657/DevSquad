
import axios from 'axios';
import { env } from '../config/env.js';
import ApiError from '../utils/ApiError.js';

import crypto from 'node:crypto';
import logger from '../utils/logger.js';

const DEFAULT_TIMEOUTS = {
  '/preview': Number(process.env.AI_TIMEOUT_PREVIEW_MS) || 35000,
  '/format': Number(process.env.AI_TIMEOUT_FORMAT_MS) || 35000,
  '/translate': Number(process.env.AI_TIMEOUT_TRANSLATE_MS) || 25000,
  '/officer-report': Number(process.env.AI_TIMEOUT_REPORT_MS) || 45000,
  '/analyze': Number(process.env.AI_TIMEOUT_ANALYZE_MS) || 90000,
};

const client = axios.create({
  baseURL: env.aiServiceUrl,
  timeout: 45000,
  headers: {
    'x-service-api-key': env.aiServiceApiKey,
    'Content-Type': 'application/json',
  },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableError = (err) => {
  const status = err.response?.status;
  if (status && status >= 400 && status < 500) return false;
  return (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    err.code === 'ECONNRESET' ||
    err.code === 'ECONNREFUSED' ||
    err.code === 'ETIMEDOUT'
  );
};

// --------------------------------------------------
// AI SERVICE REQUEST (BOUNDED TIMEOUT + RETRIES + NO PII LOGS)
// --------------------------------------------------

const post = async (path, payload, options = {}) => {
  const timeout = options.timeout || DEFAULT_TIMEOUTS[path] || 45000;
  const maxRetries = options.maxRetries ?? (path === '/analyze' ? 1 : 1);
  const requestId = options.requestId || crypto.randomBytes(6).toString('hex');

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const start = Date.now();
    try {
      logger.info(
        `[AI_REQ] id=${requestId} endpoint=${path} attempt=${attempt + 1}/${maxRetries + 1} timeout_ms=${timeout}`
      );

      const { data } = await client.post(path, payload, {
        timeout,
        headers: { 'x-request-id': requestId },
      });

      logger.info(
        `[AI_OK] id=${requestId} endpoint=${path} elapsed_ms=${Date.now() - start}`
      );
      return data;
    } catch (err) {
      const elapsed = Date.now() - start;
      const status = err.response?.status;
      const retryable = attempt < maxRetries && isRetryableError(err);

      logger.warn(
        `[AI_ERR] id=${requestId} endpoint=${path} status=${status || err.code || 'ERR'} elapsed_ms=${elapsed} retry=${retryable}`
      );

      if (retryable) {
        await sleep(500 * Math.pow(2, attempt));
        continue;
      }

      throw new ApiError(
        502,
        `AI service error on ${path}: ${
          err.response?.data?.detail ||
          err.response?.data?.message ||
          err.message
        }`
      );
    }
  }
};

// --------------------------------------------------
// AI ENDPOINTS
// --------------------------------------------------

export const analyze = (payload) => post('/analyze', payload);
export const duplicateCheck = (payload) => post('/duplicate-check', payload);
export const predictSla = (payload) => post('/predict-sla', payload);
export const executeAction = (payload) => post('/execute-action', payload);
export const officerReport = (payload) => post('/officer-report', payload);

// --------------------------------------------------
// VALIDATION HELPERS
// --------------------------------------------------

const isStr = (value, max = 1000) =>
  typeof value === 'string' && value.length <= max;

const isBool = (value) =>
  typeof value === 'boolean';

const text = (value, max = 1000) =>
  typeof value === 'string' ? value.slice(0, max) : null;

const list = (value, max = 500) =>
  Array.isArray(value)
    ? value
        .filter((item) => typeof item === 'string')
        .slice(0, 10)
        .map((item) => item.slice(0, max))
    : [];

const num = (value, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max
    ? value
    : null;

const oneOf = (value, allowed) =>
  allowed.includes(value) ? value : null;

// --------------------------------------------------
// ASSESSMENT SANITIZATION
// --------------------------------------------------

const sanitizeAssessment = (assessment) => {
  if (
    !assessment ||
    typeof assessment !== 'object' ||
    Array.isArray(assessment)
  ) {
    return null;
  }

  const duplicate = assessment.duplicate ?? {};
  const sla = assessment.sla ?? {};
  const sop = assessment.sop ?? {};

  return {
    // Pipeline information
    pipelineStatus: oneOf(
      assessment.pipeline_status,
      ['complete', 'partial', 'failed']
    ),

    errors: list(assessment.errors, 500),

    // Human review information
    requiresHumanReview:
      assessment.requires_human_review === true,

    reviewReasons: list(
      assessment.human_review_reasons
    ),

    agentFlaggedSensitive:
      assessment.agent_flagged_sensitive === true,

    // Intake information
    summary: text(assessment.summary),

    missingInformation: list(
      assessment.missing_information
    ),

    // Triage information
    suggestedUrgency: oneOf(
      assessment.suggested_urgency,
      ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
    ),

    triageRationale: text(
      assessment.triage_rationale
    ),

    // Duplicate assessment
    duplicate: {
      status: text(duplicate.status, 50),

      similarity: num(
        duplicate.similarity,
        0,
        1
      ),

      possible:
        typeof duplicate.possible_duplicate === 'boolean'
          ? duplicate.possible_duplicate
          : null,

      rationale: text(duplicate.rationale),

      candidates: (
        Array.isArray(duplicate.candidates)
          ? duplicate.candidates
          : []
      )
        .filter(
          (candidate) =>
            /^[a-f0-9]{24}$/i.test(
              candidate?.complaintId ?? ''
            ) &&
            num(candidate.similarity, 0, 1) !== null
        )
        .slice(0, 5)
        .map((candidate) => ({
          complaintId: candidate.complaintId,
          similarity: candidate.similarity,
          flagged: candidate.flagged === true,
        })),
    },

    // SLA assessment
    slaEstimate: {
      configuredSlaDays: num(
        sla.configured_sla_days,
        0,
        365
      ),

      estimatedHours: num(
        sla.estimated_resolution_hours
      ),

      risk: oneOf(
        sla.risk_level,
        ['Low', 'Medium', 'High']
      ),

      basis: text(
        sla.estimate_basis,
        300
      ),

      riskBasis: text(
        sla.risk_basis,
        300
      ),

      resolvedSamples: num(
        sla.resolved_samples
      ),

      openWorkload: num(
        sla.open_workload
      ),

      deadlineStatus: oneOf(
        sla.deadline_status,
        ['UNKNOWN', 'ON_TRACK', 'AT_RISK', 'OVERDUE']
      ),

      rationale: text(sla.rationale),

      recommendedEscalation: text(
        sla.recommended_escalation,
        500
      ),
    },

    // Similar past cases (supporting evidence only)
    historyStatus: oneOf(
      assessment.history?.status,
      ['found', 'no_match', 'not_loaded', 'unavailable']
    ),

    similarCases: (
      Array.isArray(assessment.history?.cases)
        ? assessment.history.cases
        : []
    )
      .slice(0, 5)
      .map((c) => ({
        caseId: text(c?.case_id, 100),
        similarity: num(c?.similarity, 0, 1),
        complaint: text(c?.text, 500),
        category: text(c?.category, 200),
        subcategory: text(c?.subcategory, 200),
        locality: text(c?.locality, 200),
        status: text(c?.status, 50),
        resolution: text(c?.resolution, 1000),
        resolvedBy: text(c?.resolved_by, 100),
        feedback: text(c?.feedback, 500),
        submittedOn: text(c?.submitted, 40),
        resolvedOn: text(c?.resolved, 40),
      })),

    // SOP assessment
    sop: {
      status: text(sop.status, 50),

      policyIds: list(
        sop.policy_ids,
        100
      ),

      evidenceSummary: text(
        sop.evidence_summary
      ),

      suggestedNextSteps: list(
        sop.suggested_next_steps
      ),

      gaps: list(sop.gaps),
    },
  };
};

// --------------------------------------------------
// COMPLETE AI RESPONSE VALIDATION
// --------------------------------------------------


export const validateAnalysisResponse = (body) => {
  const fail = (message) => {
    throw new ApiError(
      422,
      `Invalid AI response: ${message}`
    );
  };

  // 1. Validate response object
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    fail('Invalid response object');
  }

  // 2. Detect explicit RAG no-match response
  const isNoMatch =
    body.status === 'no_match' ||
    body.classification_status === 'no_match';

  // 3. Handle RAG no-match safely
  if (isNoMatch) {
    console.warn(
      '[AI CLASSIFICATION] No category match. Manual review required.'
    );

    const assessment = sanitizeAssessment(
      body.assessment
    );

    return {
      status: 'no_match',
      classification_status: 'no_match',

      complaint: isStr(body.complaint, 5000)
        ? body.complaint
        : '',

      category_id: null,
      category: null,
      subcategory: null,

      responsible_department_id: null,
      responsible_department: null,

      default_assignee: null,
      sla_days: null,

      sensitive: body.sensitive === true,
      identity_hiding: body.identity_hiding === true,

      default_priority: null,
      auto_resolution_allowed: false,

      confidence: null,

      policy_note: '',
      reason:
        text(body.reason, 1000) ||
        'No matching category found. Officer review required.',

      assessment: {
        ...(assessment || {}),

        pipelineStatus: 'partial',

        requiresHumanReview: true,

        recommendation: 'REVIEW',

        recommendationReason:
          'No reliable category match was found. Manual officer review is required.',

        reviewReasons: [
          ...(assessment?.reviewReasons || []),
          'CATEGORY_NO_MATCH',
        ],

        autoApproval: {
          eligible: false,
          reasons: ['CATEGORY_NO_MATCH'],
          executed: false,
        },
      },
    };
  }

  // 4. Validate normal classification status
  if (body.status !== 'success') {
    fail(
      body.message ||
      'Category classification failed'
    );
  }

  // 5. Validate category fields
  if (!isStr(body.category_id, 100)) {
    fail('category_id');
  }

  if (!isStr(body.category, 200)) {
    fail('category');
  }

  if (!isStr(body.subcategory, 200)) {
    fail('subcategory');
  }

  if (!isStr(body.responsible_department_id, 100)) {
    fail('responsible_department_id');
  }

  if (!isStr(body.responsible_department, 200)) {
    fail('responsible_department');
  }

  if (!isStr(body.default_priority, 50)) {
    fail('default_priority');
  }

  // 6. Validate SLA
  if (
    typeof body.sla_days !== 'number' ||
    !Number.isFinite(body.sla_days) ||
    body.sla_days <= 0 ||
    body.sla_days > 365
  ) {
    fail('sla_days');
  }

  // 7. Validate policy flags
  if (
    !isBool(body.sensitive) ||
    !isBool(body.identity_hiding) ||
    !isBool(body.auto_resolution_allowed)
  ) {
    fail('boolean policy flags');
  }

  // 8. Validate confidence
  if (
    body.confidence !== undefined &&
    body.confidence !== null &&
    (
      typeof body.confidence !== 'number' ||
      !Number.isFinite(body.confidence) ||
      body.confidence < 0 ||
      body.confidence > 1
    )
  ) {
    fail('confidence must be between 0 and 1');
  }

  // 9. Validate optional text fields
  if (
    body.complaint !== undefined &&
    !isStr(body.complaint, 5000)
  ) {
    fail('complaint');
  }

  if (
    body.default_assignee !== undefined &&
    body.default_assignee !== null &&
    !isStr(body.default_assignee, 200)
  ) {
    fail('default_assignee');
  }

  if (
    body.policy_note !== undefined &&
    body.policy_note !== null &&
    !isStr(body.policy_note, 1000)
  ) {
    fail('policy_note');
  }

  if (
    body.reason !== undefined &&
    !isStr(body.reason, 1000)
  ) {
    fail('reason');
  }

  // 10. Sanitize complete assessment
  const assessment = sanitizeAssessment(
    body.assessment
  );

  if (
    body.assessment &&
    !assessment
  ) {
    fail('assessment');
  }

  // 11. Return sanitized successful response
  const sanitizedResponse = {
    status: body.status,

    complaint: body.complaint ?? '',

    category_id: body.category_id,
    category: body.category,
    subcategory: body.subcategory,

    responsible_department_id:
      body.responsible_department_id,

    responsible_department:
      body.responsible_department,

    default_assignee:
      body.default_assignee ?? null,

    sla_days: body.sla_days,

    sensitive: body.sensitive,
    identity_hiding: body.identity_hiding,

    default_priority: body.default_priority,

    auto_resolution_allowed:
      body.auto_resolution_allowed,

    confidence: body.confidence ?? null,

    policy_note: body.policy_note ?? '',
    reason: body.reason ?? '',

    assessment,
  };

  console.log(
    '[SANITIZED AI ASSESSMENT]',
    JSON.stringify(
      sanitizedResponse.assessment,
      null,
      2
    )
  );

  return sanitizedResponse;
};
 

// Citizen pre-submission category classification
export const previewComplaint = (description) =>
  post('/preview', { description });

export const translate = (payload) => post('/translate', payload);

