// Usage: ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='Strong#Pass1' npm run seed:admin
import mongoose from 'mongoose';
import '../config/env.js';
import { env } from '../config/env.js';
import User from '../models/user.model.js';

const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password || password.length < 8) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) environment variables.');
  process.exit(1);
}
await mongoose.connect(env.mongoUri);
if (await User.exists({ email: email.toLowerCase() })) {
  console.log('A user with this email already exists. Nothing changed.');
} else {
  await User.create({ username: process.env.ADMIN_NAME || 'Administrator', email, password, role: 'admin', isVerified: true });
  console.log(`Admin created: ${email}`);
}
await mongoose.disconnect();
