// Whisper (OpenAI, codigo abierto) ejecutandose en el navegador con Transformers.js + ONNX Runtime (WASM).
// Gratis, sin clave y sin enviar el audio a ningun servidor. El tiempo de ejecucion va incluido en /vendor/whisper;
// solo los pesos del modelo se descargan una vez desde huggingface.co y quedan en la cache del navegador.
import { pipeline, env } from "./vendor/whisper/transformers.min.js";

const MODEL = "onnx-community/whisper-base";
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL("./vendor/whisper/", self.location.href).href;
env.backends.onnx.wasm.numThreads = 1; // sin aislamiento entre origenes no hay SharedArrayBuffer

let asr = null;
const post = (m) => self.postMessage(m);

async function load() {
  if (asr) return asr;
  const files = new Map(); // progreso agregado de todos los ficheros del modelo
  asr = pipeline("automatic-speech-recognition", MODEL, {
    dtype: "q8",
    device: "wasm",
    progress_callback: (p) => {
      if (p.status === "progress" && p.total) {
        files.set(p.file, { loaded: p.loaded, total: p.total });
        let l = 0, t = 0;
        for (const f of files.values()) { l += f.loaded; t += f.total; }
        post({ type: "progress", loaded: l, total: t });
      }
    },
  }).catch((e) => { asr = null; throw e; });
  return asr;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") { await load(); return post({ type: "ready" }); }
    if (data.type === "transcribe") {
      const model = await load();
      post({ type: "ready" });
      const out = await model(data.audio, {
        language: data.language || null, // null = detectarlo
        task: "transcribe",
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false,
      });
      return post({ type: "result", id: data.id, text: String(out.text || "").trim() });
    }
  } catch (e) {
    post({ type: "error", id: data.id, message: String(e?.message || e) });
  }
};
