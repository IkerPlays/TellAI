// Modelos disponibles (todos gratuitos en OpenRouter: precio 0 de entrada y de salida).
// Son los únicos que se pueden elegir desde la web y desde la API, para que nadie pueda gastar tu
// clave en modelos de pago. Para añadir uno: una línea en CHAT_MODELS.
//   ctx: contexto en miles de tokens · reasoning: piensa antes de responder · vision: acepta imágenes
export const CHAT_MODELS = [
  { id: "meta/muse-ember-1.1:free", name: "Meta Muse Ember 1.1", ctx: 1048, vision: true, audio: true },
  { id: "~recursive/flint-latest:free", name: "Recursive Flint (latest)", ctx: 262, reasoning: true },
  { id: "recursive/flint-v1.1:free", name: "Recursive Flint 1.1", ctx: 262, reasoning: true },
  { id: "nvidia/nemotron-3-ultra-550b-a55b:free", name: "NVIDIA Nemotron 3 Ultra 550B", ctx: 1000, reasoning: true },
  { id: "nvidia/nemotron-3.5-super-vl:free", name: "NVIDIA Nemotron 3.5 Super VL", ctx: 1000, reasoning: true, vision: true },
  { id: "nvidia/nemotron-3.5-lightning:free", name: "NVIDIA Nemotron 3.5 Lightning", ctx: 1000, reasoning: true },
  { id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", name: "NVIDIA Nemotron 3 Nano Omni", ctx: 256, reasoning: true, vision: true, audio: true },
  { id: "google/gemma-4-31b-it:free", name: "Google Gemma 4 31B", ctx: 262, reasoning: true, vision: true },
  { id: "google/gemma-4-26b-a4b-it:free", name: "Google Gemma 4 26B A4B", ctx: 262, reasoning: true, vision: true },
  { id: "liquid/lfm-3-1.7b:free", name: "Liquid LFM 3 1.7B", ctx: 262, reasoning: true },
  { id: "openrouter/free", name: "OpenRouter Auto (free)", ctx: 200, reasoning: true, vision: true },
];

export const isChatModel = (id) => CHAT_MODELS.some((m) => m.id === id);

/** Modelo por defecto: DEFAULT_CHAT_MODEL si es uno de la lista; si no, el primero. */
export const defaultChatModel = () =>
  isChatModel(process.env.DEFAULT_CHAT_MODEL) ? process.env.DEFAULT_CHAT_MODEL : CHAT_MODELS[0].id;

// Voz a texto. El único modelo dedicado gratuito (fish transcribe) falló en la práctica, así que el principal
// es un modelo multimodal gratuito que entiende audio (se le pide la transcripción) y fish queda de respaldo.
// STT_MODEL cambia el principal: si es un modelo de chat con audio de la lista se usa por chat; si no, por el endpoint de transcripción.
// Motor de voz a texto del servidor. Con GROQ_API_KEY se usa Whisper (codigo abierto) alojado en Groq, que tiene plan
// gratuito. Sin ella, la cadena de OpenRouter de abajo; y la web, si no hay motor en el servidor, transcribe con
// Whisper dentro del propio navegador (sin clave, sin coste).
export const GROQ_STT_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"];
export const sttEngine = () => (process.env.GROQ_API_KEY ? "groq" : "openrouter");
export const STT_DEDICATED = "fish-audio/transcribe-2-pro:free";
export const sttAudioChat = () => CHAT_MODELS.filter((m) => m.audio).map((m) => m.id);
export const sttModel = () => process.env.STT_MODEL || sttAudioChat()[0];
export const sttFallbacks = () => [...sttAudioChat(), STT_DEDICATED].filter((m) => m !== sttModel());
export const ttsModel = () => process.env.TTS_MODEL || "fish-audio/s3-pro:free";

/** Lo que ven la web y la API en GET /api/models. */
export const publicModels = () => ({
  chat: CHAT_MODELS.map((m) => ({
    id: m.id, name: m.name, context: m.ctx * 1000, reasoning: Boolean(m.reasoning), vision: Boolean(m.vision), audio: Boolean(m.audio),
    default: m.id === defaultChatModel(),
  })),
  default: defaultChatModel(),
  stt: sttEngine() === "groq" ? `groq/${GROQ_STT_MODELS[0]}` : sttModel(),
  stt_engine: sttEngine(),
  stt_fallbacks: sttFallbacks(),
  tts: ttsModel(),
});
