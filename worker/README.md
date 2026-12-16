# worker/ — API en Cloudflare

| Ruta | Qué hace |
|---|---|
| `GET /v1/health` | Estado y si la base de datos está configurada |
| `GET /v1/me` | Plan del usuario (requiere sesión de Supabase) |
| `POST /v1/check/url` `{ "url": "..." }` | Lista de amenazas + heurística + VirusTotal (solo el dominio), con caché KV |
| `POST /v1/check/hashes` `{ "sha256": [...] }` | Hasta 50 hashes: lista propia y, para los desconocidos, VirusTotal |
| `GET /v1/news` | Titulares recientes de WeLiveSecurity y Kaspersky (RSS), con caché KV de 1 hora |

## Desplegar

```bash
cp worker/.dev.vars.example worker/.dev.vars   # solo para `npm run dev -w @cibra/worker`
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
npx wrangler secret put SUPABASE_SECRET_KEY
npx wrangler secret put VIRUSTOTAL_API_KEY   # opcional
```

Sin secretos el Worker responde solo con heurística.

## VirusTotal

Opcional: sin `VIRUSTOTAL_API_KEY` no se consulta. Solo se pregunta (`GET /files/{sha256}` y
`GET /domains/{dominio}`); nunca se suben archivos ni URLs completas.

- Primero va la lista propia de Supabase; VirusTotal solo ve lo que ella no conoce.
- Peligroso con 3 o más detecciones; sospechoso con 1 o 2. Sin detecciones queda "desconocido", no "seguro".
- La llave pública permite 4 consultas por minuto y 500 al día: el Worker hace como mucho 4 nuevas por
  petición, tiene un límite `LIMIT_VT` y guarda cada respuesta 24 horas en KV. Si se agota el cupo, responde
  sin VirusTotal.
- Las [condiciones de VirusTotal](https://docs.virustotal.com/reference/public-vs-premium-api) prohíben usar la API pública
  en productos comerciales. Sirve para el proyecto del curso; antes de cobrar Plus o Total hace falta una
  licencia de pago.
