
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import User from '../models/user.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { env } from '../config/env.js';

// Protect routes using JWT authentication
export const protect = asyncHandler(async (req, _res, next) => {
    let token = req.cookies?.token;

    // Support Bearer token
    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
        token = req.headers.authorization.slice(7);
    }

    if (!token) {
        throw new ApiError(401, 'Authentication required');
    }

    let decoded;

    try {
        decoded = jwt.verify(token, env.jwtSecret, {
            algorithms: ['HS256']
        });
    } catch {
        throw new ApiError(401, 'Invalid or expired token');
    }

    // Reject tokens issued for other purposes
    if (decoded.purpose) {
        throw new ApiError(401, 'Invalid token');
    }

    const user = await User.findById(decoded.id);

    if (!user) {
        throw new ApiError(401, 'User no longer exists');
    }

    if (user.isBlocked) {
        throw new ApiError(
            403,
            'Your account has been blocked. Please contact support.'
        );
    }

    // Invalidate old tokens after password change
    if (
        user.passwordChangedAt &&
        decoded.iat &&
        Math.floor(user.passwordChangedAt.getTime() / 1000) > decoded.iat
    ) {
        throw new ApiError(
            401,
            'Password was changed. Please log in again.'
        );
    }

    req.user = user;

    next();
});

// Hash API keys before comparing them
const sha = (value) =>
    crypto.createHash('sha256').update(String(value)).digest();

// Protect internal communication with Python/Agno service
export const serviceAuth = (req, _res, next) => {
    const provided = req.headers['x-service-api-key'];
    const expected = env.aiServiceApiKey;

    if (!provided || !expected) {
        return next(
            new ApiError(401, 'Invalid service credentials')
        );
    }

    const providedHash = sha(provided);
    const expectedHash = sha(expected);

    if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
        return next(
            new ApiError(401, 'Invalid service credentials')
        );
    }

    next();
};
// Restrict routes based on user roles
export const authorize = (...allowedRoles) => {
    return (req, _res, next) => {
        if (!req.user) {
            return next(new ApiError(401, 'Authentication required'));
        }

        if (!allowedRoles.includes(req.user.role)) {
            return next(new ApiError(403, 'You are not authorized to access this resource'));
        }

        next();
    };
};