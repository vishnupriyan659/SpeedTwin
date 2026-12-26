import mongoose from 'mongoose';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { env } from './env.js';

let memoryServer = null;
let dbState = {
  connected: false,
  mode: 'disconnected',
  backendType: 'disconnected',
  uriSummary: '',
  fallbackReason: null
};

function classifyExternalBackendType(uri = '') {
  const s = String(uri || '').toLowerCase();
  if (s.includes('mongodb.net') || s.startsWith('mongodb+srv://')) return 'mongodb_atlas';
  if (s.includes('127.0.0.1') || s.includes('localhost')) return 'local_mongodb';
  return 'external_mongodb';
}

export function getDatabaseStatus() {
  return {
    ...dbState,
    readyState: mongoose.connection.readyState
  };
}

/**
 * Sanitized database status safe for unauthenticated /api/health responses.
 * Never exposes connection strings, Atlas hostnames, or raw driver error messages.
 */
export function getPublicDatabaseStatus() {
  const isExternalPrimary = dbState.mode === 'external_mongodb';
  const isFallback = dbState.mode === 'embedded_mongodb_server';
  return {
    connected: dbState.connected,
    mode: dbState.mode,
    backendType: dbState.backendType,
    readyState: mongoose.connection.readyState,
    cloudPrimaryConnected: isExternalPrimary && dbState.backendType === 'mongodb_atlas',
    externalPrimaryConnected: isExternalPrimary,
    isFallbackDatabase: isFallback || !isExternalPrimary,
    fallbackNotice: isFallback
      ? 'Primary MongoDB unavailable; operating on embedded local MongoDB fallback.'
      : null
  };
}

export async function connectDatabase({ forceMemory = false } = {}) {
  const useIsolatedMemory =
    Boolean(forceMemory) || String(process.env.FORCE_MEMORY_DB || '').toLowerCase() === 'true';
  if (mongoose.connection.readyState === 1) {
    return getDatabaseStatus();
  }

  if (!useIsolatedMemory) {
    try {
      const connectOpts = {
        serverSelectionTimeoutMS: env.NODE_ENV === 'production' ? 10000 : 10000,
        family: 4
      };
      if (process.env.MONGODB_DB_NAME && process.env.MONGODB_DB_NAME.trim()) {
        connectOpts.dbName = process.env.MONGODB_DB_NAME.trim();
      }
      await mongoose.connect(env.MONGODB_URI, connectOpts);
      dbState = {
        connected: true,
        mode: 'external_mongodb',
        backendType: classifyExternalBackendType(env.MONGODB_URI),
        uriSummary: env.MONGODB_URI.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@'),
        fallbackReason: null
      };
      return getDatabaseStatus();
    } catch (err) {
      const maskedUri = env.MONGODB_URI.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@');
      const sanitizedMsg = String(err?.message || 'Unknown connection error').replace(
        /\/\/([^:/\s]+):([^@\s]+)@/g,
        '//***:***@'
      );
      if (!env.USE_MEMORY_DB_FALLBACK || env.NODE_ENV === 'production') {
        throw new Error(`Production/External MongoDB connection failed (${maskedUri}): ${sanitizedMsg}`);
      }
      dbState.fallbackReason = `Primary MongoDB (${maskedUri}) unreachable: ${sanitizedMsg}. Activated embedded MongoDB server.`;
      console.warn(`[SpeedTwin DB] ${dbState.fallbackReason}`);
    }
  }

  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.join(os.tmpdir(), 'speedtwin-mongodb-data');
  if (!fs.existsSync(dbPath)) {
    fs.mkdirSync(dbPath, { recursive: true });
  }

  try {
    memoryServer = await MongoMemoryServer.create({
      instance: useIsolatedMemory
        ? { launchTimeout: 30000 }
        : {
            dbPath,
            storageEngine: 'wiredTiger',
            launchTimeout: 30000
          }
    });
  } catch {
    // Fallback to pure ephemeral memory instance if dbPath lock exists (e.g., concurrent test runner)
    memoryServer = await MongoMemoryServer.create({
      instance: { launchTimeout: 30000 }
    });
  }

  const memUri = memoryServer.getUri('speedtwin');
  await mongoose.connect(memUri);

  dbState = {
    connected: true,
    mode: 'embedded_mongodb_server',
    backendType: 'embedded_mongodb_server',
    uriSummary: memUri,
    fallbackReason: dbState.fallbackReason || (useIsolatedMemory ? 'Test environment requested isolated MongoDB instance.' : null)
  };
  return getDatabaseStatus();
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  dbState.connected = false;
  dbState.mode = 'disconnected';
  dbState.backendType = 'disconnected';
}
