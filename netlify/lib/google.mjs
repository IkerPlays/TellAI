// Inicio de sesión con Google mediante Firebase Authentication.
// El navegador obtiene un ID token de Firebase (popup de Google) y lo envía aquí; se verifica su firma
// RS256 con los certificados públicos de Google y sus claims, y se emite nuestra propia sesión.
import { createVerify, X509Certificate } from "node:crypto";
import { db } from "./db.mjs";
import { httpErr } from "./http.mjs";
import { randomId, emailKey, revokeUserSessions, revokeUserKeys } from "./session.mjs";

const CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

/** ID del proyecto: FIREBASE_PROJECT_ID, o el que aparece en el correo de la cuenta de servicio. */
function projectId() {
  const explicit = process.env.FIREBASE_PROJECT_ID;
  if (explicit) return explicit;
  const m = String(process.env.FIREBASE_CLIENT_EMAIL || "").match(/@([^.]+)\.iam\.gserviceaccount\.com$/);
  if (m) return m[1];
  throw httpErr(500, "server_config", "FIREBASE_PROJECT_ID is not configured");
}

let certCache = { certs: null, until: 0, fetchedAt: 0 };
async function certs(force = false) {
  if (!force && certCache.certs && certCache.until > Date.now()) return certCache.certs;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw httpErr(502, "upstream", "Could not fetch Google certificates");
  const maxAge = Number((res.headers.get("cache-control") || "").match(/max-age=(\d+)/)?.[1]) || 3600;
  certCache = { certs: await res.json(), until: Date.now() + maxAge * 1000, fetchedAt: Date.now() };
  return certCache.certs;
}
// Recarga forzada (rotación de claves) como máximo una vez por minuto: un `kid` inventado no debe
// poder usarse para disparar peticiones a Google en cada llamada.
const FORCE_MIN_MS = () => Number(process.env.CERT_REFRESH_MIN_MS ?? 60_000);

const bad = (msg) => httpErr(401, "google_failed", msg);

/** Verifica un ID token de Firebase y devuelve sus claims. */
export async function verifyFirebaseToken(idToken) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3 || idToken.length > 4096) throw bad("Malformed token");
  let header, claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  } catch {
    throw bad("Malformed token");
  }
  if (header.alg !== "RS256" || !header.kid) throw bad("Bad algorithm");

  let pem = (await certs())[header.kid];
  if (!pem && Date.now() - certCache.fetchedAt >= FORCE_MIN_MS()) pem = (await certs(true))[header.kid]; // rotación de claves
  if (!pem) throw bad("Unknown signing key");
  const valid = createVerify("RSA-SHA256")
    .update(`${parts[0]}.${parts[1]}`)
    .verify(new X509Certificate(pem).publicKey, Buffer.from(parts[2], "base64url"));
  if (!valid) throw bad("Bad signature");

  const pid = projectId();
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== pid || claims.iss !== `https://securetoken.google.com/${pid}`) throw bad("Wrong audience or issuer");
  if (!(claims.exp > now) || !(claims.iat <= now + 60)) throw bad("Token expired");
  if (typeof claims.sub !== "string" || !claims.sub) throw bad("Missing subject");
  if (claims.firebase?.sign_in_provider !== "google.com") throw httpErr(401, "google_failed", "Only Google sign-in is accepted");
  if (typeof claims.email !== "string") throw bad("Missing email");
  if (claims.email_verified !== true) throw httpErr(401, "email_unverified", "Google email not verified");
  return claims;
}

async function findOrCreate(claims) {
  const email = claims.email.toLowerCase();
  const ek = emailKey(email);
  const googleId = claims.firebase?.identities?.["google.com"]?.[0] || claims.sub;
  const uid = await db.get(`emailIndex/${ek}`);

  if (uid) {
    const user = await db.get(`users/${uid}`);
    if (!user) throw httpErr(401, "google_failed", "Orphan email index");
    if (user.googleId) {
      if (user.googleId !== googleId) throw httpErr(403, "forbidden", "Google account mismatch");
      return user;
    }
    // Cuenta creada antes con contraseña (correo sin verificar). Para impedir que quien la registró
    // primero conserve acceso, al vincular se elimina la contraseña y se revocan sesiones y API keys.
    await Promise.all([revokeUserSessions(uid), revokeUserKeys(uid)]);
    await db.update({ [`users/${uid}/googleId`]: googleId, [`users/${uid}/pass`]: null });
    return { ...user, googleId, pass: null };
  }

  const id = randomId(12);
  if (!(await db.createIfAbsent(`emailIndex/${ek}`, id))) throw httpErr(409, "google_failed", "Race on signup");
  const user = {
    id, email, googleId, createdAt: Date.now(),
    name: String(claims.name || email.split("@")[0]).slice(0, 50),
  };
  await db.put(`users/${id}`, user);
  return user;
}

/** Devuelve el usuario (creado o vinculado) a partir de un ID token de Firebase. */
export async function userFromFirebaseToken(idToken) {
  return findOrCreate(await verifyFirebaseToken(idToken));
}
