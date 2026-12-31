import taskRoutes from './routes/task.routes.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import ApiError from './utils/ApiError.js';
import logger from './utils/logger.js';
import { sanitizeInput } from './middleware/validate.middleware.js';
import { globalLimiter } from './middleware/rateLimit.middleware.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';
import { protect , authorize} from './middleware/auth.middleware.js';
import authRoutes from './routes/auth.routes.js';
import complaintRoutes from './routes/complaint.routes.js';
import officerRoutes from './routes/officer.routes.js';
import workerRoutes from './routes/worker.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import solutionRoutes from './routes/solution.routes.js';
import couponRoutes from './routes/coupon.routes.js';
import withdrawalRoutes, { adminWithdrawalRouter } from './routes/withdrawal.routes.js';
import adminRoutes from './routes/admin.routes.js';
import internalRoutes from './routes/internal.routes.js';

const app = express();
// Render sits behind a proxy even when NODE_ENV is not "production".
if (env.isProd || process.env.RENDER) app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({
  origin: (origin, cb) => (!origin || env.clientUrls.includes(origin) ? cb(null, true) : cb(new ApiError(403, 'Origin not allowed'))),
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(sanitizeInput);
import crypto from 'node:crypto';
import mongoose from 'mongoose';

app.use((req, res, next) => {
  const requestId = req.headers['x-request-id'] || crypto.randomBytes(6).toString('hex');
  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  const start = Date.now();
  res.on('finish', () => {
    logger.info(
      `[HTTP] id=${requestId} method=${req.method} path=${req.originalUrl.split('?')[0]} status=${res.statusCode} elapsed_ms=${Date.now() - start}`
    );
  });
  next();
});

const api = express.Router();
api.use(globalLimiter);
api.get('/health', (_req, res) => {
  const mongoStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const dbState = mongoStates[mongoose.connection.readyState] || 'unknown';
  const healthy = mongoose.connection.readyState === 1;
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    message: 'Sahayak AI backend is running',
    mongodb: dbState,
  });
});
api.use('/auth', authRoutes);
api.use('/complaints', complaintRoutes);
api.use('/tasks', taskRoutes);
api.use('/officer', officerRoutes);
api.use('/worker', workerRoutes);
api.use('/notifications', notificationRoutes);
api.use('/solutions', solutionRoutes);
api.use('/coupons', couponRoutes);
api.use('/withdrawals', withdrawalRoutes);
api.use('/admin/withdrawals', adminWithdrawalRouter);
api.use('/admin', adminRoutes);
api.use('/internal/ai', internalRoutes);
app.use('/api/v1', api);
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Backend is running' });
});
app.use(notFound);
app.use(errorHandler);
export default app;
