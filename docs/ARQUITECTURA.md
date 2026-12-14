# Arquitectura

```
App de escritorio (Tauri)
 ├─ Escaneo local: SHA-256, heurísticas, EICAR   (los archivos no salen del equipo)
 ├─ Supabase (llave publicable + sesión, RLS): cuenta, plan, grupo, educación, ARCO
 └─ Worker Cloudflare: ¿esta URL / este hash es una amenaza?
       ├─ KV (caché)
       └─ Supabase public.threats (llave secreta)
```

## Decisiones

- **Tauri** en vez de Electron: instalador y consumo de RAM mucho menores; usa el WebView2 del sistema.
- **Sin cuenta también protege:** el escaneo y el verificador de enlaces funcionan como Free.
- **El plan se decide en la base de datos** (`get_my_entitlements`), nunca en el cliente.
- **Fase 2 (móvil):** `devices.platform` ya admite `android` e `ios`; la API es la misma.

## Alcance del MVP

- Analiza cuando tú lo pides. No vigila el sistema de archivos ni reemplaza a Windows Defender.
- Detecta EICAR, hashes conocidos y unas pocas heurísticas (doble extensión, nombre invertido,
  programa disfrazado de documento, scripts que descargan y ejecutan).
- No mira dentro de archivos comprimidos y omite los de más de 500 MB.
- El escudo de enlaces revisa el portapapeles solo mientras la app está abierta.
- No pone archivos en cuarentena ni borra nada.

## Planes

| | Free | Plus | Total |
|---|---|---|---|
| Precio mensual (COP) | $ 0 | $ 9.900 | $ 19.900 |
| Publicidad | Moderada | No | No |
| Alertas ampliadas y prioridad | No | Sí | Sí |
| Grupo (5 personas, titular incluido) | No | No | Sí |

Los invitados a un grupo Total reciben beneficios Plus. Los precios son una propuesta y se
cambian en la tabla `plans`. En el MVP no hay pagos: el plan se activa con un código.

El cupo de 5 cuenta personas, no equipos.

## Datos (Supabase)

| Grupo | Tablas |
|---|---|
| Cuenta y plan | `profiles`, `plans`, `entitlements` |
| Actividad | `devices`, `scan_events`, `detections`, `alerts` |
| Amenazas | `threats`, `official_domains` |
| Grupos | `groups`, `group_members`, `group_invitations` |
| Educación | `education_challenges`, `education_progress`, `rewards`, `user_rewards` |
| Habeas Data | `consents`, `data_requests` |
| Privado (fuera de la API) | códigos, respuestas de la trivia, intentos fallidos, registro de borrados |

Funciones que llama la app (`supabase.rpc`): `get_my_entitlements`, `redeem_activation_code`,
`submit_challenge_answer`, `create_group`, `create_group_invitation`, `accept_group_invitation`,
`get_group_status`, `export_my_data`, `delete_my_account`.
