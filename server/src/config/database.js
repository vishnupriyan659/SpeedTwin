import mongoose from 'mongoose';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { env } from './env.js';

let memoryServer = null;
let dbState = {
  connected: false,
  mode: 'disconnected',
  uriSummary: '',
  fallbackReason: null
};

export function getDatabaseStatus() {
  return {
    ...dbState,
    readyState: mongoose.connection.readyState
  };
}

export async function connectDatabase({ forceMemory = false } = {}) {
  if (mongoose.connection.readyState === 1) {
    return getDatabaseStatus();
  }

  if (!forceMemory) {
    try {
      await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: env.NODE_ENV === 'production' ? 8000 : 2500
      });
      dbState = {
        connected: true,
        mode: 'external_mongodb',
        uriSummary: env.MONGODB_URI.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@'),
        fallbackReason: null
      };
      return getDatabaseStatus();
    } catch (err) {
      if (!env.USE_MEMORY_DB_FALLBACK || env.NODE_ENV === 'production') {
        throw new Error(
          `Production/External MongoDB connection failed (${env.MONGODB_URI.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@')}): ${err.message}`
        );
      }
      dbState.fallbackReason = `Primary MongoDB (${env.MONGODB_URI.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@')}) unreachable: ${err.message}. Activated embedded MongoDB server.`;
    }
  }

  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.join(os.tmpdir(), 'speedtwin-mongodb-data');
  if (!fs.existsSync(dbPath)) {
    fs.mkdirSync(dbPath, { recursive: true });
  }

  try {
    memoryServer = await MongoMemoryServer.create({
      instance: forceMemory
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
    uriSummary: memUri,
    fallbackReason: dbState.fallbackReason || (forceMemory ? 'Test environment requested isolated MongoDB instance.' : null)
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
}
