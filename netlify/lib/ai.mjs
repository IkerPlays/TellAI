// Modelos por OpenRouter con una sola clave (OPENROUTER_API_KEY):
//   chat  -> modelos de lib/models.mjs (elegibles por petición)
//   voz a texto (Whisper-style) -> /audio/transcriptions
//   texto a voz -> /audio/speech
import { httpErr } from "./http.mjs";
import { defaultChatModel, isChatModel, sttModel, ttsModel } from "./models.mjs";

const OPENROUTER = "https://openrouter.ai/api/v1";

export const SYSTEM_PROMPT =
  "You are TellAI, an expert programming assistant. Always answer in the same language the user writes in. " +
  "Be concise and precise. Put code in fenced blocks with a language tag.";

// Netlify limita el cuerpo de una función a 6 MB (el base64 añade un 33 %): 4 MB de audio es el máximo seguro.
const MAX_AUDIO = 4 * 1024 * 1024;
const MAX_TTS_CHARS = 5000;
const MAX_CONTEXT_MESSAGES = 30;
const MAX_CHARS = 60_000;

function key() {
  const k = process.env.OPENROUTER_API_KEY;
  if (!k) throw httpErr(500, "server_config", "OPENROUTER_API_KEY is not configured");
  return k;
}
const headers = (extra = {}) => ({ authorization: `Bearer ${key()}`, "x-title": "TellAI", ...extra });

/** Valida el modelo pedido: solo los de la lista. Sin modelo -> el de por defecto. */
export function resolveModel(model) {
  if (model === undefined || model === null || model === "") return defaultChatModel();
  if (typeof model !== "string" || !isChatModel(model)) throw httpErr(400, "invalid_model", "Unknown model. See GET /api/models");
  return model;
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

/** fetch con un reintento ante 5xx o error de red. Un 429 NO se reintenta: es el límite diario de los modelos gratuitos. */
async function fetchRetry(url, init) {
  let res;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(url, init);
      if (res.status < 500) return res;
    } catch (e) {
      if (attempt === 1) return { ok: false, status: 0, text: async () => `unreachable: ${e.message}` };
    }
    if (attempt === 0) await sleep(600);
  }
  return res;
}

/** Traduce el fallo de OpenRouter a un código que la web sabe explicar. */
function upstreamCode(status, body) {
  if (status === 401 || status === 403) return "upstream_auth"; // clave inválida
  if (status === 402) return "upstream_credits"; // sin saldo
  if (status === 429) return "upstream_rate"; // límite de peticiones (los :free tienen 50/día en total)
  if (status === 404 && /data policy|privacy/i.test(body)) return "upstream_policy"; // ajustes de privacidad
  return "upstream";
}

async function failure(label, model, res) {
  const body = String(await res.text()).replace(/\s+/g, " ").slice(0, 300);
  console.error(`[ai] ${label} ${model} -> ${res.status}: ${body}`);
  return httpErr(502, upstreamCode(res.status, body), `${label} failed (${res.status || "network"})`, `${model}: ${res.status || "network"} ${body}`.slice(0, 260));
}

/** Chat con el modelo elegido (con stream devuelve la Response de OpenRouter). */
export async function chatUpstream(messages, { model, stream = false, maxTokens, temperature } = {}) {
  const id = resolveModel(model);
  const res = await fetchRetry(`${OPENROUTER}/chat/completions`, {
    method: "POST",
    headers: headers({ "content-type": "application/json" }),
    body: JSON.stringify({
      model: id,
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      stream,
      // Los modelos de razonamiento gastan parte de este límite pensando: se deja margen.
      max_tokens: clamp(maxTokens, 1, 16384, 4096),
      temperature: clamp(temperature, 0, 2, 0.4),
    }),
  });
  if (!res.ok) throw await failure("Chat model", id, res);
  res.model = id;
  return res;
}

/** Respuesta completa (sin stream): { text, model }. */
export async function chatText(messages, opts) {
  const res = await chatUpstream(messages, opts);
  const data = await res.json();
  return { text: data.choices?.[0]?.message?.content ?? "", model: res.model };
}

const EXT = { webm: "webm", ogg: "ogg", mp4: "m4a", mpeg: "mp3", mp3: "mp3", wav: "wav", "x-wav": "wav", flac: "flac" };

/** Voz a texto: JSON con el audio en base64 y su formato explícito. */
export async function transcribe(bytes, mime = "audio/webm") {
  if (!bytes?.byteLength) throw httpErr(400, "bad_request", "Empty audio");
  if (bytes.byteLength > MAX_AUDIO) throw httpErr(413, "too_large", "Audio too large (max 4 MB)");
  const type = mime.split(";")[0] || "audio/webm";
  const model = sttModel();
  const res = await fetchRetry(`${OPENROUTER}/audio/transcriptions`, {
    method: "POST",
    headers: headers({ "content-type": "application/json" }),
    body: JSON.stringify({ model, input_audio: { data: Buffer.from(bytes).toString("base64"), format: EXT[type.split("/")[1]] || "webm" } }),
  });
  if (!res.ok) throw await failure("Speech-to-text", model, res);
  return ((await res.json()).text || "").trim();
}

/** Texto a voz: devuelve la Response de OpenRouter, cuyo cuerpo es audio MP3 en stream. */
export async function speech(text, { voice, speed } = {}) {
  text = String(text || "").trim();
  if (!text) throw httpErr(400, "bad_request", "Empty text");
  if (text.length > MAX_TTS_CHARS) throw httpErr(413, "too_large", `Text too long (max ${MAX_TTS_CHARS} characters)`);
  const model = ttsModel();
  const body = { model, input: text, response_format: "mp3" };
  if (typeof voice === "string" && voice.trim()) body.voice = voice.trim().slice(0, 100); // sin voz: la de por defecto del modelo
  if (speed !== undefined && speed !== null && speed !== "") body.speed = clamp(speed, 0.5, 2, 1);
  const res = await fetchRetry(`${OPENROUTER}/audio/speech`, {
    method: "POST",
    headers: headers({ "content-type": "application/json" }),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await failure("Text-to-speech", model, res);
  return res;
}
