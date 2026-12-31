import axios from 'axios';
import Complaint from '../models/complaint.model.js';
import { env } from '../config/env.js';
import logger from '../utils/logger.js';

const unavailable = {
  outcome: 'NEEDS_REVIEW', matched: [], suspicious: [], needs_evidence: [],
  uncertain: ['Automatic verification was unavailable. Compare the photos manually.'],
  change_summary: null,
};

const point = (lat, lng) =>
  Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;

/** Never throws: a failed check must not block the worker, only require a human. */
export const verifyRepair = async (complaint, file, body) => {
  try {
    const past = await Complaint.find({ _id: { $ne: complaint._id }, workImage: { $exists: true, $ne: null } })
      .select('ticketId workImage').sort('-completedAt').limit(40).lean();
    const pastImages = past.map((p) => ({ ticketId: p.ticketId, url: p.workImage }));
    // A photo rejected earlier for this same complaint must not be accepted again.
    if (complaint.workImage) pastImages.unshift({ ticketId: `${complaint.ticketId} (earlier attempt)`, url: complaint.workImage });

    const device = body.latitude && body.longitude ? point(Number(body.latitude), Number(body.longitude)) : null;
    const form = new FormData();
    form.append('after', new Blob([file.buffer], { type: file.mimetype }), 'after');
    form.append('context', JSON.stringify({
      description: complaint.description,
      beforeImages: complaint.images || [],
      pastImages,
      complaintLocation: point(complaint.location?.latitude, complaint.location?.longitude),
      deviceLocation: device,
      complaintCreatedAt: complaint.createdAt,
      sensitive: Boolean(complaint.aiAssessment?.isSensitive || complaint.aiAssessment?.identityHiding),
    }));
    const { data } = await axios.post(`${env.aiServiceUrl}/verify-repair`, form, {
      headers: { 'x-service-api-key': env.aiServiceApiKey },
      timeout: 60000,
    });
    if (!['NO_RED_FLAGS', 'MORE_EVIDENCE_NEEDED', 'NEEDS_REVIEW'].includes(data?.outcome)) {
      throw new Error('Unexpected verification response');
    }
    return { ...data, checkedAt: new Date() };
  } catch (error) {
    logger.warn(`Repair verification failed for ${complaint.ticketId}: ${error.message}`);
    return { ...unavailable, checkedAt: new Date() };
  }
};
