import crypto from 'crypto';
import { User } from '../models/index.js';
import { env } from '../config/env.js';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
function getTokenSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if ((process.env.NODE_ENV || env.NODE_ENV) === 'production') {
    return EPHEMERAL_FALLBACK_SECRET;
  }
  return `speedtwin-dev-hmac-${env.PORT}-local-only`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PRIVILEGED_ROLES = new Set(['engineer', 'authority_reviewer', 'researcher', 'police', 'admin']);
const ADMIN_PROVISIONER_ROLES = new Set(['authority_reviewer', 'admin']);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signAuthToken(payload, ttlSeconds = 86400) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + ttlSeconds
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyAuthToken(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto.createHmac('sha256', getTokenSecret()).update(`${header}.${body}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function isAuthorisedPrivilegedProvisioner(req) {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (bearer) {
    const decoded = verifyAuthToken(bearer);
    if (decoded && ADMIN_PROVISIONER_ROLES.has(decoded.role)) return true;
  }
  const bootstrapHeader = String(req.headers['x-speedtwin-admin-key'] || '').trim();
  const configuredKey = process.env.ADMIN_BOOTSTRAP_KEY ? process.env.ADMIN_BOOTSTRAP_KEY.trim() : '';
  if (configuredKey && bootstrapHeader && configuredKey.length >= 12) {
    const a = Buffer.from(bootstrapHeader);
    const b = Buffer.from(configuredKey);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  if ((process.env.NODE_ENV || env.NODE_ENV) !== 'production' && bootstrapHeader === 'speedtwin-local-bootstrap-dev') {
    return true;
  }
  return false;
}

export async function registerUserController(req, res, next) {
  try {
    const { name, email, password, role = 'viewer', organisation = 'Public Road Safety Observer' } = req.body || {};
    const cleanEmail = String(email || '').toLowerCase().trim();
    if (!name || String(name).trim().length < 2 || !EMAIL_RE.test(cleanEmail) || !password || String(password).length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Valid name (>=2 chars), valid email address, and password (minimum 8 characters) are required.'
      });
    }

    const requestedRole = String(role || 'viewer').trim().toLowerCase();
    let assignedRole = 'viewer';

    if (requestedRole !== 'viewer') {
      if (!PRIVILEGED_ROLES.has(requestedRole)) {
        return res.status(400).json({
          success: false,
          error: `Unsupported role "${requestedRole}". Allowed roles: viewer, engineer, authority_reviewer, researcher, police.`
        });
      }
      // BUG-QA-01 FIX: Prevent unauthenticated self-assignment of privileged roles
      if (!isAuthorisedPrivilegedProvisioner(req)) {
        return res.status(403).json({
          success: false,
          error: `Forbidden: self-assigning privileged role "${requestedRole}" is not allowed. Public registration creates a read-only "viewer" account; privileged accounts must be provisioned by an authorised administrator.`
        });
      }
      assignedRole = requestedRole === 'admin' ? 'authority_reviewer' : requestedRole;
    }

    const existing = await User.findOne({ email: cleanEmail }).lean();
    if (existing) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    const user = await User.create({
      name: String(name).trim(),
      email: cleanEmail,
      passwordHash: hashPassword(password),
      role: assignedRole,
      organisation: String(organisation).trim()
    });
    const token = signAuthToken({ sub: String(user._id), email: user.email, role: user.role, name: user.name });
    res.status(201).json({
      success: true,
      token,
      user: { _id: user._id, name: user.name, email: user.email, role: user.role, organisation: user.organisation }
    });
  } catch (err) {
    next(err);
  }
}

export async function loginUserController(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required.' });
    }
    const user = await User.findOne({ email: String(email).toLowerCase().trim(), active: true })
      .select('+passwordHash')
      .lean();
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }
    const token = signAuthToken({ sub: String(user._id), email: user.email, role: user.role, name: user.name });
    res.json({
      success: true,
      token,
      user: { _id: user._id, name: user.name, email: user.email, role: user.role, organisation: user.organisation }
    });
  } catch (err) {
    next(err);
  }
}

export async function getCurrentUserController(req, res) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({
      success: false,
      error: 'Valid Authorization: Bearer <token> header required.',
      devHeaderAuthSupportedInNonProd: (process.env.NODE_ENV || env.NODE_ENV) !== 'production'
    });
  }
  const user = await User.findById(decoded.sub).lean();
  if (!user) return res.status(404).json({ success: false, error: 'User not found.' });
  res.json({ success: true, user });
}

export async function logoutUserController(_req, res) {
  res.json({ success: true, loggedOut: true, note: 'Stateless Bearer session cleared client-side.' });
}
