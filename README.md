# TellAI

Web + API sobre Netlify (`tellai-web.netlify.app`).

| Función | Modelo | Vía |
|---|---|---|
| Código / chat | `Qwen/Qwen3-Coder-30B-A3B-Instruct` | Hugging Face Inference Providers |
| Voz a texto | Whisper (`openai/whisper-large-v3-turbo`) | Hugging Face Inference Providers |

Un solo secreto (`HF_TOKEN`) cubre los dos modelos. Los modelos no corren en Netlify (30B no cabe en una función); se llaman por API.

## Configuración en Netlify

Site settings → Environment variables:

- `HF_TOKEN`: token de https://huggingface.co/settings/tokens (permiso *Make calls to Inference Providers*)
- `TELLAI_API_KEYS`: claves para `/api/call`, separadas por coma (inventa las tuyas, p. ej. `openssl rand -hex 24`)
- Opcionales: `CODER_MODEL`, `STT_MODEL`

## Web

Chat con streaming y botón 🎤 (graba, transcribe con Whisper y pone el texto en la caja). Endpoints internos `/api/chat` y `/api/transcribe`: solo aceptan peticiones del mismo origen.

## API para código: `POST /api/call`

Cabecera `Authorization: Bearer <clave>`.

```bash
# Texto
curl https://tellai-web.netlify.app/api/call \
  -H "Authorization: Bearer $TELLAI_KEY" -H "Content-Type: application/json" \
  -d '{"prompt":"Escribe un fizzbuzz en Python"}'

# Audio (se transcribe y la transcripción se usa como prompt)
curl https://tellai-web.netlify.app/api/call \
  -H "Authorization: Bearer $TELLAI_KEY" \
  -F audio=@pregunta.wav
```

También acepta `messages` (historial `[{role, content}]`) y `audio_base64` + `audio_mime` en JSON.

Respuesta: `{ "transcript": "..." | null, "reply": "...", "model": "..." }`

Límites: audio ≤ 10 MB, 40 mensajes, ~60k caracteres.
