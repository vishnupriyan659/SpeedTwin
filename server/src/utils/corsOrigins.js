import os from 'os';
import { env } from '../config/env.js';

const LOCAL_DEFAULT_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5000',
  'http://127.0.0.1:5000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:4174',
  'http://127.0.0.1:4174'
];

const PRIVATE_IPV4_RE =
  /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})$/;

/**
 * Returns explicitly configured and default local origins.
 */
export function getAllowedOrigins() {
  return [
    ...String(env.CLIENT_URL || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    ...LOCAL_DEFAULT_ORIGINS
  ];
}

/**
 * Checks whether a hostname is a loopback, RFC1918/CGNAT private IPv4, mDNS .local, or single-label LAN host.
 */
export function isLanOrLocalHostname(hostname) {
  if (!hostname) return false;
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
    return true;
  }
  if (PRIVATE_IPV4_RE.test(host) || host.endsWith('.local')) {
    return true;
  }
  return /^[a-z0-9-]+$/i.test(host);
}

/**
 * Validates whether a request Origin is permitted for CORS (Express HTTP and Socket.IO).
 */
export function isAllowedOrigin(origin) {
  if (!origin) return true;

  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.includes(origin) || /\.vercel\.app$|\.netlify\.app$/.test(origin)) {
    return true;
  }

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (env.ALLOW_LAN_ORIGINS && isLanOrLocalHostname(parsed.hostname)) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Builds a CORS origin callback compatible with both Express cors() and Socket.IO.
 */
export function createCorsOriginChecker() {
  return (origin, cb) => {
    cb(null, isAllowedOrigin(origin));
  };
}

/**
 * Lists non-internal IPv4 URLs for the server's active port.
 */
export function getLocalNetworkUrls(port, protocol = 'http') {
  const interfaces = os.networkInterfaces();
  const urls = [];
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      if (entry && entry.family === 'IPv4' && !entry.internal && entry.address) {
        urls.push(`${protocol}://${entry.address}:${port}`);
      }
    }
  }
  return [...new Set(urls)];
}
