# Publicar Cibra

El orden importa: el instalador lleva dentro las direcciones de Supabase y del Worker.

1. **Subir el código** a `main`.
2. **Supabase:** sigue [SUPABASE.md](SUPABASE.md) (proyecto, migraciones y códigos de evaluación).
3. **Worker:** sigue [worker/README.md](../worker/README.md) y anota la URL que imprime `wrangler deploy`.
   Compruébalo en `https://TU-WORKER/v1/health`: debe decir `"database": true`.
4. **Variables en GitHub:** Settings → Secrets and variables → Actions → pestaña **Variables**:

   | Nombre | Valor |
   |---|---|
   | `VITE_SUPABASE_URL` | URL del proyecto |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | llave publicable (**nunca** la secreta) |
   | `VITE_CIBRA_API_URL` | URL del Worker |

5. **Release:** Actions → *Release* → *Run workflow*, marcando **publicar** (sin marcarlo solo
   compila y deja un borrador). También se lanza solo al subir un tag `vX.Y.Z`.

## Versiones nuevas y actualización automática

Desde la 0.3.0 la app revisa al abrir si hay una versión nueva y la instala con un clic.
Lo que vive en la nube (lista de amenazas, VirusTotal, reglas del Worker) no necesita versión nueva.

1. Sube la `version` en `desktop/src-tauri/tauri.conf.json` y en los tres `Cargo.toml`
   (`src-tauri`, `edr`, `scanner`), y actualiza `Cargo.lock`.
2. Escribe las novedades en `.github/novedades/vX.Y.Z.md`: la app las muestra al ofrecer la actualización.
3. Sube el código y el tag: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. El flujo *Release* compila, **firma** cada paquete y publica `latest.json`, que es lo que consultan
   las apps instaladas.

La firma usa una llave propia del actualizador (no es la firma de Windows):

- La pública está en `tauri.conf.json` (`plugins.updater.pubkey`). La app rechaza cualquier paquete
  que no esté firmado con su pareja.
- La privada y su contraseña están en los secretos de GitHub `TAURI_SIGNING_PRIVATE_KEY` y
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, y una copia de respaldo fuera del repositorio. **Nunca** se
  suben al código. Si se pierden, las apps instaladas no podrán actualizarse y habrá que reinstalar a mano.

## Después de publicar

1. **Landing:** sigue [web/README.md](../web/README.md).
2. **Prueba real:** descarga desde la landing en otro equipo con Windows, instala y revisa:
   escaneo de archivos de prueba, un enlace `nequi-premios.example`, registro y código de activación.

Antes de compartirlo completa los campos entre corchetes de [PRIVACIDAD.md](PRIVACIDAD.md).
