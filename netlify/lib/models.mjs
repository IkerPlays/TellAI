// Modelos disponibles. Son los únicos que se pueden elegir desde la web y desde la API, para que nadie
// pueda gastar tu clave de OpenRouter en modelos de pago. Para añadir uno: una línea en CHAT_MODELS.
export const CHAT_MODELS = [
  { id: "meta/muse-ember-1.1:free", name: "Meta Muse Ember 1.1" },
  { id: "~recursive/flint-latest:free", name: "Recursive Flint (latest)" },
  { id: "nvidia/nemotron-3-ultra-550b-a55b:free", name: "NVIDIA Nemotron 3 Ultra 550B", reasoning: true },
];

export const isChatModel = (id) => CHAT_MODELS.some((m) => m.id === id);

/** Modelo por defecto: DEFAULT_CHAT_MODEL si es uno de la lista; si no, el primero. */
export const defaultChatModel = () =>
  isChatModel(process.env.DEFAULT_CHAT_MODEL) ? process.env.DEFAULT_CHAT_MODEL : CHAT_MODELS[0].id;

export const sttModel = () => process.env.STT_MODEL || "fish-audio/transcribe-2-pro:free";
export const ttsModel = () => process.env.TTS_MODEL || "fish-audio/s3-pro:free";

/** Lo que ven la web y la API en GET /api/models. */
export const publicModels = () => ({
  chat: CHAT_MODELS.map((m) => ({ id: m.id, name: m.name, reasoning: Boolean(m.reasoning), default: m.id === defaultChatModel() })),
  default: defaultChatModel(),
  stt: sttModel(),
  tts: ttsModel(),
});
