import dayjs from 'dayjs';
import Counter from '../models/counter.model.js';

const nextSeq = async (key) => {
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return c.seq;
};

/** e.g. SGS-2026-0001 (atomic, collision-free) */
const generateTicketId = async () => {
  const year = dayjs().year();
  const seq = await nextSeq(`ticket-${year}`);
  return `SGS-${year}-${String(seq).padStart(4, '0')}`;
};

export const generateIncidentId = async () => {
  const year = dayjs().year();
  const seq = await nextSeq(`incident-${year}`);
  return `INC-${year}-${String(seq).padStart(4, '0')}`;
};

export default generateTicketId;
