import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/src/app.js';
import { isAllowedOrigin, isLanOrLocalHostname } from '../../server/src/utils/corsOrigins.js';
import { resolveBackendBaseUrl } from '../../new-frontend/src/services/speedtwinApiClient.js';

describe('Local Network CORS & Frontend API URL Resolution', () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('recognizes loopback, private IPv4, mDNS .local, and single-label LAN hostnames', () => {
    expect(isLanOrLocalHostname('localhost')).toBe(true);
    expect(isLanOrLocalHostname('127.0.0.1')).toBe(true);
    expect(isLanOrLocalHostname('192.168.1.42')).toBe(true);
    expect(isLanOrLocalHostname('10.0.0.15')).toBe(true);
    expect(isLanOrLocalHostname('172.16.5.20')).toBe(true);
    expect(isLanOrLocalHostname('172.31.255.1')).toBe(true);
    expect(isLanOrLocalHostname('100.64.12.3')).toBe(true);
    expect(isLanOrLocalHostname('speedtwin-host.local')).toBe(true);
    expect(isLanOrLocalHostname('speedtwin')).toBe(true);

    expect(isLanOrLocalHostname('172.32.0.1')).toBe(false);
    expect(isLanOrLocalHostname('evil.example.com')).toBe(false);
    expect(isLanOrLocalHostname('8.8.8.8')).toBe(false);
  });

  it('permits LAN HTTP origins while rejecting untrusted external domains', () => {
    expect(isAllowedOrigin(undefined)).toBe(true);
    expect(isAllowedOrigin('http://localhost:3000')).toBe(true);
    expect(isAllowedOrigin('http://192.168.1.42:3000')).toBe(true);
    expect(isAllowedOrigin('http://192.168.1.42:5173')).toBe(true);
    expect(isAllowedOrigin('http://192.168.1.42:5000')).toBe(true);
    expect(isAllowedOrigin('http://10.0.0.8:5000')).toBe(true);
    expect(isAllowedOrigin('http://my-laptop.local:3000')).toBe(true);
    expect(isAllowedOrigin('https://speed-twin.vercel.app')).toBe(true);

    expect(isAllowedOrigin('https://untrusted-clone.vercel.app')).toBe(false);
    expect(isAllowedOrigin('https://evil.example.com')).toBe(false);
    expect(isAllowedOrigin('http://8.8.8.8:3000')).toBe(false);
    expect(isAllowedOrigin('ftp://192.168.1.42')).toBe(false);
  });

  it('adapts loopback API URLs to the active LAN hostname and supports same-origin mode', () => {
    expect(resolveBackendBaseUrl('')).toBe('');
    expect(resolveBackendBaseUrl(undefined)).toBe('');

    globalThis.window = {
      location: {
        hostname: 'localhost',
        origin: 'http://localhost:3000'
      }
    };
    expect(resolveBackendBaseUrl('http://localhost:5000')).toBe('http://localhost:5000');
    expect(resolveBackendBaseUrl('same-origin')).toBe('http://localhost:3000');
    expect(resolveBackendBaseUrl('/')).toBe('http://localhost:3000');

    globalThis.window = {
      location: {
        hostname: '192.168.1.42',
        origin: 'http://192.168.1.42:5000'
      }
    };
    expect(resolveBackendBaseUrl('http://localhost:5000')).toBe('http://192.168.1.42:5000');
    expect(resolveBackendBaseUrl('http://127.0.0.1:5000/')).toBe('http://192.168.1.42:5000');
    expect(resolveBackendBaseUrl('same-origin')).toBe('http://192.168.1.42:5000');
    expect(resolveBackendBaseUrl('https://api.speedtwin.example.com')).toBe('https://api.speedtwin.example.com');
  });

  it('serves Express API responses with CORS headers for LAN origins and omits them for untrusted origins', async () => {
    const app = createApp();

    const lanRes = await request(app)
      .get('/api/health')
      .set('Origin', 'http://192.168.1.42:3000');
    expect(lanRes.status).toBe(200);
    expect(lanRes.headers['access-control-allow-origin']).toBe('http://192.168.1.42:3000');

    const preflightRes = await request(app)
      .options('/api/health')
      .set('Origin', 'http://10.0.0.15:5173')
      .set('Access-Control-Request-Method', 'POST');
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers['access-control-allow-origin']).toBe('http://10.0.0.15:5173');

    const blockedRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(blockedRes.status).toBe(200);
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });
});
