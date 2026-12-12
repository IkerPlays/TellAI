// Puente compatible con la API de OpenAI: sirve para conectar SDKs y herramientas (Cursor, Continue, LangChain,
// el SDK oficial de OpenAI, el asistente de IA de Godot...) cambiando solo la base URL y la clave:
//   base_url = https://TU-SITIO/api/v1      api_key = tk_...
// Rutas: GET /models · POST /chat/completions (stream o no, con tools/function calling) · POST /audio/transcriptions · POST /audio/speech
import { json, httpErr } from "../lib/http.mjs";
import { requireApiKey, rateLimit, touchKey } from "../lib/session.mjs";
import { chatUpstream, transcribe, speech } from "../lib/ai.mjs";
import { publicModels } from "../lib/models.mjs";

const oaiError = (e) => {
  if (!e.status) console.error(e);
  const type = e.status === 401 ? "authentication_error" : e.status === 429 ? "rate_limit_error" : e.status >= 500 ? "api_error" : "invalid_request_error";
  return json({ error: { message: e.status ? e.message : "Internal error", type, code: e.code || "server", ...(e.detail ? { detail: e.detail } : {}) } }, e.status || 500);
};

// Acepta content como texto o como lista de partes ({type:"text", text}); ignora las partes que no son texto.
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p?.type === "text" && typeof p.text === "string").map((p) => p.text).join("\n") : "");

// Un agente (como el de Godot) manda muchos mensajes y resultados de herramientas largos: limites mas anchos que los del chat web.
const MAX_MESSAGES = 300;
const MAX_CHARS = 700_000;
const MAX_TOOLS = 64;
const MAX_TOOLS_JSON = 150_000;

/** Valida y normaliza los mensajes de OpenAI, conservando llamadas a funciones (assistant.tool_calls y role "tool"). */
export function parseMessages(raw) {
  const system = [];
  const out = [];
  let chars = 0;
  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    if (m.role === "system" || m.role === "developer") { const t = textOf(m.content); if (t) system.push(t); continue; }
    if (m.role === "user") { const t = textOf(m.content); chars += t.length; out.push({ role: "user", content: t }); continue; }
    if (m.role === "tool") {
      if (typeof m.tool_call_id !== "string" || !m.tool_call_id) throw httpErr(400, "bad_request", "tool message needs tool_call_id");
      const t = textOf(m.content); chars += t.length;
      out.push({ role: "tool", tool_call_id: m.tool_call_id.slice(0, 100), content: t });
      continue;
    }
    if (m.role === "assistant") {
      const msg = { role: "assistant", content: textOf(m.content) || null };
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
        msg.tool_calls = m.tool_calls.slice(0, 32).map((c) => {
          const fn = c?.function;
          if (typeof c?.id !== "string" || typeof fn?.name !== "string") throw httpErr(400, "bad_request", "invalid tool_calls");
          const args = typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments ?? {});
          chars += args.length;
          return { id: c.id.slice(0, 100), type: "function", function: { name: fn.name.slice(0, 64), arguments: args } };
        });
      } else if (!msg.content) continue;
      chars += (msg.content || "").length;
      out.push(msg);
    }
  }
  if (!out.length) throw httpErr(400, "bad_request", "No valid messages");
  if (out.length > MAX_MESSAGES) throw httpErr(413, "too_large", `Too many messages (max ${MAX_MESSAGES})`);
  if (chars > MAX_CHARS) throw httpErr(413, "too_large", "Conversation too long");
  return { system: system.join("\n\n"), messages: out };
}

/** Valida la definicion de herramientas; se reenvia tal cual al modelo. */
export function parseTools(tools, toolChoice) {
  if (tools === undefined || tools === null) return {};
  if (!Array.isArray(tools)) throw httpErr(400, "bad_request", "tools must be an array");
  if (!tools.length) return {};
  if (tools.length > MAX_TOOLS) throw httpErr(400, "bad_request", `Too many tools (max ${MAX_TOOLS})`);
  const clean = tools.map((t) => {
    const f = t?.function;
    if (t?.type !== "function" || typeof f?.name !== "string" || !/^[\w.-]{1,64}$/.test(f.name)) throw httpErr(400, "bad_request", "Each tool must be {type:'function', function:{name, description?, parameters?}}");
    return { type: "function", function: { name: f.name, ...(typeof f.description === "string" ? { description: f.description } : {}), parameters: f.parameters && typeof f.parameters === "object" ? f.parameters : { type: "object", properties: {} } } };
  });
  if (JSON.stringify(clean).length > MAX_TOOLS_JSON) throw httpErr(413, "too_large", "Tool definitions too large");
  let choice;
  if (["auto", "none", "required"].includes(toolChoice)) choice = toolChoice;
  else if (toolChoice?.type === "function" && typeof toolChoice.function?.name === "string") choice = { type: "function", function: { name: toolChoice.function.name } };
  return { tools: clean, toolChoice: choice };
}

/**
 * Respuesta no-stream servida con el modelo en stream: el cuerpo empieza enseguida y se manda un espacio cada pocos
 * segundos (el JSON admite espacios antes del valor) mientras se junta la respuesta. Asi una peticion larga de un agente
 * no choca con el tiempo maximo de la funcion. Los errores ANTES de empezar siguen dando su estado HTTP; los de despues
 * se devuelven como {"error": ...} dentro del mismo JSON.
 */
const DEADLINE_MS = Number(process.env.OAI_DEADLINE_MS) || 26000;
function assembleJson(upstream, model) {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(ctl) {
        const beat = setInterval(() => { try { ctl.enqueue(enc.encode(" ")); } catch {} }, 4000);
        let content = "", reasoning = "", finish = null, usage = null, created = Math.floor(Date.now() / 1000), cid = "chatcmpl-tellai";
        const calls = [];
        let late = false, stopT;
        try {
          const reader = upstream.body.getReader(), dec = new TextDecoder();
          let buf = "";
          // Netlify corta las funciones a ~30 s: antes de eso se responde con un JSON valido en lugar de dejar la conexion cortada.
          stopT = setTimeout(() => { late = true; reader.cancel().catch(() => {}); }, DEADLINE_MS);
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            const lines = buf.split("\n"); buf = lines.pop();
            for (const l of lines) {
              if (!l.startsWith("data:")) continue;
              const d = l.slice(5).trim();
              if (!d || d === "[DONE]") continue;
              let j; try { j = JSON.parse(d); } catch { continue; }
              if (j.error) throw httpErr(502, "upstream", String(j.error.message || "Upstream error"));
              cid = j.id || cid; created = j.created || created; if (j.usage) usage = j.usage;
              const ch = j.choices?.[0]; if (!ch) continue;
              if (ch.finish_reason) finish = ch.finish_reason;
              const dl = ch.delta || {};
              if (typeof dl.content === "string") content += dl.content;
              if (typeof dl.reasoning === "string") reasoning += dl.reasoning;
              for (const tc of dl.tool_calls || []) {
                const i = Number.isInteger(tc.index) ? tc.index : calls.length;
                const c = (calls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
                if (tc.id) c.id = tc.id;
                if (tc.function?.name) c.function.name += tc.function.name;
                if (typeof tc.function?.arguments === "string") c.function.arguments += tc.function.arguments;
              }
            }
          }
          clearTimeout(stopT);
          if (late) {
            clearInterval(beat);
            const m = "[TellAI] El modelo tardo mas de " + Math.round(DEADLINE_MS / 1000) + " s en responder (limite de la funcion). Prueba otra vez, usa un modelo mas rapido (por ejemplo ~recursive/flint-latest:free) o pide algo mas pequeno.";
            ctl.enqueue(enc.encode(JSON.stringify({ id: cid, object: "chat.completion", created, model, choices: [{ index: 0, message: { role: "assistant", content: (content ? content + "\n\n" : "") + m }, finish_reason: "stop" }] })));
            ctl.close(); return;
          }
          const real = calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${i}_${Math.random().toString(36).slice(2, 10)}` }));
          const message = { role: "assistant", content: content || (real.length ? null : ""), ...(real.length ? { tool_calls: real } : {}) };
          clearInterval(beat);
          ctl.enqueue(enc.encode(JSON.stringify({ id: cid, object: "chat.completion", created, model, choices: [{ index: 0, message, finish_reason: real.length ? "tool_calls" : finish || "stop" }], ...(usage ? { usage } : {}) })));
        } catch (e) {
          clearInterval(beat);
          clearTimeout(stopT);
          console.error("[openai] assemble", e?.message);
          ctl.enqueue(enc.encode(JSON.stringify({ error: { message: e?.status ? e.message : "Upstream stream failed", type: "api_error", code: e?.code || "upstream" } })));
        }
        ctl.close();
      },
    }),
    { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } },
  );
}

export default async (req) => {
  try {
    const { uid, id } = await requireApiKey(req);
    rateLimit(`oai:${id}`, 60);
    const path = new URL(req.url).pathname.replace(/^\/api\/v1/, "").replace(/\/+$/, "");

    if (path === "/models" && req.method === "GET") {
      await touchKey(uid, id);
      return json({ object: "list", data: publicModels().chat.map((m) => ({ id: m.id, object: "model", created: 0, owned_by: "tellai", context_length: m.context })) });
    }

    if (path === "/chat/completions" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { throw httpErr(400, "bad_request", "Invalid JSON body"); }
      if (!body || typeof body !== "object" || !Array.isArray(body.messages)) throw httpErr(400, "bad_request", "messages must be an array");
      const { system, messages } = parseMessages(body.messages);
      const { tools, toolChoice } = parseTools(body.tools, body.tool_choice);
      const stream = body.stream === true;
      const [upstream] = await Promise.all([
        // Con el mismo flujo para stream y no-stream: siempre se pide stream al modelo (ver assembleJson).
        chatUpstream(messages, { model: body.model, stream: true, maxTokens: body.max_tokens ?? body.max_completion_tokens, temperature: body.temperature, systemRaw: system || undefined, tools, toolChoice, reasoningEffort: body.reasoning_effort || (stream ? undefined : "low") }),
        touchKey(uid, id),
      ]);
      if (stream) return new Response(upstream.body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
      return assembleJson(upstream, upstream.model);
    }

    if (path === "/audio/transcriptions" && req.method === "POST") {
      let bytes, mime = "audio/webm", language;
      if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
        const form = await req.formData();
        const file = form.get("file");
        if (!file || typeof file === "string") throw httpErr(400, "bad_request", "Missing file field");
        bytes = await file.arrayBuffer(); mime = file.type || mime; language = form.get("language") || undefined;
      } else throw httpErr(400, "bad_request", "Use multipart/form-data with a file field");
      const [{ text }] = await Promise.all([transcribe(bytes, mime, { language: typeof language === "string" ? language : undefined }), touchKey(uid, id)]);
      return json({ text });
    }

    if (path === "/audio/speech" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { throw httpErr(400, "bad_request", "Invalid JSON body"); }
      const [res] = await Promise.all([speech(body?.input, { voice: body?.voice, speed: body?.speed }), touchKey(uid, id)]);
      return new Response(res.body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
    }

    throw httpErr(404, "not_found", "Unknown endpoint. Available: /models, /chat/completions, /audio/transcriptions, /audio/speech");
  } catch (e) {
    return oaiError(e);
  }
};

export const config = { path: "/api/v1/*" };
