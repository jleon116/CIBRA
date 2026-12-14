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
