// Creates an admin and starter departments/categories. Safe to run again.
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import User from '../models/user.model.js';
import Department from '../models/department.model.js';
import Category from '../models/category.model.js';

const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (!email || !password || password.length < 8) { console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) in .env'); process.exit(1); }
await mongoose.connect(env.mongoUri);
if (!(await User.exists({ email: email.toLowerCase() }))) await User.create({ username: 'Administrator', email, password, role: 'admin', isVerified: true });
for (const [dept, cat] of [['Water Department', 'Water Supply'], ['Electricity Department', 'Electricity'], ['Public Works', 'Roads'], ['Sanitation Department', 'Sanitation']]) {
  const d = await Department.findOneAndUpdate({ name: dept }, { $setOnInsert: { name: dept } }, { upsert: true, new: true });
  await Category.updateOne({ name: cat }, { $setOnInsert: { name: cat, departmentId: d._id } }, { upsert: true });
}
console.log('Seed done');
await mongoose.disconnect();
