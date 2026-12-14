# Arquitectura

```
App de escritorio (Tauri)
 ├─ Escaneo local: SHA-256, heurísticas, EICAR   (los archivos no salen del equipo)
 ├─ EDR (src-tauri/edr): archivos, procesos, persistencia, cuarentena
 ├─ Worker /v1/events → Supabase: eventos y correlación XDR (con consentimiento)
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

- No reemplaza a Windows Defender. La vigilancia funciona solo mientras la app está abierta.
- Detecta EICAR, hashes conocidos y unas pocas heurísticas (doble extensión, nombre invertido,
  programa disfrazado de documento, scripts que descargan y ejecutan).
- No mira dentro de archivos comprimidos y omite los de más de 500 MB.
- El escudo de enlaces revisa el portapapeles solo mientras la app está abierta.
- Nada se finaliza ni se pone en cuarentena sin que la persona lo confirme.

## EDR y XDR

| Señal | Cómo se detecta |
|---|---|
| Ransomware | 10 archivos en 10 s cuyo contenido deja de corresponder a su tipo y parece aleatorio, o un señuelo alterado |
| Cambios masivos | 200 borrados o renombrados en 10 s |
| Proceso sospechoso | Imita un nombre de Windows, doble extensión, nombre invertido o corre desde temporales |
| Persistencia | Novedades en claves Run, carpeta de Inicio, tareas programadas o LaunchAgents |

Límites, por no usar driver ni permisos de administrador:

- No sabe qué proceso escribió cada archivo: muestra los que más escribían, como sospechosos.
- Revisa procesos cada 5 s y persistencia cada 60 s; algo muy breve puede escaparse.
- Un ataque lento, o que cifre solo parte de cada archivo, puede no superar los umbrales.
- Los eventos los genera el cliente: una persona puede falsificar los suyos, nunca los de otra.

Correlación (en `private.correlate`): señal grave; enlace peligroso y luego ejecución en 30 min;
cifrado con persistencia o proceso sospechoso; y, en grupos Total con consentimiento, el mismo hash o
dominio en dos personas en 24 h, o cifrado en dos personas en 1 h.

| Plan | Qué ve en Incidentes |
|---|---|
| Free | Incidentes propios con consejo, sin detalle |
| Plus | Línea de tiempo de lo propio |
| Total | Lo propio y los incidentes del grupo |

La protección en el equipo (alertas, finalizar, cuarentena) es igual en los tres planes.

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
| XDR | `security_events`, `incidents`, `incident_events`, `telemetry_consents` |
| Privado (fuera de la API) | códigos, respuestas de la trivia, intentos fallidos, registro de borrados |

Funciones que llama la app (`supabase.rpc`): `get_my_entitlements`, `redeem_activation_code`,
`submit_challenge_answer`, `create_group`, `create_group_invitation`, `accept_group_invitation`,
`get_group_status`, `export_my_data`, `delete_my_account`, `set_telemetry_consent`, `get_incidents`,
`set_incident_status`. Solo el Worker puede llamar `ingest_events`.
