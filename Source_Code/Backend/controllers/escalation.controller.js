import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  getNow,
  isSimulated,
  setSimulatedTime,
  advanceSimulatedTime,
  resetSimulatedTime,
} from '../utils/simClock.js';
import {
  runSlaDeadlineEscalation,
  getComplaintTimeline,
} from '../services/escalation.service.js';

export const getClockStatus = asyncHandler(async (_req, res) => {
  sendSuccess(res, 200, 'Clock status fetched', {
    now: getNow().toISOString(),
    simulated: isSimulated(),
  });
});

export const advanceClock = asyncHandler(async (req, res) => {
  const { days = 0, hours = 0, minutes = 0 } = req.body || {};
  const now = advanceSimulatedTime({
    days: Number(days) || 0,
    hours: Number(hours) || 0,
    minutes: Number(minutes) || 0,
  });
  sendSuccess(res, 200, 'Simulated clock advanced', {
    now: now.toISOString(),
    simulated: isSimulated(),
  });
});

export const setClock = asyncHandler(async (req, res) => {
  const { timestamp } = req.body || {};
  if (!timestamp) throw new ApiError(400, 'timestamp (ISO string) is required');
  let now;
  try {
    now = setSimulatedTime(timestamp);
  } catch (err) {
    throw new ApiError(400, err.message);
  }
  sendSuccess(res, 200, 'Simulated clock updated', {
    now: now.toISOString(),
    simulated: isSimulated(),
  });
});

export const resetClock = asyncHandler(async (_req, res) => {
  const now = resetSimulatedTime();
  sendSuccess(res, 200, 'Simulated clock reset to real time', {
    now: now.toISOString(),
    simulated: isSimulated(),
  });
});

export const triggerSlaEscalationCheck = asyncHandler(async (_req, res) => {
  const result = await runSlaDeadlineEscalation({ now: getNow() });
  sendSuccess(res, 200, 'SLA deadline escalation check completed', result);
});

export const getAdminComplaintTimeline = asyncHandler(async (req, res) => {
  const timeline = await getComplaintTimeline(req.params.id);
  if (!timeline) throw new ApiError(404, 'Complaint not found');
  sendSuccess(res, 200, 'Escalation timeline fetched', { timeline });
});
