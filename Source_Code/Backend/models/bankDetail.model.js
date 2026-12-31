import mongoose from 'mongoose';

const bankDetailSchema = new mongoose.Schema(
  {
    workerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    bankName: { type: String, required: true, trim: true },
    accountNumberEncrypted: { type: String, required: true, select: false }, // AES-256-GCM
    accountLast4: { type: String, required: true },
    ifscCode: { type: String, required: true, uppercase: true, trim: true },
  },
  { timestamps: true }
);

// Never expose the full account number.
bankDetailSchema.set('toJSON', {
  transform: (_d, ret) => {
    delete ret.accountNumberEncrypted;
    delete ret.__v;
    ret.accountNumberMasked = `XXXXXX${ret.accountLast4}`;
    return ret;
  },
});

export default mongoose.model('BankDetail', bankDetailSchema);
