import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const incidentSchema = new mongoose.Schema(
  {
    incidentId: { type: String, required: true, unique: true },
    title: { type: String, trim: true },
    description: { type: String, trim: true },
    categoryId: { type: ObjectId, ref: 'Category' },
    departmentId: { type: ObjectId, ref: 'Department' },
    complaintIds: [{ type: ObjectId, ref: 'Complaint' }],
    location: { district: String, locality: String },
    totalComplaints: { type: Number, default: 0 },
    status: { type: String, enum: ['Open', 'Resolved'], default: 'Open' },
  },
  { timestamps: true }
);

incidentSchema.index({ complaintIds: 1 });
incidentSchema.index({ departmentId: 1, status: 1 });

export default mongoose.model('Incident', incidentSchema);
