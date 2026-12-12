// Modelos por OpenRouter con una sola clave (OPENROUTER_API_KEY):
//   chat  -> modelos de lib/models.mjs (elegibles por petición)
//   voz a texto (Whisper-style) -> /audio/transcriptions
//   texto a voz -> /audio/speech
import { httpErr } from "./http.mjs";
import { defaultChatModel, isChatModel, sttModel, sttFallbacks, sttAudioChat, ttsModel, sttEngine, GROQ_STT_MODELS } from "./models.mjs";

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

/** Prompt del sistema + instrucciones personalizadas del usuario (si las hay). */
export function systemPrompt(instructions) {
  const extra = typeof instructions === "string" ? instructions.trim().slice(0, 1500) : "";
  return extra ? `${SYSTEM_PROMPT}\n\nThe user's custom instructions (follow them unless they conflict with safety):\n${extra}` : SYSTEM_PROMPT;
}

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
async function fetchRetry(url, init, { retries = 1, timeout } = {}) {
  let res;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      res = await fetch(url, timeout ? { ...init, signal: AbortSignal.timeout(timeout) } : init);
      if (res.status < 500) return res;
    } catch (e) {
      if (attempt === retries) return { ok: false, status: 0, text: async () => `unreachable: ${e.message}` };
    }
    if (attempt < retries) await sleep(600);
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

async function failure(label, model, res, provider = "openrouter") {
  const body = String(await res.text()).replace(/\s+/g, " ").slice(0, 300);
  console.error(`[ai] ${label} ${model} -> ${res.status}: ${body}`);
  return Object.assign(httpErr(502, upstreamCode(res.status, body), `${label} failed (${res.status || "network"})`, `${model}: ${res.status || "network"} ${body}`.slice(0, 260)), { provider });
}

/** Chat con el modelo elegido (con stream devuelve la Response de OpenRouter). */
// Opciones extra (puente OpenAI): systemRaw = prompt del sistema del cliente tal cual (sin el de TellAI);
// tools/toolChoice = llamadas a funciones, que se reenvian al modelo.
export async function chatUpstream(messages, { model, stream = false, maxTokens, temperature, instructions, systemRaw, tools, toolChoice, reasoningEffort } = {}) {
  const id = resolveModel(model);
  const res = await fetchRetry(`${OPENROUTER}/chat/completions`, {
    method: "POST",
    headers: headers({ "content-type": "application/json" }),
    body: JSON.stringify({
      model: id,
      messages: [{ role: "system", content: typeof systemRaw === "string" && systemRaw ? systemRaw : systemPrompt(instructions) }, ...messages],
      stream,
      // Los modelos de razonamiento gastan parte de este límite pensando: se deja margen.
      max_tokens: clamp(maxTokens, 1, 16384, tools ? 8192 : 4096),
      temperature: clamp(temperature, 0, 2, 0.4),
      ...(tools ? { tools, tool_choice: toolChoice ?? "auto" } : {}),
      ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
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

const EXT = { webm: "webm", ogg: "ogg", mp4: "m4a", m4a: "m4a", mpeg: "mp3", mp3: "mp3", wav: "wav", "x-wav": "wav", wave: "wav", flac: "flac", aac: "aac" };
const audioFormat = (mime) => EXT[String(mime).split(";")[0].split("/")[1]] || "webm";

// Cada intento de voz a texto: sin reintento y con tiempo máximo, para poder probar varios modelos dentro del límite de la función.
const STT_OPTS = { retries: 0, timeout: 8000 };
const STT_BUDGET_MS = 24_000; // no empezar otro intento si ya se gastó este tiempo

/** Una transcripción con el endpoint dedicado de OpenRouter. */
async function sttDedicated(model, b64, format, language) {
  const res = await fetchRetry(`${OPENROUTER}/audio/transcriptions`, {
    method: "POST",
    headers: headers({ "content-type": "application/json" }),
    body: JSON.stringify({ model, input_audio: { data: b64, format }, ...(language ? { language } : {}) }),
  }, STT_OPTS);
  if (!res.ok) throw await failure("Speech-to-text", model, res);
  const data = await res.json().catch(() => ({}));
  return String(data.text ?? data.transcript ?? "").trim();
}

/** Whisper (codigo abierto) en Groq: API compatible con OpenAI, con plan gratuito sin tarjeta. Requiere GROQ_API_KEY. */
async function sttGroq(model, bytes, format, language) {
  const form = new FormData();
  form.set("file", new Blob([bytes], { type: "application/octet-stream" }), `audio.${format}`);
  form.set("model", model);
  form.set("response_format", "json");
  form.set("temperature", "0");
  if (language) form.set("language", language);
  const res = await fetchRetry("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: form,
  }, { retries: 0, timeout: 20000 });
  if (!res.ok) throw await failure("Speech-to-text (Groq)", model, res, "groq");
  return String((await res.json().catch(() => ({}))).text ?? "").trim();
}

/** Alternativa: un modelo de chat gratuito que acepta audio, al que se le pide solo la transcripción. */
async function sttViaChat(model, b64, format, language) {
  const res = await fetchRetry(`${OPENROUTER}/chat/completions`, {
    method: "POST",
    headers: headers({ "content-type": "application/json" }),
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      temperature: 0,
      reasoning: { effort: "low" }, // transcribir no necesita pensar: respuesta mas rapida
      messages: [
        { role: "system", content: "You are a speech-to-text engine. Output ONLY the verbatim transcript of the audio, in the language spoken, with natural punctuation. No comments, no quotes, no translation. If there is no speech, output nothing." + (language ? ` The speaker most likely speaks the language with ISO code "${language}".` : "") },
        { role: "user", content: [{ type: "text", text: "Transcribe this audio." }, { type: "input_audio", input_audio: { data: b64, format } }] },
      ],
    }),
  }, { retries: 0, timeout: 15000 });
  if (!res.ok) throw await failure("Speech-to-text (chat)", model, res);
  const data = await res.json().catch(() => ({}));
  return String(data.choices?.[0]?.message?.content ?? "").trim();
}

/**
 * Voz a texto. Prueba el modelo dedicado y, si falla, los modelos de chat con audio.
 * Devuelve { text, model }. Texto vacío = no se detectó voz (lo decide el llamador).
 * Los errores de clave o de créditos se devuelven al instante (otro modelo no los arreglaría).
 */
export async function transcribe(bytes, mime = "audio/webm", { language } = {}) {
  if (!bytes?.byteLength) throw httpErr(400, "bad_request", "Empty audio");
  if (bytes.byteLength > MAX_AUDIO) throw httpErr(413, "too_large", "Audio too large (max 4 MB)");
  const b64 = Buffer.from(bytes).toString("base64");
  const format = audioFormat(mime);
  const lang = typeof language === "string" && /^[a-z]{2}$/i.test(language) ? language.toLowerCase() : undefined;
  const run = (m) => (sttAudioChat().includes(m) ? () => sttViaChat(m, b64, format, lang) : () => sttDedicated(m, b64, format, lang));
  const groq = sttEngine() === "groq" ? GROQ_STT_MODELS.map((m) => [`groq/${m}`, () => sttGroq(m, bytes, format, lang)]) : [];
  const attempts = [...groq, ...[sttModel(), ...sttFallbacks()].map((m) => [m, run(m)])];
  let first, empty = false;
  const t0 = Date.now();
  for (const [model, run] of attempts) {
    if (first && Date.now() - t0 > STT_BUDGET_MS) break;
    try {
      const text = await run();
      if (text) return { text, model };
      empty = true; // sin texto: puede ser silencio o un formato que ese modelo no entiende; se prueba el siguiente
    } catch (e) {
      first ??= e;
      // Un fallo de clave/saldo de OpenRouter no se arregla probando otro modelo suyo; los de Groq si dejan seguir con la cadena.
      if ((e.provider !== "groq" && ["upstream_auth", "upstream_credits"].includes(e.code)) || e.status === 413) throw e;
    }
  }
  if (empty) return { text: "", model: attempts[0][0] };
  throw first;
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
