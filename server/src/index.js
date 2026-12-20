import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createCorsOriginChecker, getLocalNetworkUrls } from './utils/corsOrigins.js';

async function startServer() {
  const dbStatus = await connectDatabase();
  console.log(`[SpeedTwin v8] Database connected (${dbStatus.mode})`);

  // Auto-seed demo corridors on first boot if database is empty
  if (env.DEMO_MODE) {
    const { Corridor } = await import('./models/index.js');
    const count = await Corridor.countDocuments();
    if (count === 0) {
      console.log('[SpeedTwin v8] Database is empty — seeding cached Tamil Nadu corridors...');
      const { seedDemoCorridors } = await import('../../scripts/seedDemoCorridors.mjs');
      await seedDemoCorridors({ skipDbConnect: true });
    }
  }

  const app = createApp();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: createCorsOriginChecker(),
      credentials: true
    }
  });

  app.set('io', io);

  io.on('connection', (socket) => {
    socket.on('live:join', (room) => {
      if (typeof room === 'string' && room.length <= 80) {
        socket.join(room);
      }
    });
  });

  httpServer.listen(env.PORT, env.HOST, () => {
    console.log(`[SpeedTwin v8] API + Socket.IO Server listening on http://localhost:${env.PORT} (host ${env.HOST})`);
    const lanUrls = getLocalNetworkUrls(env.PORT);
    if (lanUrls.length > 0) {
      console.log(`[SpeedTwin v8] Local Network URL(s): ${lanUrls.join(', ')}`);
    }
  });

  const shutdown = async () => {
    io.close();
    httpServer.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[SpeedTwin v7] Failed to start server:', err);
  process.exit(1);
});
