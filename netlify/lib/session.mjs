// Cuentas, sesiones (cookie HttpOnly), claves de API, rate limit y comprobación de origen.
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "./db.mjs";
import { httpErr, clientIp } from "./http.mjs";

const scryptAsync = promisify(scrypt);
const COOKIE = "tk_session";
const SESSION_MS = 30 * 24 * 3600 * 1000;

export const randomId = (bytes = 9) => randomBytes(bytes).toString("base64url");
export const sha = (s) => createHash("sha256").update(s).digest("base64url");
export const emailKey = (email) => Buffer.from(email).toString("base64url");

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(pw, salt, 32);
  return `${salt.toString("base64url")}:${hash.toString("base64url")}`;
}
export async function verifyPassword(pw, stored) {
  const [s, h] = String(stored || "").split(":");
  const salt = Buffer.from(s || "AAAAAAAAAAAAAAAAAAAAAA", "base64url");
  const expected = Buffer.from(h || "A".repeat(43), "base64url");
  const actual = await scryptAsync(pw, salt, expected.length || 32);
  return Boolean(h) && actual.length === expected.length && timingSafeEqual(actual, expected);
}

// --- cookie de sesión -------------------------------------------------
export const parseCookies = (req) =>
  Object.fromEntries((req.headers.get("cookie") || "").split(/;\s*/).filter(Boolean).map((c) => {
    const i = c.indexOf("=");
    return [c.slice(0, i), c.slice(i + 1)];
  }));

export const sessionCookie = (token, maxAge = SESSION_MS / 1000) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

export async function createSession(uid) {
  const token = randomBytes(32).toString("base64url");
  const hash = sha(token);
  const exp = Date.now() + SESSION_MS;
  // userSessions permite revocar todas las sesiones de un usuario.
  await db.update({ [`sessions/${hash}`]: { uid, exp }, [`userSessions/${uid}/${hash}`]: exp });
  return token;
}

export async function revokeUserSessions(uid) {
  const all = (await db.get(`userSessions/${uid}`)) || {};
  const map = { [`userSessions/${uid}`]: null };
  for (const h of Object.keys(all)) map[`sessions/${h}`] = null;
  await db.update(map);
  sessionCache.clear();
}

export async function revokeUserKeys(uid) {
  const all = (await db.get(`userKeys/${uid}`)) || {};
  const map = { [`userKeys/${uid}`]: null };
  for (const k of Object.values(all)) map[`apiKeys/${k.hash}`] = null;
  await db.update(map);
}

// Cache por instancia: evita una lectura a Firebase en cada petición. Se invalida al cerrar sesión.
const SESSION_CACHE_MS = 15_000;
const sessionCache = new Map(); // hash -> { uid, exp, until }
export const forgetSession = (hash) => sessionCache.delete(hash);

/** Devuelve { uid, hash } de la sesión o lanza 401. */
export async function requireUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token) throw httpErr(401, "unauthorized", "Not signed in");
  const hash = sha(token);
  const now = Date.now();
  const hit = sessionCache.get(hash);
  if (hit && hit.until > now && hit.exp > now) return { uid: hit.uid, hash };
  const s = await db.get(`sessions/${hash}`);
  if (!s || s.exp < now) {
    sessionCache.delete(hash);
    if (s) db.del(`sessions/${hash}`).catch(() => {});
    throw httpErr(401, "unauthorized", "Session expired");
  }
  if (sessionCache.size > 2000) sessionCache.clear();
  sessionCache.set(hash, { uid: s.uid, exp: s.exp, until: now + SESSION_CACHE_MS });
  return { uid: s.uid, hash };
}

// --- origen (defensa CSRF adicional a SameSite=Strict) ----------------
export function requireSameOrigin(req) {
  const site = req.headers.get("sec-fetch-site");
  if (site === "same-origin" || (site === "none" && req.method === "GET")) return;
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host === new URL(req.url).host) return;
  throw httpErr(403, "forbidden", "Web only. Use /api/call with an API key from code.");
}

// --- rate limit en memoria (por instancia; mejor esfuerzo) -------------
const hits = new Map();
export function rateLimit(key, limit, windowMs = 60_000) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) throw httpErr(429, "rate_limited", "Too many requests, slow down");
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
}
export const rateLimitIp = (req, scope, limit, windowMs) => rateLimit(`${scope}:${clientIp(req)}`, limit, windowMs);

// --- claves de API ----------------------------------------------------
/** Anota el uso de una API key (contador y última vez). No debe romper la petición si falla. */
export const touchKey = (uid, id) =>
  db
    .update({ [`userKeys/${uid}/${id}/lastUsed`]: Date.now(), [`userKeys/${uid}/${id}/uses`]: { ".sv": { increment: 1 } } })
    .catch(() => {});

/**
 * Autentica una petición que puede venir de la web (cookie de sesión, mismo origen) o de código
 * (Authorization: Bearer tk_...). Aplica el límite de peticiones. Devuelve { uid, keyId? }.
 */
export async function requireUserOrKey(req, scope, limit) {
  if (req.headers.get("authorization")) {
    const { uid, id } = await requireApiKey(req);
    rateLimit(`${scope}:key:${id}`, limit);
    await touchKey(uid, id);
    return { uid, keyId: id };
  }
  requireSameOrigin(req);
  const { uid } = await requireUser(req);
  rateLimit(`${scope}:${uid}`, limit);
  return { uid };
}

/** Valida "Authorization: Bearer tk_..." y devuelve { uid, id }. */
export async function requireApiKey(req) {
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!given.startsWith("tk_")) throw httpErr(401, "invalid_key", "Invalid or missing API key");
  const rec = await db.get(`apiKeys/${sha(given)}`);
  if (!rec) throw httpErr(401, "invalid_key", "Invalid or missing API key");
  return rec;
}
