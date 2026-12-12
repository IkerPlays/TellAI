const log = document.getElementById("log");
const form = document.getElementById("form");
const input = document.getElementById("input");
const micBtn = document.getElementById("mic");
const sendBtn = document.getElementById("send");

let history = [];
let busy = false;

// --- UI ---------------------------------------------------------------
function render(el, text) {
  // Bloques ```código``` como <pre><code>; el resto como texto (sin HTML inyectable).
  el.textContent = "";
  text.split(/(```[\s\S]*?(?:```|$))/g).forEach((part) => {
    if (part.startsWith("```")) {
      const code = part.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
      const pre = document.createElement("pre");
      const c = document.createElement("code");
      c.textContent = code;
      pre.appendChild(c);
      el.appendChild(pre);
    } else if (part) {
      el.appendChild(document.createTextNode(part));
    }
  });
}

function addMsg(role, text = "") {
  log.querySelector(".hint")?.remove();
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  render(el, text);
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

function setBusy(v) {
  busy = v;
  sendBtn.disabled = v;
  micBtn.disabled = v && !recorder;
}

// --- Chat (streaming SSE) ---------------------------------------------
async function send(text) {
  if (!text.trim() || busy) return;
  setBusy(true);
  history.push({ role: "user", content: text });
  addMsg("user", text);
  const botEl = addMsg("assistant", "…");
  let reply = "";
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: history }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          reply += JSON.parse(data).choices?.[0]?.delta?.content || "";
          render(botEl, reply);
          log.scrollTop = log.scrollHeight;
        } catch {}
      }
    }
    history.push({ role: "assistant", content: reply });
  } catch (e) {
    render(botEl, `⚠️ ${e.message}`);
    history.pop(); // quita el mensaje de usuario fallido para poder reintentar
  } finally {
    setBusy(false);
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value;
  input.value = "";
  input.style.height = "auto";
  send(text);
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
});
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 160) + "px";
});
document.getElementById("new").addEventListener("click", () => {
  if (busy) return;
  history = [];
  log.innerHTML = '<p class="hint">Escribe o pulsa 🎤 para hablar.</p>';
});

// --- Voz: graba -> /api/transcribe -> rellena el cuadro de texto --------
let recorder = null;
let chunks = [];

micBtn.addEventListener("click", async () => {
  if (recorder) { recorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream);
    chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      micBtn.classList.remove("rec");
      const blob = new Blob(chunks, { type: recorder.mimeType });
      recorder = null;
      input.placeholder = "Transcribiendo…";
      micBtn.disabled = true;
      try {
        const res = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": blob.type }, body: blob });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
        input.value = (input.value + " " + data.text).trim();
        input.focus();
      } catch (e) {
        addMsg("assistant", `⚠️ ${e.message}`);
      } finally {
        input.placeholder = "Escribe un mensaje…";
        micBtn.disabled = false;
      }
    };
    recorder.start();
    micBtn.classList.add("rec");
  } catch {
    addMsg("assistant", "⚠️ No pude acceder al micrófono (revisa los permisos del navegador).");
  }
});
