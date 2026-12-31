import User from '../models/user.model.js';
import Complaint from '../models/complaint.model.js';
import Category from '../models/category.model.js';
import Department from '../models/department.model.js';
import AuditLog from '../models/auditLog.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess, getPagination, paginationMeta, pick } from '../utils/apiResponse.js';
import { redactForStaff } from '../services/complaint.service.js';
import { logAudit } from '../services/audit.service.js';

const CATEGORY_FIELDS = ['name', 'description', 'departmentId', 'defaultPriority', 'slaHours', 'isSensitive', 'identityHiding', 'autoResolveAllowed', 'requiresHumanReview', 'isActive'];
const DEPARTMENT_FIELDS = ['name', 'description', 'district', 'officeAddress', 'contactEmail', 'contactNumber', 'isActive'];

// ---------- users ----------
const syncMembership = async (user, oldDept, oldRole) => {
  const field = (r) => (r === 'officer' ? 'officers' : r === 'worker' ? 'workers' : null);
  if (oldDept && field(oldRole)) await Department.updateOne({ _id: oldDept }, { $pull: { [field(oldRole)]: user._id } });
  if (user.departmentId && field(user.role)) await Department.updateOne({ _id: user.departmentId }, { $addToSet: { [field(user.role)]: user._id } });
};

export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.query.role) filter.role = req.query.role;
  if (req.query.departmentId) filter.departmentId = req.query.departmentId;
  const [users, total] = await Promise.all([
    User.find(filter).sort('-createdAt').skip(skip).limit(limit), User.countDocuments(filter),
  ]);
  sendSuccess(res, 200, 'Users fetched', { users, pagination: paginationMeta(page, limit, total) });
});

export const createUser = asyncHandler(async (req, res) => {
  const { username, email, password, role, departmentId, mobileNumber } = req.body;
  if (['officer', 'worker'].includes(role)) {
    if (!departmentId || !(await Department.exists({ _id: departmentId }))) throw new ApiError(422, 'A valid departmentId is required for officers and workers');
  }
  if (await User.exists({ email: email.toLowerCase() })) throw new ApiError(409, 'Email already registered');
  const user = await User.create({
    username, email, password, role, mobileNumber, isVerified: true,
    departmentId: ['officer', 'worker'].includes(role) ? departmentId : undefined,
    workerStatus: role === 'worker' ? 'available' : undefined,
  });
  await syncMembership(user, null, null);
  await logAudit({ actorId: req.user._id, actorType: 'admin', entityType: 'User', entityId: user._id, action: 'USER_CREATED', description: `Created ${role} ${email}` });
  sendSuccess(res, 201, 'User created', { user });
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  if (String(user._id) === String(req.user._id) && (req.body.role || req.body.isBlocked)) throw new ApiError(409, 'You cannot change your own role or block status');
  const oldDept = user.departmentId; const oldRole = user.role;
  const { role, departmentId, isBlocked } = req.body;
  if (departmentId !== undefined) {
    if (departmentId && !(await Department.exists({ _id: departmentId }))) throw new ApiError(422, 'Department not found');
    user.departmentId = departmentId || undefined;
  }
  if (role !== undefined) { user.role = role; if (role === 'worker' && !user.workerStatus) user.workerStatus = 'available'; }
  if (isBlocked !== undefined) user.isBlocked = isBlocked;
  await user.save();
  await syncMembership(user, oldDept, oldRole);
  await logAudit({ actorId: req.user._id, actorType: 'admin', entityType: 'User', entityId: user._id, action: 'USER_UPDATED', description: JSON.stringify(pick(req.body, ['role', 'departmentId', 'isBlocked'])) });
  sendSuccess(res, 200, 'User updated', { user });
});

// ---------- complaints ----------
export const listComplaints = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  ['status', 'priority', 'departmentId', 'categoryId'].forEach((k) => { if (req.query[k]) filter[k] = req.query[k]; });
  const [items, total] = await Promise.all([
    Complaint.find(filter).populate('citizenId', 'username').populate('categoryId', 'name').populate('departmentId', 'name').sort('-createdAt').skip(skip).limit(limit),
    Complaint.countDocuments(filter),
  ]);
  sendSuccess(res, 200, 'Complaints fetched', { complaints: items.map(redactForStaff), pagination: paginationMeta(page, limit, total) });
});

// ---------- categories ----------
export const createCategory = asyncHandler(async (req, res) => {
  if (!(await Department.exists({ _id: req.body.departmentId }))) throw new ApiError(422, 'Department not found');
  const category = await Category.create(pick(req.body, CATEGORY_FIELDS));
  sendSuccess(res, 201, 'Category created', { category });
});
export const listCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isActive: true })
    .select(
      'name description departmentId defaultPriority slaHours isSensitive identityHiding autoResolveAllowed requiresHumanReview isActive'
    )
    .populate('departmentId', 'name')
    .sort('name')
    .lean();

  sendSuccess(res, 200, 'Categories fetched', { categories });
});
export const updateCategory = asyncHandler(async (req, res) => {
  if (req.body.departmentId && !(await Department.exists({ _id: req.body.departmentId }))) throw new ApiError(422, 'Department not found');
  const category = await Category.findByIdAndUpdate(req.params.id, { $set: pick(req.body, CATEGORY_FIELDS) }, { new: true, runValidators: true });
  if (!category) throw new ApiError(404, 'Category not found');
  sendSuccess(res, 200, 'Category updated', { category });
});

// ---------- departments ----------
export const createDepartment = asyncHandler(async (req, res) => {
  sendSuccess(res, 201, 'Department created', { department: await Department.create(pick(req.body, DEPARTMENT_FIELDS)) });
});
export const listDepartments = asyncHandler(async (_req, res) => {
  sendSuccess(res, 200, 'Departments fetched', { departments: await Department.find().select('-officers -workers').sort('name').lean() });
});
export const updateDepartment = asyncHandler(async (req, res) => {
  const department = await Department.findByIdAndUpdate(req.params.id, { $set: pick(req.body, DEPARTMENT_FIELDS) }, { new: true, runValidators: true });
  if (!department) throw new ApiError(404, 'Department not found');
  sendSuccess(res, 200, 'Department updated', { department });
});

// ---------- audit logs (read-only) ----------
export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 50, 100);
  const filter = {};
  if (req.query.complaintId) filter.complaintId = req.query.complaintId;
  if (req.query.actorId) filter.actorId = req.query.actorId;
  if (req.query.action) filter.action = String(req.query.action);
  const [logs, total] = await Promise.all([
    AuditLog.find(filter).sort('-createdAt').skip(skip).limit(limit).lean(), AuditLog.countDocuments(filter),
  ]);
  sendSuccess(res, 200, 'Audit logs fetched', { logs, pagination: paginationMeta(page, limit, total) });
});
