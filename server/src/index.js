import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createApp } from './app.js';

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
      origin: [
        ...String(env.CLIENT_URL || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:4173',
        'http://127.0.0.1:4173',
        'http://localhost:4174',
        'http://127.0.0.1:4174'
      ],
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

  httpServer.listen(env.PORT, () => {
    console.log(`[SpeedTwin v8] API + Socket.IO Server listening on http://localhost:${env.PORT}`);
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
