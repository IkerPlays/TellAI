// Firebase Realtime Database vía REST con cuenta de servicio (sin dependencias).
// Las reglas de la DB deniegan todo acceso de clientes; solo este servidor (admin) lee y escribe.
import { createSign } from "node:crypto";
import { httpErr } from "./http.mjs";

let tokenCache = null; // { token, exp, pending }

function config() {
  const url = (process.env.FIREBASE_DB_URL || "").replace(/\/+$/, "");
  let email = process.env.FIREBASE_CLIENT_EMAIL;
  let key = process.env.FIREBASE_PRIVATE_KEY;
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
      email = email || sa.client_email;
      key = key || sa.private_key;
    } catch {}
  }
  if (!url || !email || !key) throw httpErr(500, "server_config", "Firebase is not configured");
  return { url, email, key: key.replace(/\\n/g, "\n") };
}

async function accessToken() {
  if (tokenCache?.token && tokenCache.exp > Date.now() + 60_000) return tokenCache.token;
  if (tokenCache?.pending) return tokenCache.pending;
  const { email, key } = config();
  const pending = (async () => {
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
      iss: email,
      scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })}`;
    const sig = createSign("RSA-SHA256").update(unsigned).sign(key).toString("base64url");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
    });
    if (!res.ok) throw httpErr(500, "server_config", "Firebase auth failed");
    const data = await res.json();
    tokenCache = { token: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 };
    return tokenCache.token;
  })();
  tokenCache = { ...(tokenCache || {}), pending };
  try {
    return await pending;
  } catch (e) {
    tokenCache = null;
    throw e;
  }
}

async function call(method, path, body, headers = {}) {
  const { url } = config();
  const token = await accessToken();
  const res = await fetch(`${url}/${path}.json?access_token=${token}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res;
}

async function ok(res) {
  if (!res.ok && res.status !== 412) throw httpErr(502, "database", `Database error ${res.status}`);
  return res;
}

export const db = {
  async get(path) {
    return (await ok(await call("GET", path))).json();
  },
  async put(path, value) {
    await ok(await call("PUT", path, value));
  },
  async del(path) {
    await ok(await call("DELETE", path));
  },
  /** Actualización atómica multi-ruta: { "a/b": valor, "c/d": null (borra) }. */
  async update(map) {
    await ok(await call("PATCH", "", map));
  },
  /** Crea solo si no existe (condicional por ETag). Devuelve false si ya existía. */
  async createIfAbsent(path, value) {
    const get = await ok(await call("GET", path, undefined, { "X-Firebase-ETag": "true" }));
    if ((await get.json()) !== null) return false;
    const etag = get.headers.get("etag");
    const put = await ok(await call("PUT", path, value, { "if-match": etag }));
    return put.ok;
  },
};
