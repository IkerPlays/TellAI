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
2. Publica las reglas de `database.rules.json`, en la consola (pestaña **Reglas**, pegar y *Publicar*) o con la CLI: `npx firebase-tools login` y `npx firebase-tools deploy --only database` (`firebase.json` y `.firebaserc` ya apuntan al proyecto).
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
| `CODER_MODEL`, `CODER_BASE_URL`, `CODER_API_KEY`, `STT_MODEL`, `STT_BASE_URL`, `STT_API_KEY` | Opcionales: cambiar de modelo o de proveedor (ver *Modelos y proveedores*) |

(Alternativa: una sola variable `FIREBASE_SERVICE_ACCOUNT` con el JSON entero. Netlify limita el total de variables a 4 KB, por eso se recomiendan las dos separadas.)

### 3. Inicio de sesión con Google (Firebase Authentication)

1. Firebase Console, **Authentication**, *Get started*, pestaña **Sign-in method**, activa el proveedor **Google** (elige un correo de soporte).
2. Authentication, **Settings**, *Authorized domains*: añade `tellai-web.netlify.app` (y cualquier otro dominio que uses).
3. Nada más: no hay secretos de OAuth. El navegador usa el SDK de Firebase (`public/firebase-config.js`, configuración web pública) para abrir el popup de Google y envía el ID token a `POST /api/auth/google`. El servidor verifica la firma RS256 con los certificados públicos de Google, comprueba `aud`, `iss`, `exp`, proveedor `google.com` y correo verificado, y emite la sesión de TellAI.

Si alguien entra con Google con un correo que ya tenía una cuenta de contraseña, la cuenta se vincula a Google, se elimina su contraseña y se revocan sus sesiones y API keys. Así quien registró ese correo antes (sin verificarlo) no conserva acceso.

### 4. Desplegar

Conecta el repo a Netlify; `netlify.toml` ya define `public/` y `netlify/functions/`.

## Modelos y proveedores

Por defecto TellAI llama a Hugging Face Inference Providers. Ojo: esos proveedores son **de pago** (Qwen3-Coder-30B lo sirve solo Amazon Bedrock) y una cuenta gratuita de Hugging Face tiene unos créditos mensuales muy pequeños. Cuando se agotan, o si el token no tiene el permiso *Make calls to Inference Providers*, el chat dice que el modelo no está disponible.

**Cómo ver el motivo real:** el mensaje de error del chat indica la causa (sin créditos, token rechazado) y, debajo, el texto del proveedor. Los fallos también quedan en los logs de las funciones de Netlify con el prefijo `[ai]`.

**Cómo cambiar de modelo o de proveedor** (variables de entorno en Netlify, sin tocar código):

| Variable | Qué hace |
|---|---|
| `CODER_MODEL` | Modelo de código. Admite varios separados por coma: se prueban en orden si el anterior falla. |
| `CODER_BASE_URL` | URL base de cualquier API compatible con OpenAI (OpenRouter, Together, tu servidor...). Por defecto, el router de Hugging Face. |
| `CODER_API_KEY` | Clave de ese proveedor (por defecto se usa `HF_TOKEN`). |
| `STT_MODEL` | Modelo de voz a texto. |
| `STT_BASE_URL` | URL base de una API de transcripción compatible con OpenAI (`/audio/transcriptions`): Groq, OpenAI, tu servidor. Por defecto, Hugging Face. |
| `STT_API_KEY` | Clave de ese proveedor. |

Ejemplos:

```
# Qwen3-Coder 30B por OpenRouter
CODER_BASE_URL=https://openrouter.ai/api/v1
CODER_API_KEY=sk-or-...
CODER_MODEL=qwen/qwen3-coder-30b-a3b-instruct

# Whisper por Groq
STT_BASE_URL=https://api.groq.com/openai/v1
STT_API_KEY=gsk_...
STT_MODEL=whisper-large-v3-turbo
```

**Alojarlo tú:** no es posible dentro de Netlify ni del repositorio (el modelo pesa ~19 GB y las funciones tienen ~1 GB de RAM, sin GPU). La carpeta [`self-host/`](self-host/README.md) levanta Qwen3-Coder y Whisper con Docker en tu máquina o VPS, detrás de una pasarela con clave.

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
