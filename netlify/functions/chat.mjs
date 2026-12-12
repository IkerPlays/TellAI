// POST /api/chat (web, con sesión)  { chatId?, message }  ->  stream SSE; cabecera x-chat-id
// El historial vive en Firebase: se carga, se envía a Qwen3-Coder y se guarda al terminar el stream.
import { db } from "../lib/db.mjs";
import { handle, readJson, httpErr, CHAT_ID } from "../lib/http.mjs";
import { requireSameOrigin, requireUser, rateLimit, randomId } from "../lib/session.mjs";
import { chatUpstream, cleanMessages } from "../lib/ai.mjs";

const MAX_STORED = 400;
const MAX_MESSAGE = 20_000;

export default handle(async (req) => {
  if (req.method !== "POST") throw httpErr(405, "bad_request", "Use POST");
  requireSameOrigin(req);
  const { uid } = await requireUser(req);
  rateLimit(`chat:${uid}`, 20);

  const body = await readJson(req);
  const regenerate = body.regenerate === true;
  const text = typeof body.message === "string" ? body.message.trim() : "";
  if (!text && !regenerate) throw httpErr(400, "bad_request", "Empty message");
  if (regenerate && !body.chatId) throw httpErr(400, "bad_request", "regenerate needs chatId");
  if (text.length > MAX_MESSAGE) throw httpErr(413, "too_large", "Message too long");

  let id = body.chatId;
  let history = [];
  let title;
  if (id) {
    if (!CHAT_ID.test(id)) throw httpErr(400, "bad_request", "Invalid chat id");
    const [meta, msgs] = await Promise.all([db.get(`chatIndex/${uid}/${id}`), db.get(`chatData/${uid}/${id}`)]);
    if (!meta) throw httpErr(404, "not_found", "Chat not found");
    history = msgs || [];
    title = meta.title;
    if (history.length >= MAX_STORED) throw httpErr(400, "chat_full", "Chat is full, start a new one");
  } else {
    id = randomId(9);
    title = text.replace(/\s+/g, " ").slice(0, 60);
  }

  let stored;
  if (regenerate) {
    stored = [...history];
    if (stored.at(-1)?.role === "assistant") stored.pop();
    if (stored.at(-1)?.role !== "user") throw httpErr(400, "bad_request", "Nothing to regenerate");
  } else {
    stored = [...history, { role: "user", content: text }];
  }
  const upstream = await chatUpstream(cleanMessages(stored), { stream: true });

  const save = (msgs) =>
    db.update({
      [`chatData/${uid}/${id}`]: msgs,
      [`chatIndex/${uid}/${id}`]: { title, updatedAt: Date.now() },
    });
  const savedUser = save(stored).catch(() => {}); // no bloquea el stream

  let reply = "";
  let buf = "";
  const dec = new TextDecoder();
  const tap = new TransformStream({
    transform(chunk, ctl) {
      ctl.enqueue(chunk);
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const l of lines) {
        if (!l.startsWith("data:")) continue;
        const d = l.slice(5).trim();
        if (d === "[DONE]") continue;
        try { reply += JSON.parse(d).choices?.[0]?.delta?.content || ""; } catch {}
      }
    },
    async flush() {
      await savedUser;
      if (reply) await save([...stored, { role: "assistant", content: reply }]);
    },
  });

  return new Response(upstream.body.pipeThrough(tap), {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-chat-id": id },
  });
});

export const config = { path: "/api/chat" };
