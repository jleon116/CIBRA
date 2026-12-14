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
   compila y deja un borrador). Para versiones siguientes, sube la `version` de
   `desktop/src-tauri/tauri.conf.json` y vuelve a lanzarlo.
6. **Landing:** sigue [web/README.md](../web/README.md).
7. **Prueba real:** descarga desde la landing en otro equipo con Windows, instala y revisa:
   escaneo de archivos de prueba, un enlace `nequi-premios.example`, registro y código de activación.

Antes de compartirlo completa los campos entre corchetes de [PRIVACIDAD.md](PRIVACIDAD.md).
