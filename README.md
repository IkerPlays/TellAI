# TellAI

Chat de programación con voz, en web y por API. Desplegado en Netlify (`tellai-web.netlify.app`).

| Función | Modelo | Vía |
|---|---|---|
| Chat / código (a elegir) | 11 modelos gratuitos (tabla abajo) | OpenRouter |
| Voz a texto | **Whisper** (OpenAI, código abierto): en el navegador sin clave, o en Groq con `GROQ_API_KEY` | navegador / Groq |
| Texto a voz | `fish-audio/s3-pro:free` | OpenRouter |
| Cuentas, claves API, chats, ajustes | Firebase Realtime Database | REST con cuenta de servicio |

Los modelos no corren en Netlify: se llaman por API. La lista de modelos permitidos está en `netlify/lib/models.mjs` (una línea por modelo); cualquier otro se rechaza con `invalid_model`, así nadie puede gastar tu clave en modelos de pago.

## Funciones

- Cuentas con correo y contraseña (scrypt) o con Google; sesión en cookie HttpOnly de 30 días.
- Chat con streaming, historial guardado por usuario, buscar, renombrar, borrar, exportar a Markdown, regenerar respuestas y copiar mensajes.
- Respuestas con Markdown completo: negrita, cursiva, tachado, títulos, listas (anidadas y de tareas), citas, tablas con alineación, enlaces y bloques de código con botón de copiar.
- Tema automático, oscuro o claro (botón en la barra lateral), resaltado de sintaxis en los bloques de código, pantalla de inicio con sugerencias y atajos: `Ctrl/Cmd+K` chat nuevo, `/` enfocar la caja.
- Ajustes: instrucciones personalizadas que se añaden a todos tus chats y a las llamadas de API hechas con tus claves.
- Selector de modelo en la cabecera del chat (se recuerda y se guarda por chat).
- Botón de altavoz en cada respuesta: la lee en voz alta (texto a voz).
- Botón de micrófono: graba (máx. 2 min), convierte el audio a WAV 16 kHz en el navegador, transcribe y escribe el texto en la caja.
- Crear y revocar API keys desde la web (hasta 10 por usuario), con contador de uso.
- Interfaz en 6 idiomas: es, en, fr, de, pt, it (detecta el del navegador).
- Tema claro y oscuro automático, responsive.

## Configuración

### 1. Firebase Realtime Database

1. Crea un proyecto en Firebase y activa **Realtime Database**.
2. Publica las reglas de `database.rules.json`, en la consola (pestaña **Reglas**, pegar y *Publicar*) o con la CLI: `npx firebase-tools login` y `npx firebase-tools deploy --only database` (`firebase.json` y `.firebaserc` ya apuntan al proyecto).
3. Project settings, Service accounts, **Generate new private key**. Del JSON necesitas `client_email` y `private_key`.

### 2. Variables de entorno en Netlify

Site settings, Environment variables:

| Variable | Valor |
|---|---|
| `OPENROUTER_API_KEY` | Clave de https://openrouter.ai/settings/keys (sirve para chat, voz a texto y texto a voz) |
| `FIREBASE_DB_URL` | URL de la base, p. ej. `https://TU-PROYECTO-default-rtdb.firebaseio.com` |
| `FIREBASE_CLIENT_EMAIL` | `client_email` de la cuenta de servicio |
| `FIREBASE_PRIVATE_KEY` | `private_key` completa (con los `\n`) |
| `FIREBASE_PROJECT_ID` | Opcional: por defecto se toma del correo de la cuenta de servicio |
| `GROQ_API_KEY` | Opcional: Whisper en el servidor con Groq (ver *Voz a texto*) |
| `DEFAULT_CHAT_MODEL`, `STT_MODEL`, `TTS_MODEL` | Opcionales (ver *Modelos*) |

(Alternativa: una sola variable `FIREBASE_SERVICE_ACCOUNT` con el JSON entero. Netlify limita el total de variables a 4 KB, por eso se recomiendan las dos separadas.)

### 3. Inicio de sesión con Google (Firebase Authentication)

1. Firebase Console, **Authentication**, *Get started*, pestaña **Sign-in method**, activa el proveedor **Google** (elige un correo de soporte).
2. Authentication, **Settings**, *Authorized domains*: añade `tellai-web.netlify.app` (y cualquier otro dominio que uses).
3. Nada más: no hay secretos de OAuth. El navegador usa el SDK de Firebase (`public/firebase-config.js`, configuración web pública) para abrir el popup de Google y envía el ID token a `POST /api/auth/google`. El servidor verifica la firma RS256 con los certificados públicos de Google, comprueba `aud`, `iss`, `exp`, proveedor `google.com` y correo verificado, y emite la sesión de TellAI.

Si alguien entra con Google con un correo que ya tenía una cuenta de contraseña, la cuenta se vincula a Google, se elimina su contraseña y se revocan sus sesiones y API keys. Así quien registró ese correo antes (sin verificarlo) no conserva acceso.

### 4. Desplegar

Conecta el repo a Netlify; `netlify.toml` ya define `public/` y `netlify/functions/`.

## Modelos

Todo pasa por **OpenRouter** con una sola clave (`OPENROUTER_API_KEY`):

| Uso | Endpoint | Modelo |
|---|---|---|
| Chat | `POST /api/v1/chat/completions` | el elegido de la lista (por defecto el primero) |
| Voz a texto | ver *Voz a texto* abajo | Whisper |
| Texto a voz | `POST /api/v1/audio/speech` (MP3) | `fish-audio/s3-pro:free` |

Modelos de chat (todos con precio 0 de entrada y salida en el catálogo de OpenRouter; los de la lista se pueden ver en `GET /api/models`):

| Modelo | Contexto | Notas |
|---|---|---|
| `meta/muse-ember-1.1:free` | 1M | visión, audio (por defecto) |
| `~recursive/flint-latest:free`, `recursive/flint-v1.1:free` | 262k | razonamiento |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | 1M | razonamiento |
| `nvidia/nemotron-3.5-super-vl:free` | 1M | razonamiento, visión |
| `nvidia/nemotron-3.5-lightning:free` | 1M | razonamiento, rápido |
| `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | 256k | razonamiento, visión, audio |
| `google/gemma-4-31b-it:free`, `google/gemma-4-26b-a4b-it:free` | 262k | razonamiento, visión |
| `liquid/lfm-3-1.7b:free` | 262k | muy pequeño y rápido |
| `openrouter/free` | 200k | automático: OpenRouter elige un modelo gratuito disponible |

### Voz a texto (Whisper, código abierto y gratis)

Los modelos de transcripción de OpenRouter son de pago (el único gratuito, `fish-audio/transcribe-2-pro:free`, no funcionó), así que la voz va por **Whisper**:

- **En el navegador (por defecto, sin clave ni coste):** `onnx-community/whisper-base` ejecutado con Transformers.js y ONNX Runtime (WASM) en un Web Worker. El audio no sale del dispositivo. El tiempo de ejecución va incluido en `public/vendor/whisper/` (licencia Apache-2.0 / MIT); los pesos (~80 MB) se descargan de huggingface.co la primera vez (mientras grabas) y quedan en la caché del navegador. Usa el idioma de la interfaz para transcribir.
- **En el servidor, con Groq (opcional, rápido):** si defines `GROQ_API_KEY` (clave gratuita, sin tarjeta, en https://console.groq.com/keys), `/api/transcribe`, `/api/call` y `/api/v1/audio/transcriptions` usan `whisper-large-v3-turbo` y, si falla, `whisper-large-v3`. La web también pasa a usar el servidor y, si este falla, vuelve a Whisper en el navegador.
- **Sin `GROQ_API_KEY`**, la API del servidor mantiene la cadena de respaldo por OpenRouter (modelos de chat con audio: `meta/muse-ember-1.1:free`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`, y `fish-audio/transcribe-2-pro:free`; `STT_MODEL` cambia el principal). Esos modelos gratuitos tienen los límites de OpenRouter.

Variables opcionales: `DEFAULT_CHAT_MODEL` (uno de la lista), `STT_MODEL`, `TTS_MODEL`.

**Límites de los modelos `:free` (de OpenRouter, no de TellAI):** unas 50 peticiones al día en total entre todos los modelos gratuitos, o 1000 al día si la cuenta ha comprado al menos 10 créditos. Al superarlo el chat muestra "límite de peticiones alcanzado". Además, según los ajustes de privacidad de tu cuenta de OpenRouter (https://openrouter.ai/settings/privacy), los modelos gratuitos pueden no estar disponibles ("data policy"); la web lo explica si ocurre. Los fallos también quedan en los logs de las funciones de Netlify con el prefijo `[ai]`.

Los modelos de razonamiento (p. ej. Nemotron) gastan parte de `max_tokens` pensando; por eso el valor por defecto es 4096.

Nota de verificación: los tres modelos de chat y los dos de audio existen en el catálogo público de OpenRouter con precio 0. Las llamadas reales con una clave no se han podido probar desde el entorno de desarrollo. Si la de voz a texto o texto a voz falla, el error de OpenRouter se muestra tal cual.

## Usar la API desde código

1. Entra en la web, pulsa **API keys** y crea una clave (se muestra una sola vez).
2. Llama a `POST /api/call` con `Authorization: Bearer tk_...`.

```bash
# Texto
curl https://tellai-web.netlify.app/api/call \
  -H "Authorization: Bearer $TELLAI_KEY" -H "Content-Type: application/json" \
  -d '{"prompt":"Escribe un fizzbuzz en Python"}'

# Audio: se transcribe y la transcripción se usa como prompt
curl https://tellai-web.netlify.app/api/call \
  -H "Authorization: Bearer $TELLAI_KEY" \
  -F audio=@pregunta.wav
```

También acepta `messages` (`[{role, content}]`) y `audio_base64` + `audio_mime` en JSON, y estas opciones:

| Campo | Descripción |
|---|---|
| `stream` | `true` devuelve SSE en formato OpenAI (`data: {"choices":[{"delta":{"content":"..."}}]}` y `data: [DONE]`). Si había audio, el primer evento es `event: transcript`. Evita el límite de tiempo de las funciones en respuestas largas. |
| `model` | Uno de `GET /api/models` (por defecto el primero). Otro valor devuelve `400 invalid_model`. En multipart también va como campo `model`. |
| `system` | Instrucciones extra para esa llamada (máx. 1500 caracteres). Si falta se usan las de Ajustes de la cuenta. |
| `max_tokens` | 1 a 16384 (por defecto 4096) |
| `temperature` | 0 a 2 (por defecto 0.4) |

```bash
curl -N https://tellai-web.netlify.app/api/call \
  -H "Authorization: Bearer $TELLAI_KEY" -H "Content-Type: application/json" \
  -d '{"prompt":"Explica los closures en JS","stream":true}'
```

Otros endpoints (aceptan la API key o la sesión de la web):

```bash
# Lista de modelos (sin autenticación)
curl https://tellai-web.netlify.app/api/models

# Voz a texto: audio crudo -> { "text": "...", "model": "..." }  (?lang=es opcional; mejor WAV o MP3)
curl https://tellai-web.netlify.app/api/transcribe \
  -H "Authorization: Bearer $TELLAI_KEY" -H "Content-Type: audio/wav" --data-binary @pregunta.wav

# Texto a voz: -> audio MP3 (opcionales: voice, speed 0.5 a 2; máx. 5000 caracteres)
curl https://tellai-web.netlify.app/api/speech \
  -H "Authorization: Bearer $TELLAI_KEY" -H "Content-Type: application/json" \
  -d '{"text":"Hola, soy TellAI"}' -o respuesta.mp3
```

### Compatible con OpenAI

Cualquier SDK o herramienta que hable el formato de OpenAI se conecta cambiando solo la URL base y la clave:

```python
from openai import OpenAI
client = OpenAI(base_url="https://tellai-web.netlify.app/api/v1", api_key="tk_...")
r = client.chat.completions.create(model="meta/muse-ember-1.1:free", messages=[{"role": "user", "content": "Hola"}])
```

Rutas: `GET /api/v1/models`, `POST /api/v1/chat/completions` (con `stream`; los mensajes `system` pasan a ser instrucciones), `POST /api/v1/audio/transcriptions` (multipart con `file`) y `POST /api/v1/audio/speech` (MP3). **Llamadas a funciones (herramientas):** `chat/completions` acepta `tools`, `tool_choice`, mensajes `assistant` con `tool_calls` y mensajes `role: "tool"`, así que sirve para agentes (por ejemplo el asistente de IA de Godot, proveedor *Custom (OpenAI-compatible)* con URL `https://tellai-web.netlify.app/api/v1`). Con `tools` el `system` del cliente se envía tal cual al modelo. Sin `stream`, la respuesta se emite como JSON válido con espacios de relleno cada 4 s para no cortar la conexión mientras el modelo piensa.

Los errores salen como `{"error": {"message", "type", "code"}}`. Solo valen los modelos de `GET /api/v1/models`; el resto da `invalid_model`. Límite: 60 peticiones por minuto y clave.

Respuesta de `/api/call`: `{ "transcript": "..." | null, "reply": "...", "model": "..." }`

Límites: audio hasta 4 MB (Netlify limita el cuerpo de una función a 6 MB y el base64 añade un 33 %), 30 mensajes de contexto, 30 llamadas por minuto y clave.

## Reglas de la base de datos

El servidor entra con la cuenta de servicio (admin), que **se salta las reglas**. Por eso la regla más segura es denegar todo a los clientes (`.read` y `.write` en `false` en la raíz), y es lo que hace el archivo: ni la web ni nadie con la config pública de Firebase puede leer cuentas, hashes, sesiones o chats.

Además el archivo declara la estructura de cada nodo con `.validate` (tipos, longitudes, campos permitidos, roles `user`/`assistant`, nodos desconocidos rechazados). Hoy no tiene efecto porque nadie escribe desde un cliente, pero protege si en el futuro se abre algún nodo por error. Probado con el emulador de Firebase: el acceso anónimo se deniega y los datos reales de la app encajan en la estructura.

Para comprobar que las reglas publicadas están activas: `curl "https://TU-PROYECTO-default-rtdb.firebaseio.com/.json?shallow=true"` debe responder `Permission denied`.

## Estructura de datos (Firebase)

```
users/{uid}                 cuenta (hash scrypt de la contraseña y/o googleId)
emailIndex/{email-b64}      uid
sessions/{sha256(token)}    { uid, exp }
userSessions/{uid}/{hash}   exp (para revocar todas las sesiones de un usuario)
apiKeys/{sha256(clave)}     { uid, id }
userKeys/{uid}/{id}         { name, prefix, createdAt, lastUsed, uses }
chatIndex/{uid}/{chatId}    { title, updatedAt }
chatData/{uid}/{chatId}     [ {role, content}, ... ]
```

Las claves y los tokens de sesión solo se guardan como hash SHA-256.

## Notas

- El límite de peticiones y la caché de sesión (15 s) viven en memoria de cada instancia de función (mejor esfuerzo). Un límite estricto necesitaría un almacén compartido.
- Las llamadas a los modelos se reintentan una vez ante 429, 5xx o error de red.
- Las funciones de Netlify tienen límite de tiempo: para respuestas largas usa `stream: true`.
