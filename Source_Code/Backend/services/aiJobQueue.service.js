import AiJob from '../models/aiJob.model.js';
import logger from '../utils/logger.js';
import { processComplaintAI } from './complaint.service.js';

const POLL_INTERVAL_MS = Number(process.env.AI_JOB_POLL_MS) || 5000;
const STALE_LOCK_MS = Number(process.env.AI_JOB_STALE_LOCK_MS) || 3 * 60 * 1000;
const BASE_BACKOFF_MS = 10000;
const MAX_BACKOFF_MS = 5 * 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = Number(process.env.AI_JOB_MAX_ATTEMPTS) || 3;

let running = false;
let timer = null;

/**
 * Idempotently enqueue a background AI assessment job for a complaint.
 * Duplicate calls for the same complaintId return the existing job.
 */
export async function enqueueAiJob(complaintId, ticketId) {
  try {
    const job = await AiJob.findOneAndUpdate(
      { complaintId },
      {
        $setOnInsert: {
          complaintId,
          ticketId,
          status: 'pending',
          attempts: 0,
          maxAttempts: DEFAULT_MAX_ATTEMPTS,
          nextRunAt: new Date(),
          lockedAt: null,
        },
      },
      { upsert: true, new: true }
    );

    logger.info(`[AI_JOB] Enqueued ticket=${ticketId} status=${job.status}`);
    // Trigger an immediate non-blocking worker tick for low latency.
    setImmediate(() => {
      processNextAiJob().catch((err) =>
        logger.error(`[AI_JOB] Immediate tick failed: ${err.message}`)
      );
    });
    return job;
  } catch (err) {
    if (err?.code === 11000) {
      return AiJob.findOne({ complaintId });
    }
    logger.error(`[AI_JOB] Failed to enqueue ticket=${ticketId}: ${err.message}`);
    throw err;
  }
}

async function claimNextJob() {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - STALE_LOCK_MS);

  return AiJob.findOneAndUpdate(
    {
      $or: [
        { status: 'pending', nextRunAt: { $lte: now } },
        { status: 'processing', lockedAt: { $lte: staleBefore } },
      ],
    },
    {
      $set: { status: 'processing', lockedAt: now },
      $inc: { attempts: 1 },
    },
    { sort: { nextRunAt: 1 }, new: true }
  );
}

/**
 * Claim and execute one pending/stale AI job.
 */
export async function processNextAiJob() {
  if (running) return false;
  running = true;

  try {
    const job = await claimNextJob();
    if (!job) return false;

    const start = Date.now();
    logger.info(
      `[AI_JOB START] ticket=${job.ticketId} attempt=${job.attempts}/${job.maxAttempts}`
    );

    try {
      await processComplaintAI(job.complaintId);
      await AiJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'completed',
            completedAt: new Date(),
            lockedAt: null,
            lastError: null,
          },
        }
      );
      logger.info(
        `[AI_JOB COMPLETE] ticket=${job.ticketId} elapsed_ms=${Date.now() - start}`
      );
    } catch (err) {
      const errorMsg = String(err?.message || err).slice(0, 1000);
      const exhausted = job.attempts >= job.maxAttempts;
      const backoffMs = Math.min(
        MAX_BACKOFF_MS,
        BASE_BACKOFF_MS * Math.pow(2, Math.max(0, job.attempts - 1))
      );

      await AiJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: exhausted ? 'failed' : 'pending',
            lockedAt: null,
            lastError: errorMsg,
            nextRunAt: exhausted ? null : new Date(Date.now() + backoffMs),
          },
        }
      );

      logger.error(
        `[AI_JOB ${exhausted ? 'FAILED' : 'RETRY'}] ticket=${job.ticketId} attempt=${job.attempts}/${job.maxAttempts} elapsed_ms=${Date.now() - start} error=${errorMsg}`
      );
    }

    return true;
  } finally {
    running = false;
  }
}

export function startAiJobWorker() {
  if (timer) return;
  logger.info(`[AI_JOB] Worker started (poll=${POLL_INTERVAL_MS}ms, staleLock=${STALE_LOCK_MS}ms)`);
  timer = setInterval(() => {
    processNextAiJob().catch((err) =>
      logger.error(`[AI_JOB] Worker loop error: ${err.message}`)
    );
  }, POLL_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
}

export function stopAiJobWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
