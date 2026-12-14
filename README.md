# Cibra

Antivirus y ciberprotección hecho en Colombia. MVP académico, Fase 1: escritorio (Windows y macOS).

## Estado

| Paso | Contenido | Estado |
|---|---|---|
| 1 | Monorepo, esquema Supabase con RLS, contrato compartido | Hecho |
| 2 | Worker de Cloudflare (reputación, plan, secretos) | Desplegado |
| 3 | App de escritorio, GitHub Actions y landing | Publicado (v0.1.0) |

**EDR y XDR:** vigilancia por comportamiento, cuarentena e incidentes correlacionados
(ver [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md#edr-y-xdr)).

**Descarga:** https://cibra.cibra-worker.workers.dev

## Estructura

```
desktop/           App Tauri (Rust + React/TS)
web/               Landing para Cloudflare Pages
worker/            API en Cloudflare Workers + KV
packages/shared/   Tipos, anonimización y reglas anti-phishing
supabase/          Migraciones, seed y pruebas de RLS
docs/              Arquitectura, Supabase y privacidad
.github/workflows/ Compilación y publicación
```

## Desarrollo

Requiere Node 22.18 o superior. (El usuario final no necesitará nada: solo el instalador.)

```bash
npm ci
npm test          # anonimización de URLs y políticas RLS (sin Docker ni cuenta)
npm run typecheck
```

- [Publicar Cibra, paso a paso](docs/PUBLICAR.md)
- [Arquitectura](docs/ARQUITECTURA.md)
- [Configurar Supabase](docs/SUPABASE.md)
- [Privacidad y Ley 1581](docs/PRIVACIDAD.md)

## Secretos

`.env` y `.dev.vars` están en `.gitignore`. La llave secreta de Supabase solo se guarda en el Worker.
