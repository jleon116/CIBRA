# Política de tratamiento de datos (borrador)

> Proyecto académico, no es asesoría legal. Versión publicada: https://cibra.cibra-worker.workers.dev/privacidad/
> Falta completar **[responsable]** y **[región]**, y revisarla frente a la Ley 1581 de 2012 y sus decretos.

**Versión:** 2026-12 · **Responsable:** [responsable] · **Contacto:** formulario de soporte (https://cibra.cibra-worker.workers.dev/reportar/) o, en la app, Cuenta › Mis datos

## Qué se trata y para qué

| Dato | Finalidad |
|---|---|
| Correo y nombre visible | Cuenta e inicio de sesión |
| Nombre del equipo, sistema y estado de protección | Mostrar tu protección y la de tu grupo |
| Conteos de escaneos; hash y regla de cada detección | Historial y alertas |
| Dominio y hash de los enlaces peligrosos que revisas | Historial y alertas |
| Hash de programas y scripts escaneados (no se guarda en tu cuenta) | Saber si son una amenaza |
| URL anonimizada o hash que consultas | Saber si es una amenaza |
| Progreso de la trivia | Entregar beneficios |
| Alertas de seguridad (solo si lo autorizas): tipo, hora, hash, dominio, tipo de carpeta y acción tomada | Línea de tiempo de incidentes |
| Reportes de soporte: tipo, mensaje, versión de Cibra, sistema y, si lo das con tu autorización, tu correo | Atender el reporte y responderte |

**Nunca** se suben archivos, nombres ni rutas de archivos. Antes de enviar un enlace se le quitan
usuario, contraseña, parámetros y fragmento, y se ocultan números largos, correos y códigos de la ruta.
La anonimización es automática y puede no reconocer todo dato personal que venga en una ruta o subdominio.

Si activas el **Escudo de enlaces**, Cibra lee lo que copias mientras está abierto. El texto se revisa
en tu equipo; a la nube solo van los enlaces, ya anonimizados. Puedes apagarlo cuando quieras.

## Protección en tiempo real

La vigilancia se activa a mano. Revisa en tu equipo los cambios de archivos en Documentos, Escritorio,
Imágenes y Descargas, los programas en ejecución y lo que arranca con el sistema, y deja un archivo
señuelo oculto en esas carpetas. Los nombres, las rutas y la lista de procesos **no salen del equipo**.

Guardar las alertas en la nube es opcional y está apagado hasta que lo autorices en **Incidentes**.
Esos datos van asociados a tu cuenta, así que son datos personales (no son anónimos). Se borran a los
90 días. Al retirar el permiso se dejan de enviar; lo ya guardado se borra con tu cuenta o al vencer.

## Reportes de soporte

Lo que escribes en el formulario de soporte (en la web o en la app) llega por correo al equipo de Cibra.
Tu correo es opcional: solo se pide si quieres respuesta, y se usa únicamente para responder ese reporte.

## Proveedores

VirusTotal (de Google) recibe, sin tu cuenta ni tu IP, el hash de los programas que la lista de Cibra no
conoce y el dominio de los enlaces que verificas (sin la ruta ni los parámetros). Nunca recibe archivos.

Supabase (base de datos y cuentas), Cloudflare (API y web), Resend (envío de los reportes de soporte por correo) y VirusTotal pueden procesar datos fuera de Colombia
(transmisión o transferencia internacional). Indica aquí la región elegida: **[región]**.

## Grupos

Al aceptar una invitación autorizas que el titular vea tu nombre, tus equipos y su estado de
protección. No ve tu historial, tus detecciones ni tus enlaces. Puedes salir cuando quieras.

Aparte, puedes autorizar **Compartirlas con mi grupo**. Entonces, cuando una señal tuya coincide con la
de otra persona que también autorizó (el mismo archivo o dominio, o cifrado en varios equipos), el
titular ve ese incidente con tu nombre, el de tu equipo, la hora, el hash o dominio y la acción tomada.
Puedes retirarlo en cualquier momento y deja de mostrarse.

## Tus derechos (ARCO)

| Derecho | En la app |
|---|---|
| Acceso | Exportar mis datos (JSON) |
| Rectificación | Editar mi nombre; otros cambios, por solicitud |
| Cancelación | Eliminar mi cuenta (borra tus registros; queda solo la fecha del borrado, sin identificarte) |
| Oposición / revocar autorización | Solicitud desde la app o con el formulario de soporte |

Las copias de seguridad del proveedor pueden conservar datos hasta que roten.
También puedes acudir a la Superintendencia de Industria y Comercio.
