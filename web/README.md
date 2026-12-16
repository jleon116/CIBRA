# web/ — Landing de descarga

HTML, CSS y un módulo de JavaScript (`app.js`), sin compilación. `vendor/` contiene anime.js (MIT),
copiado de `node_modules/animejs/dist/bundles/` para que la página no dependa de un CDN.

Se publica en Cloudflare como archivos estáticos (Workers Static Assets, el sucesor de Pages),
con la configuración de `wrangler.jsonc`. Desde esta carpeta:

```bash
npx wrangler deploy
```

Los botones apuntan al último GitHub Release (`Cibra-setup.exe`, `Cibra.msi`, `Cibra.dmg`),
que publica [`release.yml`](../.github/workflows/release.yml).

`media/` tiene el video de casos reales (`cibra-casos.webm`, VP9 con índice al inicio) y su
portada. Cloudflare no atiende peticiones por rango en archivos estáticos, así que `app.js`
descarga el video completo antes de saltar a un capítulo.

La sección de noticias pide `GET /v1/news` a la API (`cibra-api`); si falla, muestra enlaces
directos a las fuentes. El dominio de la API está permitido en `connect-src` de `_headers`.
