import os from 'os';
import { env } from '../config/env.js';

const PRODUCTION_APPROVED_ORIGINS = [
  'https://speed-twin.vercel.app'
];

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
  'http://127.0.0.1:4174',
  'http://localhost:4175',
  'http://127.0.0.1:4175'
];

const PRIVATE_IPV4_RE =
  /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})$/;

/**
 * Returns explicitly configured production + default local origins.
 * Strictly avoids unrestricted *.vercel.app / *.netlify.app wildcards.
 */
export function getAllowedOrigins() {
  const configured = [
    ...String(env.CLIENT_URL || '').split(','),
    ...String(process.env.ALLOWED_ORIGINS || '').split(',')
  ]
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return [...new Set([...PRODUCTION_APPROVED_ORIGINS, ...configured, ...LOCAL_DEFAULT_ORIGINS])];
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
 * In production, only explicitly approved origins (and optional LAN when ALLOW_LAN_ORIGINS=true) are allowed.
 */
export function isAllowedOrigin(origin) {
  if (!origin) return true;

  const cleanOrigin = String(origin).trim().replace(/\/+$/, '');
  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.includes(cleanOrigin)) {
    return true;
  }

  try {
    const parsed = new URL(cleanOrigin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const isProd = (process.env.NODE_ENV || env.NODE_ENV) === 'production';
    const lanAllowed = isProd ? process.env.ALLOW_LAN_ORIGINS === 'true' : env.ALLOW_LAN_ORIGINS;
    if (lanAllowed && isLanOrLocalHostname(parsed.hostname)) {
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
