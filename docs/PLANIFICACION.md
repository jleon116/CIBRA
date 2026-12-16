# Planificación

Qué se hizo, en qué orden y qué sigue. Los requisitos están en [REQUISITOS.md](REQUISITOS.md).
Las fases pendientes no tienen fecha porque dependen de las condiciones de entrega del curso y de
decisiones de quien dirige el proyecto; lo que sí tienen es un orden y un criterio para darlas por terminadas.

## Hecho

| Fase | Qué incluye | Versión y fecha | Resultado |
|---|---|---|---|
| 1. Fundación | Monorepo, esquema de Supabase con seguridad por filas, contrato compartido (tipos, anonimización de URLs y reglas anti-phishing) | Diciembre de 2026 | Hecha |
| 2. API | Worker de Cloudflare: reputación de enlaces y hashes, plan del usuario y secretos | Diciembre de 2026 | Desplegado |
| 3. App y descarga | App de escritorio (Tauri con Rust y React), compilación y publicación con GitHub Actions, página de descarga | v0.1.0 (14/12/2026) | Publicado |
| 4. EDR y XDR | Vigilancia por comportamiento, cuarentena, correlación de incidentes, 2 migraciones nuevas | v0.2.0 (14/12/2026) | Publicado |
| 5. Imagen | Página rediseñada con la abejita, reto de trampas y efectos 3D; icono nuevo de la app | v0.2.1 (14/12/2026) | Publicado |

Comprobaciones hechas en cada entrega: pruebas automáticas (54 de JavaScript y 12 de Rust), revisión de
tipos, base de datos de producción con seguridad por filas y sumas de verificación de los instaladores.

## Pendiente, en el orden recomendado

| Fase | Qué incluye | Se da por terminada cuando |
|---|---|---|
| 6. Validación en equipos reales | Instalar la v0.2.1 en un Windows limpio, activar la protección, hacer el simulacro, medir memoria y procesador, ver cómo reaccionan SmartScreen y Defender, y probar el instalador de Mac | Hay una lista de resultados por equipo y se corrigió lo que falló |
| 7. Documentación legal | Completar [PRIVACIDAD.md](PRIVACIDAD.md): responsable, correo de contacto y región (Supabase está en us-east-2); confirmar el dominio oficial de Daviplata en `official_domains` | No quedan campos entre corchetes y la política está enlazada desde la página |
| 8. Endurecimiento | Firma digital del instalador; activar la protección contra contraseñas filtradas de Supabase si el plan lo permite; actualización automática de la app | Windows ya no muestra advertencia al instalar y el aviso de Supabase desaparece |
| 9. Imagen de la app | **Hecha en el código** (abejita, colores y botones de la página). Falta publicarla en un instalador nuevo y verla instalada | El instalador publicado ya trae el diseño nuevo |
| 10. Cobros | Pasarela de pagos en pesos colombianos en lugar de códigos de activación | Una persona puede pagar y su plan cambia sin intervención manual |
| 11. Móvil | Android e iOS, con la misma API (la base de datos ya los admite) | Hay una app instalable que revisa enlaces y mensajes |

## Riesgos

| Riesgo | Qué puede pasar | Qué se hace |
|---|---|---|
| Sin firma digital | Windows advierte al instalar y alguien desconfía | La página explica el aviso; se resuelve en la fase 8 |
| Límites del EDR sin driver | Un ataque lento o breve se escapa | Está documentado como límite; no se promete más de lo que hace |
| Eventos falsificables por el cliente | Alguien envía incidentes falsos sobre sí mismo | Solo afecta a su cuenta; nunca a la de otra persona |
| Datos personales en la nube | Las alertas guardadas son datos personales | Opcionales, con consentimiento, borrado a los 90 días y exportación a pedido |
| Dependencia de servicios gratuitos | Límites de Supabase y Cloudflare | Se revisan los planes antes de abrir a más usuarios |
| App sin probar en equipos reales | Fallos que las pruebas automáticas no ven | Fase 6, antes de compartirla más allá del curso |

## Cómo se publica una versión

Los pasos están en [PUBLICAR.md](PUBLICAR.md): código en `main`, Supabase, Worker, variables de GitHub,
lanzamiento y página.
