import multer from 'multer';
import ApiError from '../utils/ApiError.js';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024;

const base = (maxFiles) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_SIZE, files: maxFiles },
    fileFilter: (_req, file, cb) =>
      ALLOWED.includes(file.mimetype) ? cb(null, true) : cb(new ApiError(400, 'Only JPEG, PNG or WebP images are allowed')),
  });

const hasValidSignature = (buf) => {
  if (!buf || buf.length < 12) return false;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const webp = buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  return jpeg || png || webp;
};

// Mimetype is client-supplied, so also verify the real file signature.
const verifySignatures = (req, _res, next) => {
  const files = req.files || (req.file ? [req.file] : []);
  if (files.some((f) => !hasValidSignature(f.buffer))) return next(new ApiError(400, 'Uploaded file is not a valid image'));
  next();
};

const AUDIO_ALLOWED = [
  'audio/webm', 'video/webm', 'audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp3',
  'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/ogg', 'audio/flac', 'audio/aac',
];

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').split(';')[0].trim().toLowerCase();
    return AUDIO_ALLOWED.includes(mime) || mime.startsWith('audio/')
      ? cb(null, true)
      : cb(new ApiError(400, 'Only audio files (webm, wav, mp3, m4a, ogg, flac) are allowed'));
  },
});

export const uploadSingle = (field) => [base(1).single(field), verifySignatures];
export const uploadMultiple = (field, max = 3) => [base(max).array(field, max), verifySignatures];
export const uploadAudio = (field = 'file') => [audioUpload.single(field)];
