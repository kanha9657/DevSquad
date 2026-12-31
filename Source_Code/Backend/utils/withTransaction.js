import mongoose from 'mongoose';

const isTxnUnsupported = (err) =>
  err?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(err?.message || '');

/**
 * Runs fn(session) in a MongoDB transaction. On a standalone mongod (no replica set,
 * typical local dev) it falls back to running fn(null) without a transaction.
 * Atlas clusters support transactions.
 */
export const withTransaction = async (fn) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    if (isTxnUnsupported(err)) return fn(null);
    throw err;
  } finally {
    session.endSession();
  }
};

export const sessionOpt = (session) => (session ? { session } : {});
