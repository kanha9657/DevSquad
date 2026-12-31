import { Server } from 'socket.io';
import cookie from 'cookie';
import jwt from 'jsonwebtoken';
import { env } from './env.js';
import User from '../models/user.model.js';
import { setSocketServer } from '../services/notification.service.js';
import logger from '../utils/logger.js';

export const initSocket = (httpServer) => {
  const io = new Server(httpServer, { cors: { origin: env.clientUrls, credentials: true } });

  io.use(async (socket, next) => {
    try {
      const cookies = cookie.parse(socket.handshake.headers.cookie || '');
      const token = cookies.token || socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
      if (decoded.purpose) return next(new Error('Invalid token'));
      const user = await User.findById(decoded.id).select('_id isBlocked');
      if (!user || user.isBlocked) return next(new Error('Unauthorized'));
      socket.userId = String(user._id);
      next();
    } catch {
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    // Each user only joins their own private room => no cross-user leakage.
    socket.join(`user:${socket.userId}`);
  });

  setSocketServer(io);
  logger.info('Socket.IO initialised');
  return io;
};
