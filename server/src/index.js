import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { createApp } from './app.js';

async function startServer() {
  const dbStatus = await connectDatabase();
  console.log(`[SpeedTwin v7] Database connected (${dbStatus.mode})`);

  // Auto-seed demo corridors on first boot if database is empty
  if (env.DEMO_MODE) {
    const { Corridor } = await import('./models/index.js');
    const count = await Corridor.countDocuments();
    if (count === 0) {
      console.log('[SpeedTwin v7] Database is empty — seeding cached Tamil Nadu corridors...');
      const { seedDemoCorridors } = await import('../../scripts/seedDemoCorridors.mjs');
      await seedDemoCorridors({ skipDbConnect: true });
    }
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`[SpeedTwin v7] API Server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    server.close();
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
