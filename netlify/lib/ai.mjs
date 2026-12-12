// Modelos: código (Qwen3-Coder) y voz a texto (Whisper), ambos por OpenRouter con una sola clave
// (OPENROUTER_API_KEY). Cualquiera de los dos se puede apuntar a otra API compatible con OpenAI
// (Groq, Together, un servidor propio con Ollama/vLLM...) con CODER_BASE_URL / STT_BASE_URL.
import { httpErr } from "./http.mjs";

const OPENROUTER = "https://openrouter.ai/api/v1";

// --- configuración (se lee en cada llamada, para poder cambiarla sin tocar código) ---
const trimSlash = (s) => String(s || "").replace(/\/+$/, "");
const coderBase = () => trimSlash(process.env.CODER_BASE_URL) || OPENROUTER;
const coderKey = () => process.env.CODER_API_KEY || (process.env.CODER_BASE_URL ? "" : process.env.OPENROUTER_API_KEY) || "";
/** Lista de modelos separados por coma: se prueban en orden si el anterior falla. */
export const CODER_MODELS = () =>
  (process.env.CODER_MODEL || "qwen/qwen3-coder-30b-a3b-instruct").split(",").map((s) => s.trim()).filter(Boolean);
export const CODER_MODEL = () => CODER_MODELS()[0];
// Voz a texto: por defecto el endpoint de transcripción de OpenRouter (JSON con el audio en base64).
// Con STT_BASE_URL se usa en su lugar una API compatible con OpenAI (multipart): Groq, OpenAI, tu servidor.
const sttBase = () => trimSlash(process.env.STT_BASE_URL);
const sttKey = () => process.env.STT_API_KEY || (sttBase() ? "" : process.env.OPENROUTER_API_KEY) || "";
export const STT_MODEL = () => process.env.STT_MODEL || (sttBase() ? "whisper-large-v3-turbo" : "openai/whisper-large-v3-turbo");

export const SYSTEM_PROMPT =
  "You are TellAI, an expert programming assistant. Always answer in the same language the user writes in. " +
  "Be concise and precise. Put code in fenced blocks with a language tag.";

// Netlify limita el cuerpo de una función a 6 MB (el base64 añade un 33 %): 4 MB de audio es el máximo seguro.
const MAX_AUDIO = 4 * 1024 * 1024;
const MAX_CONTEXT_MESSAGES = 30;
const MAX_CHARS = 60_000;

function authHeader(key, what) {
  if (!key) throw httpErr(500, "server_config", `${what} API key is not configured`);
  return { authorization: `Bearer ${key}` };
}

/** Valida mensajes y se queda con los últimos N dentro del límite de caracteres. */
export function cleanMessages(messages) {
  if (!Array.isArray(messages)) throw httpErr(400, "bad_request", "messages must be an array");
  const valid = messages
    .filter((m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && m.content)
    .map((m) => ({ role: m.role, content: m.content }));
  const out = [];
  let chars = 0;
  for (const m of valid.slice(-MAX_CONTEXT_MESSAGES).reverse()) {
    chars += m.content.length;
    if (chars > MAX_CHARS && out.length) break;
    out.unshift(m);
  }
  if (!out.length) throw httpErr(400, "bad_request", "No valid messages");
  if (chars > MAX_CHARS && out.length === 1) throw httpErr(413, "too_large", "Message too long");
  return out;
}

const clamp = (v, min, max, def) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.min(max, Math.max(min, Number(v))) : def);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** fetch con un reintento ante 429 / 5xx / error de red (los fallos transitorios son comunes en proveedores). */
async function fetchRetry(url, init) {
  let res;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(url, init);
      if (res.ok || (res.status < 500 && res.status !== 429)) return res;
    } catch (e) {
      if (attempt === 1) return { ok: false, status: 0, text: async () => `unreachable: ${e.message}` };
    }
    if (attempt === 0) await sleep(600);
  }
  return res;
}

/** Traduce el fallo de un proveedor a un código que la web sabe explicar al propietario. */
function upstreamCode(status) {
  if (status === 401 || status === 403) return "upstream_auth"; // token inválido o sin permiso
  if (status === 402) return "upstream_credits"; // sin créditos / sin facturación
  return "upstream";
}

function failure(label, failures) {
  for (const f of failures) console.error(`[ai] ${label} ${f.model} -> ${f.status}: ${f.body}`);
  const first = failures[0];
  const detail = failures.map((f) => `${f.model}: ${f.status || "network"} ${f.body}`.slice(0, 220)).join(" | ");
  return httpErr(502, upstreamCode(first.status), `${label} failed (${first.status || "network"})`, detail);
}

/** Chat con el modelo de código. Prueba cada modelo de CODER_MODEL hasta que uno responda. */
export async function chatUpstream(messages, { stream = false, maxTokens, temperature } = {}) {
  const key = coderKey();
  const headers = {
    "content-type": "application/json",
    "x-title": "TellAI",
    ...(key || !process.env.CODER_BASE_URL ? authHeader(key, "OpenRouter") : {}),
  };
  const failures = [];
  for (const model of CODER_MODELS()) {
    const res = await fetchRetry(`${coderBase()}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        stream,
        max_tokens: clamp(maxTokens, 1, 4096, 2048),
        temperature: clamp(temperature, 0, 2, 0.4),
      }),
    });
    if (res.ok) { res.model = model; return res; }
    failures.push({ model, status: res.status, body: (await res.text()).replace(/\s+/g, " ").slice(0, 300) });
  }
  throw failure("Code model", failures);
}

/** Respuesta completa (sin stream): { text, model }. */
export async function chatText(messages, opts) {
  const res = await chatUpstream(messages, opts);
  const data = await res.json();
  return { text: data.choices?.[0]?.message?.content ?? "", model: res.model };
}

const EXT = { webm: "webm", ogg: "ogg", mp4: "m4a", mpeg: "mp3", mp3: "mp3", wav: "wav", "x-wav": "wav", flac: "flac" };

/** Voz a texto con Whisper. */
export async function transcribe(bytes, mime = "audio/webm") {
  if (!bytes?.byteLength) throw httpErr(400, "bad_request", "Empty audio");
  if (bytes.byteLength > MAX_AUDIO) throw httpErr(413, "too_large", "Audio too large (max 4 MB)");
  const type = mime.split(";")[0] || "audio/webm";
  const format = EXT[type.split("/")[1]] || "webm";
  let res;

  if (sttBase()) {
    // API compatible con OpenAI: multipart/form-data
    const form = new FormData();
    form.append("file", new Blob([bytes], { type }), `audio.${format}`);
    form.append("model", STT_MODEL());
    form.append("response_format", "json");
    res = await fetchRetry(`${sttBase()}/audio/transcriptions`, {
      method: "POST",
      headers: sttKey() ? { authorization: `Bearer ${sttKey()}` } : {},
      body: form,
    });
  } else {
    // OpenRouter: JSON con el audio en base64 y su formato explícito
    res = await fetchRetry(`${OPENROUTER}/audio/transcriptions`, {
      method: "POST",
      headers: { ...authHeader(sttKey(), "OpenRouter"), "content-type": "application/json", "x-title": "TellAI" },
      body: JSON.stringify({ model: STT_MODEL(), input_audio: { data: Buffer.from(bytes).toString("base64"), format } }),
    });
  }
  if (!res.ok) throw failure("Speech model", [{ model: STT_MODEL(), status: res.status, body: (await res.text()).replace(/\s+/g, " ").slice(0, 300) }]);
  return ((await res.json()).text || "").trim();
}
