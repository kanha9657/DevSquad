import mongoose from 'mongoose';

const reactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    solutionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Solution', required: true },
    reaction: { type: String, enum: ['like', 'dislike'], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

reactionSchema.index({ userId: 1, solutionId: 1 }, { unique: true });

export default mongoose.model('SolutionReaction', reactionSchema);
