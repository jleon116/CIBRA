# web/ — Landing de descarga

HTML estático, sin compilación.

En Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**, con directorio de salida `web`
y sin comando de compilación. O desde la terminal:

```bash
npx wrangler pages deploy web --project-name cibra
```

Los botones apuntan al último GitHub Release (`Cibra-setup.exe`, `Cibra.msi`, `Cibra.dmg`),
que publica [`release.yml`](../.github/workflows/release.yml).
