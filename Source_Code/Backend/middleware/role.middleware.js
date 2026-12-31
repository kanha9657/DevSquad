// import ApiError from '../utils/ApiError.js';

// // export const authorize = (...roles) => (req, _res, next) => {
// //   if (!req.user) return next(new ApiError(401, 'Authentication required'));
// //   if (!roles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to perform this action'));
// //   next();
// // };
// export const authorize = (...roles) => (req, _res, next) => {
//   if (!req.user) return next(new ApiError(401, 'Authentication required'));
//   console.log('AUTH DEBUG -> user.role:', req.user.role, '| allowed:', roles);
//   if (!roles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to perform this action'));
//   next();
// };


import ApiError from '../utils/ApiError.js';

export const authorize = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new ApiError(401, 'Authentication required'));
  console.log('AUTH DEBUG ->', req.method, req.originalUrl, '| user.role:', JSON.stringify(req.user.role), '| allowed:', roles);
  if (!roles.includes(req.user.role)) return next(new ApiError(403, 'You do not have permission to perform this action'));
  next();
};