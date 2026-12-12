# Alojar los modelos tú mismo

Levanta **Qwen3-Coder 30B** (Ollama) y **Whisper** (Speaches) en tu propia máquina o VPS, detrás de una pasarela (Caddy) que exige una clave. Expone una API compatible con OpenAI que TellAI usa en lugar de Hugging Face.

Los modelos no pueden vivir en Netlify ni en el repositorio: el 30B pesa ~19 GB (cuantizado) y las funciones de Netlify tienen ~1 GB de RAM, sin GPU y 10-26 s de límite.

## Requisitos

- Docker con Compose.
- ~20 GB de RAM o VRAM libres y ~25 GB de disco. Es un MoE con 3B parámetros activos: va en GPU (rápido) y también en CPU (más lento).

## Arranque

```bash
cd self-host
cp .env.example .env          # pon SELF_HOST_KEY=$(openssl rand -hex 32)
docker compose up -d
docker compose logs -f ollama-pull   # espera a que termine la descarga del modelo
```

Para GPU NVIDIA descomenta el bloque `deploy` de `ollama` en `docker-compose.yml` (y usa `latest-cuda` en `speaches`).

Prueba local:

```bash
curl http://localhost:8080/v1/chat/completions \
  -H "Authorization: Bearer $SELF_HOST_KEY" -H "Content-Type: application/json" \
  -d '{"model":"qwen3-coder:30b","messages":[{"role":"user","content":"hola"}]}'
```

## Hacerlo accesible desde Netlify

Netlify necesita una URL **HTTPS pública**. Opciones: un VPS con dominio (cambia `:8080` por tu dominio en el `Caddyfile` y Caddy saca el certificado), o un túnel desde tu PC:

```bash
cloudflared tunnel --url http://localhost:8080
```

Luego, en Netlify (Environment variables):

| Variable | Valor |
|---|---|
| `CODER_BASE_URL` | `https://TU-HOST/v1` |
| `CODER_API_KEY` | tu `SELF_HOST_KEY` |
| `CODER_MODEL` | `qwen3-coder:30b` |
| `STT_BASE_URL` | `https://TU-HOST/v1` |
| `STT_API_KEY` | tu `SELF_HOST_KEY` |
| `STT_MODEL` | `deepdml/faster-whisper-large-v3-turbo-ct2` |

Redespliega el sitio. Con `STT_BASE_URL` fuera, Whisper vuelve a Hugging Face; con `CODER_BASE_URL` fuera, el código también.

## Qué está verificado

- La pasarela (`Caddyfile`) está probada con Caddy 2.8: sin clave, clave incorrecta, prefijo o sufijo de la clave, `Bearer` vacío, esquema Basic y clave en la URL dan 401; con la clave se reparte bien a cada modelo y el streaming llega sin retraso.
- `docker-compose.yml` valida su sintaxis (`docker compose config`).
- **No** se han arrancado aquí las imágenes de Ollama y Speaches (sin daemon de Docker ni GPU en el entorno donde se escribió). Si Speaches responde "modelo no encontrado", descarga el modelo una vez (`POST /v1/models/<id>`, ver su documentación).

## Seguridad

Sin la pasarela, Ollama y Speaches no tienen autenticación: no publiques sus puertos directamente. En `docker-compose.yml` solo el servicio `gateway` expone un puerto.
