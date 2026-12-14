# desktop/ — Cliente de escritorio

Tauri 2 (Rust + React/TypeScript).

```
src/                    Interfaz
src-tauri/src/          Comandos que la interfaz puede llamar
src-tauri/scanner/      Motor de análisis (sin dependencias de interfaz)
src-tauri/edr/          Vigilancia por comportamiento y respuesta (sin dependencias de interfaz)
```

Para ejecutarlo en tu equipo necesitas [Rust y las Build Tools de Visual Studio](https://tauri.app/start/prerequisites/).
Los instaladores se compilan en GitHub Actions, así que para publicar no hacen falta.

```bash
npm ci
npm run tauri -w @cibra/desktop -- dev
cargo test --manifest-path desktop/src-tauri/Cargo.toml -p cibra-scanner -p cibra-edr
```

Las pruebas de registro y tareas programadas solo corren en Windows: crean una entrada de prueba y la
borran. El workflow `CI` las ejecuta en cada push.

La app lee `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y `VITE_CIBRA_API_URL` al compilar
(ver `.env.example`). Sin ellas funciona en modo local: escáner y verificador de enlaces.
