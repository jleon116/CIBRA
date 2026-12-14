# worker/ — API en Cloudflare

| Ruta | Qué hace |
|---|---|
| `GET /v1/health` | Estado y si la base de datos está configurada |
| `GET /v1/me` | Plan del usuario (requiere sesión de Supabase) |
| `POST /v1/check/url` `{ "url": "..." }` | Lista de amenazas + heurística, con caché KV |
| `POST /v1/check/hashes` `{ "sha256": [...] }` | Hasta 50 hashes |

## Desplegar

```bash
cp worker/.dev.vars.example worker/.dev.vars   # solo para `npm run dev -w @cibra/worker`
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
npx wrangler secret put SUPABASE_SECRET_KEY
```

Sin secretos el Worker responde solo con heurística.
