import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../../');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const env = {
  ROOT_DIR,
  HOST: process.env.HOST || '0.0.0.0',
  PORT: Number(process.env.PORT || 5000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/speedtwin',
  USE_MEMORY_DB_FALLBACK: process.env.USE_MEMORY_DB_FALLBACK !== 'false',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  ALLOW_LAN_ORIGINS: process.env.ALLOW_LAN_ORIGINS !== 'false',
  OVERPASS_API_URL: process.env.OVERPASS_API_URL || 'https://overpass-api.de/api/interpreter',
  MAPILLARY_ACCESS_TOKEN: process.env.MAPILLARY_ACCESS_TOKEN || '',
  TOMTOM_API_KEY: process.env.TOMTOM_API_KEY || '',
  HERE_API_KEY: process.env.HERE_API_KEY || '',
  TRAFFIC_CACHE_TTL_SECONDS: Number(process.env.TRAFFIC_CACHE_TTL_SECONDS || 180),
  DEMO_MODE: process.env.DEMO_MODE !== 'false',
  ALLOW_SYNTHETIC_DEMO: process.env.ALLOW_SYNTHETIC_DEMO !== 'false',
  MONTE_CARLO_ITERATIONS: Number(process.env.MONTE_CARLO_ITERATIONS || 1000),
  RANDOM_SEED: Number(process.env.RANDOM_SEED || 42),
  SEGMENT_LENGTH_METRES: Number(process.env.SEGMENT_LENGTH_METRES || 100),
  MAX_UPLOAD_MB: Number(process.env.MAX_UPLOAD_MB || 10),
  ADMIN_API_KEY: process.env.ADMIN_API_KEY || 'speedtwin-dev-reviewer-key'
};
