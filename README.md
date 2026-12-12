# TellAI

Chat de programación con voz, en web y por API. Desplegado en Netlify (`tellai-web.netlify.app`).

| Función | Modelo | Vía |
|---|---|---|
| Código / chat | `Qwen/Qwen3-Coder-30B-A3B-Instruct` | Hugging Face Inference Providers |
| Voz a texto | Whisper (`openai/whisper-large-v3-turbo`) | Hugging Face Inference Providers |
| Cuentas, claves API, chats | Firebase Realtime Database | REST con cuenta de servicio |

Los modelos no corren en Netlify (un 30B no cabe en una función): se llaman por API.

## Funciones

- Cuentas con correo y contraseña (scrypt) o con Google; sesión en cookie HttpOnly de 30 días.
- Chat con streaming, historial guardado por usuario, renombrar, borrar y regenerar respuestas, copiar mensajes.
- Botón de micrófono: graba (máx. 2 min, con temporizador), transcribe con Whisper y escribe el texto en la caja.
- Crear y revocar API keys desde la web (hasta 10 por usuario), con contador de uso.
- Interfaz en 6 idiomas: es, en, fr, de, pt, it (detecta el del navegador).
- Tema claro y oscuro automático, responsive.

## Configuración

### 1. Firebase Realtime Database

1. Crea un proyecto en Firebase y activa **Realtime Database**.
2. En la pestaña **Reglas** pega el contenido de `database.rules.json` (deniega todo acceso de clientes; solo el servidor entra con la cuenta de servicio).
3. Project settings, Service accounts, **Generate new private key**. Del JSON necesitas `client_email` y `private_key`.

### 2. Variables de entorno en Netlify

Site settings, Environment variables:

| Variable | Valor |
|---|---|
| `HF_TOKEN` | Token de Hugging Face con permiso *Make calls to Inference Providers* |
| `FIREBASE_DB_URL` | URL de la base, p. ej. `https://TU-PROYECTO-default-rtdb.firebaseio.com` |
| `FIREBASE_CLIENT_EMAIL` | `client_email` de la cuenta de servicio |
| `FIREBASE_PRIVATE_KEY` | `private_key` completa (con los `\n`) |
| `FIREBASE_PROJECT_ID` | Opcional: por defecto se toma del correo de la cuenta de servicio |
| `CODER_MODEL`, `STT_MODEL` | Opcionales, para cambiar de modelo |

(Alternativa: una sola variable `FIREBASE_SERVICE_ACCOUNT` con el JSON entero. Netlify limita el total de variables a 4 KB, por eso se recomiendan las dos separadas.)

### 3. Inicio de sesión con Google (Firebase Authentication)

1. Firebase Console, **Authentication**, *Get started*, pestaña **Sign-in method**, activa el proveedor **Google** (elige un correo de soporte).
2. Authentication, **Settings**, *Authorized domains*: añade `tellai-web.netlify.app` (y cualquier otro dominio que uses).
3. Nada más: no hay secretos de OAuth. El navegador usa el SDK de Firebase (`public/firebase-config.js`, configuración web pública) para abrir el popup de Google y envía el ID token a `POST /api/auth/google`. El servidor verifica la firma RS256 con los certificados públicos de Google, comprueba `aud`, `iss`, `exp`, proveedor `google.com` y correo verificado, y emite la sesión de TellAI.

Si alguien entra con Google con un correo que ya tenía una cuenta de contraseña, la cuenta se vincula a Google, se elimina su contraseña y se revocan sus sesiones y API keys. Así quien registró ese correo antes (sin verificarlo) no conserva acceso.

### 4. Desplegar

Conecta el repo a Netlify; `netlify.toml` ya define `public/` y `netlify/functions/`.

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
| `max_tokens` | 1 a 4096 (por defecto 2048) |
| `temperature` | 0 a 2 (por defecto 0.4) |

```bash
curl -N https://tellai-web.netlify.app/api/call \
  -H "Authorization: Bearer $TELLAI_KEY" -H "Content-Type: application/json" \
  -d '{"prompt":"Explica los closures en JS","stream":true}'
```

Respuesta: `{ "transcript": "..." | null, "reply": "...", "model": "..." }`

Límites: audio hasta 10 MB, 30 mensajes de contexto, 30 llamadas por minuto y clave.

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
