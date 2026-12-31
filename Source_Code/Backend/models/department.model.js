import mongoose from 'mongoose';

const departmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: { type: String, trim: true },
    district: { type: String, trim: true },
    officeAddress: { type: String, trim: true },
    // Convenience mirrors; User.departmentId is the source of truth.
    officers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    workers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    contactEmail: { type: String, trim: true, lowercase: true },
    contactNumber: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

departmentSchema.index({ district: 1 });

export default mongoose.model('Department', departmentSchema);
