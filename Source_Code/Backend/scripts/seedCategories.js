import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import Department from '../models/department.model.js';
import Category from '../models/category.model.js';
import { PRIORITIES } from '../config/constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const seedPath = path.resolve(__dirname, '../categories_seed.json');
const records = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));

const toBool = (v) => {
  if (typeof v === 'boolean') return v;
  return ['true', '1', 'yes'].includes(String(v).trim().toLowerCase());
};

const normalizePriority = (raw) => {
  if (!raw) return 'Medium';
  const match = PRIORITIES.find(
    (p) => p.toLowerCase() === String(raw).trim().toLowerCase()
  );
  return match || 'Medium';
};

async function run() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGO_URI / MONGODB_URI not found in .env');
  }

  await mongoose.connect(uri, { family: 4 });
  console.log('Connected to MongoDB');

  // 1. Upsert unique departments first
  const departmentMap = new Map();
  for (const r of records) {
    const m = r.metadata || {};
    const deptName = (m.responsible_department || '').trim();
    if (!deptName || departmentMap.has(deptName)) continue;

    const deptDoc = await Department.findOneAndUpdate(
      { name: deptName },
      {
        $setOnInsert: {
          name: deptName,
          description: `Handles ${deptName} grievances`,
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );
    departmentMap.set(deptName, deptDoc._id);
  }
  console.log(`Synced ${departmentMap.size} departments.`);

  // 2. Upsert unique categories (keyed by unique `name`)
  const seenCategories = new Set();
  let categoryCount = 0;

  for (const r of records) {
    const m = r.metadata || {};
    const catName = (m.category || '').trim();
    const deptName = (m.responsible_department || '').trim();
    if (!catName || !deptName || seenCategories.has(catName)) continue;
    seenCategories.add(catName);

    const departmentId = departmentMap.get(deptName);
    const slaDays = Number(m.sla_days);
    const slaHours = Number.isFinite(slaDays) && slaDays > 0 ? Math.round(slaDays * 24) : 72;
    const isSensitive = toBool(m.sensitive);

    await Category.findOneAndUpdate(
      { name: catName },
      {
        $set: {
          name: catName,
          description: (m.policy_note || `Grievances related to ${catName}`).trim(),
          departmentId,
          defaultPriority: normalizePriority(m.default_priority),
          slaHours,
          isSensitive,
          identityHiding: toBool(m.identity_hiding),
          autoResolveAllowed: toBool(m.auto_resolution_allowed),
          requiresHumanReview: isSensitive,
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );
    categoryCount++;
  }

  console.log(`Synced ${categoryCount} categories into MongoDB.`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
