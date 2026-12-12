// POST /api/chat  (solo web)  { messages: [{role, content}] }  -> stream SSE (formato OpenAI)
import { checkSameOrigin, cleanMessages, chatUpstream, handle, err } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") return err(405, "Usa POST");
  const denied = checkSameOrigin(req);
  if (denied) return denied;
  const { messages } = await req.json();
  const upstream = await chatUpstream(cleanMessages(messages), { stream: true });
  return new Response(upstream.body, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" },
  });
});

export const config = { path: "/api/chat" };
