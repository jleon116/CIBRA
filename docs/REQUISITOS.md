# Requisitos

Qué debe hacer Cibra, con qué calidad y dentro de qué límites. Cada requisito dice cómo se comprueba.
El avance por fases está en [PLANIFICACION.md](PLANIFICACION.md) y el diseño en [ARQUITECTURA.md](ARQUITECTURA.md).

**Estado:** *Cumplido* = hay una prueba automática o se verificó en el servicio publicado.
*Sin probar en equipo real* = está construido pero nadie lo ha usado todavía instalado en un Windows o Mac.
*Pendiente* = no existe aún.

## Objetivo y personas usuarias

Cibra es un antivirus y una herramienta de ciberprotección hecha en Colombia, pensada para personas sin
conocimientos técnicos que reciben mensajes falsos de Nequi, Daviplata o Bancolombia y abren archivos dudosos.
Es un proyecto académico (MVP de la fase 1: escritorio). No reemplaza a Windows Defender.

## Requisitos funcionales

### Escaneo y enlaces

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RF-01 | Escanear un archivo o una carpeta calculando su SHA-256. Los archivos no salen del equipo. | Pruebas de Rust del escáner | Cumplido |
| RF-02 | Detectar el archivo de prueba EICAR, hashes conocidos y señales sospechosas: doble extensión, nombre invertido, programa disfrazado de documento y scripts que descargan y ejecutan. | Pruebas de Rust del escáner | Cumplido |
| RF-03 | Analizar un mensaje o enlace con reglas anti-phishing y avisar cuando imita a una marca (Nequi, Daviplata, Bancolombia) en un dominio que no es el oficial. | `npm test` (paquete compartido) | Cumplido |
| RF-04 | Escudo de enlaces opcional: revisa lo que se copia mientras la app está abierta y se puede apagar. | Pruebas del paquete compartido; uso real pendiente | Sin probar en equipo real |
| RF-05 | Consultar si una URL o un hash es una amenaza enviando solo una URL anonimizada o hashes (máximo 50 por consulta), con caché. | Pruebas del Worker y `/v1/health` en producción | Cumplido |
| RF-05b | Si hay llave de VirusTotal, preguntarle por los hashes que la lista propia no conoce y por el dominio de los enlaces (nunca archivos ni URLs completas), respetando su cupo gratuito. | Pruebas del Worker (`VirusTotal: …`) | Cumplido; falta la llave en producción |

### Protección en el equipo (EDR)

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RF-06 | Vigilancia que la persona activa a mano sobre Documentos, Escritorio, Imágenes y Descargas, con un archivo señuelo oculto. | Pruebas de Rust del EDR | Sin probar en equipo real |
| RF-07 | Detectar actividad tipo ransomware (10 archivos cuyo contenido parece aleatorio en 10 s, o un señuelo alterado) y cambios masivos (200 borrados o renombrados en 10 s). | Pruebas de Rust del EDR | Cumplido |
| RF-08 | Detectar procesos sospechosos (cada 5 s) y novedades de persistencia al arrancar el sistema (cada 60 s). | Pruebas de Rust del EDR | Sin probar en equipo real |
| RF-09 | Nada se finaliza ni se pone en cuarentena sin confirmación. La cuarentena se puede restaurar. | Pruebas de Rust del EDR | Cumplido |
| RF-10 | Simulacro para ver las alertas sin tocar archivos reales. | Pruebas de Rust del EDR | Sin probar en equipo real |

### Correlación en la nube (XDR)

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RF-11 | Enviar alertas a la nube solo si la persona lo autoriza, con datos técnicos y hashes (nunca nombres ni rutas de archivos). | Pruebas de la base de datos y del Worker | Cumplido |
| RF-12 | Unir señales en incidentes: señal grave; enlace peligroso y luego ejecución en 30 min; cifrado con persistencia o proceso sospechoso; y, en grupos Total con consentimiento, el mismo hash o dominio en dos personas en 24 h o cifrado en dos personas en 1 h. | Pruebas de la base de datos (`xdr.test.mjs`) | Cumplido |
| RF-13 | Mostrar incidentes según el plan: Free ve los propios con consejo; Plus, la línea de tiempo; Total, también los del grupo. | Pruebas de la base de datos | Cumplido |

### Cuenta, planes y educación

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RF-14 | Escanear sin cuenta (como Free). Registro con correo confirmado y sesión para el resto. | Pruebas de la base de datos | Cumplido |
| RF-15 | Tres planes: Free $ 0, Plus $ 9.900 y Total $ 19.900 al mes (COP). El plan lo decide la base de datos, no la app. En el MVP el plan se activa con un código, sin cobros. | Pruebas de políticas RLS | Cumplido |
| RF-16 | Grupo Total de hasta 5 personas con invitaciones. Los invitados reciben beneficios Plus. | Pruebas de la base de datos | Cumplido |
| RF-17 | Retos educativos contra estafas con progreso y recompensas. | Pruebas de la base de datos | Cumplido |

### Datos personales (Ley 1581, Habeas Data)

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RF-18 | Registrar los consentimientos y permitir **exportar** y **eliminar** los datos propios desde la app. | Pruebas de la base de datos | Cumplido |
| RF-19 | Política de tratamiento de datos publicada y completa (responsable, contacto, región). | Revisión del documento | Pendiente: faltan campos entre corchetes en [PRIVACIDAD.md](PRIVACIDAD.md) |

### Descarga

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RF-20 | Página pública con descarga para Windows y Mac, planes en pesos colombianos e instrucciones de instalación (incluido el aviso de SmartScreen). | Revisada en la dirección pública | Cumplido |
| RF-21 | Instaladores publicados con sumas de verificación. | Hashes comparados con los de GitHub | Cumplido |

## Requisitos no funcionales

### Privacidad y seguridad

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RNF-01 | **Privacidad por diseño:** no se suben archivos personales. A la nube solo van hashes o URLs anonimizadas (sin usuario, contraseña, parámetros ni fragmento; con números largos, correos y códigos ocultos). | Pruebas de anonimización | Cumplido |
| RNF-02 | Todas las tablas expuestas tienen seguridad por filas (RLS); los datos de cada persona son solo suyos. | Pruebas de RLS y avisos de seguridad de Supabase | Cumplido, con un aviso (ver abajo) |
| RNF-03 | La llave secreta de Supabase vive solo en el Worker. Ni `.env` ni llaves privadas se suben a GitHub. | `.gitignore` y revisión del repositorio | Cumplido |
| RNF-04 | El Worker limita el tamaño de lo que recibe (8 KB; 32 KB para eventos), el número de consultas y exige sesión para eventos e incidentes. | Pruebas del Worker | Cumplido |
| RNF-05 | Las alertas guardadas en la nube se borran a los 90 días. | Tarea programada en Supabase | Cumplido |
| RNF-06 | La página usa una política de seguridad de contenido estricta (solo recursos propios, sin recursos externos). | Cabeceras de `web/_headers` | Cumplido |

El aviso pendiente de Supabase es "protección contra contraseñas filtradas desactivada". Es un ajuste de
Autenticación que probablemente requiere un plan de pago.

### Calidad y plataformas

| Id | Requisito | Cómo se comprueba | Estado |
|---|---|---|---|
| RNF-07 | Instalador liviano: Tauri en vez de Electron. | Tamaño medido: 1,8 MB (.exe), 2,4 MB (.msi) | Cumplido |
| RNF-08 | Bajo consumo de memoria y procesador mientras vigila. | Medición en un equipo real | Pendiente: no se ha medido |
| RNF-09 | Windows 10 y 11 como plataforma principal; macOS como segunda. Móvil en fase 2. | Compilación automática en GitHub Actions | Cumplido (instalado en equipo real: sin probar) |
| RNF-10 | Interfaz y textos en español de Colombia, precios en $ COP y sin cálculos ni métricas de retorno de inversión. | Revisión de textos | Cumplido |
| RNF-11 | La página funciona en celular, tiene foco visible con teclado y respeta "reducir movimiento". | Revisada en pantalla grande y angosta | Cumplido |
| RNF-12 | Pruebas automáticas en cada cambio: 54 de JavaScript y 12 de Rust (8 del EDR y 4 del escáner). | `npm test` y GitHub Actions | Cumplido |

## Límites conocidos (fuera del alcance actual)

- No reemplaza a Windows Defender: conviene dejarlo activado.
- La vigilancia funciona solo mientras la app está abierta y se activa a mano.
- No usa driver ni permisos de administrador, así que no sabe qué proceso escribió cada archivo.
- Un ataque muy breve, muy lento o que cifre solo parte de cada archivo puede no superar los umbrales.
- No mira dentro de archivos comprimidos y omite los de más de 500 MB.
- Los eventos los genera el cliente: una persona podría falsificar los suyos, no los de otra.
- Sin pagos reales: el plan se activa con un código.
- Sin firma digital: Windows muestra el aviso de SmartScreen.
- Sin versión móvil. La base de datos ya admite Android e iOS, pero no hay app.
