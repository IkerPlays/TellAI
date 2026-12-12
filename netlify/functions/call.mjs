// POST /api/call  (código / programas externos)  Authorization: Bearer tk_...
// Entradas: JSON { prompt?, messages?, audio_base64?, audio_mime? }  o  multipart (audio, prompt)
// Opciones (JSON): model (ver GET /api/models), stream (bool), max_tokens (1-16384), temperature (0-2)
// Multipart: campos prompt, audio, model
// system (JSON): instrucciones extra para esta llamada; si falta se usan las de la cuenta (Ajustes)
// Respuesta: { transcript: string|null, reply: string, model: string }
// Con stream:true: SSE en formato OpenAI (data: {choices:[{delta:{content}}]} ... data: [DONE]);
//   si había audio, el primer evento es "event: transcript" con { transcript }.
import { db } from "../lib/db.mjs";
import { handle, json, httpErr, readJson } from "../lib/http.mjs";
import { requireApiKey, rateLimit, touchKey } from "../lib/session.mjs";
import { cleanMessages, chatText, chatUpstream, transcribe, resolveModel } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") throw httpErr(405, "bad_request", "Use POST");
  const { uid, id } = await requireApiKey(req);
  rateLimit(`call:${id}`, 30);

  let system, prompt = "", messages = [], audio = null, mime = "audio/webm", opts = {}, stream = false;
  if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
    const form = await req.formData();
    prompt = String(form.get("prompt") || "");
    opts = { model: form.get("model") || undefined };
    const file = form.get("audio");
    if (file && typeof file !== "string") {
      audio = await file.arrayBuffer();
      mime = file.type || mime;
    }
  } else {
    const body = await readJson(req);
    prompt = typeof body.prompt === "string" ? body.prompt : "";
    system = typeof body.system === "string" ? body.system : undefined;
    messages = Array.isArray(body.messages) ? body.messages : [];
    stream = body.stream === true;
    opts = { model: body.model, maxTokens: body.max_tokens, temperature: body.temperature };
    if (body.audio_base64) {
      audio = Buffer.from(String(body.audio_base64), "base64");
      mime = body.audio_mime || mime;
    }
  }

  // Instrucciones: el campo `system` de la peticion; si no, las guardadas en la cuenta del dueño de la clave.
  opts.instructions = system ?? (await db.get(`userSettings/${uid}/instructions`).catch(() => ""));
  resolveModel(opts.model); // falla pronto (400) antes de gastar la transcripción
  let transcript = null;
  if (audio) {
    transcript = (await transcribe(audio, mime)).text;
    if (!transcript && !prompt && !messages.length) throw httpErr(422, "no_speech", "No speech detected in the audio");
    prompt = prompt ? `${prompt}\n\n${transcript}` : transcript;
  }
  const chat = [...messages];
  if (prompt) chat.push({ role: "user", content: prompt });
  if (!chat.length) throw httpErr(400, "bad_request", "Send prompt, messages or audio");

  const usage = touchKey(uid, id);

  if (stream) {
    const [upstream] = await Promise.all([chatUpstream(cleanMessages(chat), { ...opts, stream: true }), usage]);
    const enc = new TextEncoder();
    const head = new TransformStream({
      start(ctl) {
        if (transcript !== null) ctl.enqueue(enc.encode(`event: transcript\ndata: ${JSON.stringify({ transcript })}\n\n`));
      },
    });
    return new Response(upstream.body.pipeThrough(head), {
      headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no", "x-model": upstream.model },
    });
  }

  const [{ text: reply, model }] = await Promise.all([chatText(cleanMessages(chat), opts), usage]);
  return json({ transcript, reply, model });
});

export const config = { path: "/api/call" };
