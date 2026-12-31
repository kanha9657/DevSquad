import mongoose from 'mongoose';
const { ObjectId } = mongoose.Schema.Types;
const dept = { type: ObjectId, ref: 'Department' };
const user = { type: ObjectId, ref: 'User' };
const schema = new mongoose.Schema({
  complaintId: { type: ObjectId, ref: 'Complaint', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  departmentId: { ...dept, required: true },
  owner: user,
  deadline: { type: Date, required: true },
  status: { type: String, enum: ['Open', 'In_Progress', 'Completed', 'Escalated'], default: 'Open' },
  dependsOn: [{ type: ObjectId, ref: 'GrievanceTask' }],
  progress: [{ note: String, by: user, at: { type: Date, default: Date.now } }],
  transfers: [{ from: dept, to: dept, by: user, reason: String, progressCount: Number, blocked: Boolean, at: { type: Date, default: Date.now } }],
  escalatedTo: user,
}, { timestamps: true, optimisticConcurrency: true });
export default mongoose.model('GrievanceTask', schema);
