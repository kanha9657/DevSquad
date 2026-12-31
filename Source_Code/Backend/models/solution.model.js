import mongoose from 'mongoose';

const solutionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    category: { type: String, required: true, trim: true },
    solution: { type: String, required: true, trim: true, maxlength: 5000 },
    likes: { type: Number, default: 0, min: 0 },
    dislikes: { type: Number, default: 0, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

solutionSchema.index({ createdAt: -1 });

export default mongoose.model('Solution', solutionSchema);
