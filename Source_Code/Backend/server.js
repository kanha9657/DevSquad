import dns from 'node:dns';
import http from 'node:http';
import mongoose from 'mongoose';

import { env } from './config/env.js';
import { connectDB } from './config/database.js';
import { initSocket } from './config/socket.js';
import app from './app.js';
import logger from './utils/logger.js';
import { runProactiveEscalation, runSlaDeadlineEscalation } from './services/escalation.service.js';
import { startFollowUps } from './services/followup.service.js';

// MongoDB Atlas SRV DNS resolution
dns.setServers(['8.8.8.8', '8.8.4.4']);

const start = async () => {
  // Connect MongoDB
  await connectDB();

  // Create HTTP server
  const server = http.createServer(app);

  // Initialize Socket.IO
  initSocket(server);

  // Start follow-up scheduler
  startFollowUps();

  // Start HTTP server
  server.listen(env.port, () => {
    logger.info(
      `Server running on port ${env.port} (${env.nodeEnv})`
    );
  });

  // Escalation jobs
  const runEscalationJobs = async () => {
    try {
      await runProactiveEscalation();
      await runSlaDeadlineEscalation();
    } catch (err) {
      logger.error(
        `Escalation scheduler failed: ${err?.stack || err}`
      );
    }
  };

  // Initial escalation check
  setTimeout(runEscalationJobs, 10000).unref();

  // Repeat every 30 minutes
  setInterval(
    runEscalationJobs,
    30 * 60 * 1000
  ).unref();

  // Graceful shutdown
  const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down`);

    server.close(async () => {
      try {
        await mongoose.connection.close();
        logger.info('MongoDB connection closed');
        process.exit(0);
      } catch (err) {
        logger.error(`Shutdown error: ${err.message}`);
        process.exit(1);
      }
    });

    setTimeout(() => {
      logger.error('Graceful shutdown timed out');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  logger.error(`Unhandled rejection: ${err?.stack || err}`);
});

// Start application
start().catch((err) => {
  logger.error(`Startup failed: ${err?.stack || err}`);
  process.exit(1);
});