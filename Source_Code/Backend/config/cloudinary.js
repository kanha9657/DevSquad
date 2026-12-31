import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.js';
import ApiError from '../utils/ApiError.js';

const { cloudName, apiKey, apiSecret } = env.cloudinary;
if (cloudName && apiKey && apiSecret) {
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
}

const uploadBuffer = (buffer, folder) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder, resource_type: 'image' }, (err, result) =>
      err ? reject(err) : resolve(result)
    );
    stream.end(buffer);
  });

/** Uploads multer memory files, returns array of secure URLs. */
export const uploadImages = async (files, folder) => {
  if (!(cloudName && apiKey && apiSecret)) throw new ApiError(503, 'Image storage is not configured');
  return Promise.all(files.map((f) => uploadBuffer(f.buffer, folder).then((r) => r.secure_url)));
};
