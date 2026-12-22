// Página de reporte: el formulario se envía a la API de Cibra y llega por correo al equipo.
const ingles = document.documentElement.lang.startsWith('en');
const M = ingles
  ? { corto: 'Describe the problem in at least 10 characters.', correo: 'Check your email address.', acepto: 'To reply by email we need your authorization.', enviando: 'Sending…', listo: 'Thanks! We got your report.', listoCorreo: 'Thanks! We got your report and will reply to your email.', limite: 'You sent several reports in a row. Try again in a minute.', error: 'We couldn’t send it right now. Try again in a few minutes.' }
  : { corto: 'Describe el problema con al menos 10 caracteres.', correo: 'Revisa tu correo.', acepto: 'Para responderte por correo necesitamos tu autorización.', enviando: 'Enviando…', listo: '¡Gracias! Recibimos tu reporte.', listoCorreo: '¡Gracias! Recibimos tu reporte y te responderemos a tu correo.', limite: 'Enviaste varios reportes seguidos. Intenta de nuevo en un minuto.', error: 'No pudimos enviarlo en este momento. Intenta de nuevo en unos minutos.' };
const reporte = document.querySelector('.formulario');
if (reporte) {
  const estado = reporte.querySelector('.estado');
  const boton = reporte.querySelector('button[type="submit"]');
  const acepto = reporte.querySelector('.acepto');
  const campo = (n) => reporte.elements[n];
  const avisar = (texto, error = false, foco) => {
    estado.textContent = texto;
    estado.classList.toggle('mal', error);
    foco?.focus();
  };
  campo('correo').addEventListener('input', () => { acepto.hidden = !campo('correo').value.trim(); });
  reporte.addEventListener('submit', async (e) => {
    e.preventDefault();
    const correo = campo('correo').value.trim();
    if (campo('mensaje').value.trim().length < 10) return avisar(M.corto, true, campo('mensaje'));
    if (correo && !campo('correo').checkValidity()) return avisar(M.correo, true, campo('correo'));
    if (correo && !campo('acepto').checked) return avisar(M.acepto, true, campo('acepto'));
    boton.disabled = true;
    avisar(M.enviando);
    try {
      const res = await fetch(reporte.dataset.api, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tipo: campo('tipo').value, sistema: campo('sistema').value, version: campo('version').value,
          mensaje: campo('mensaje').value, correo, acepto: campo('acepto').checked, web: campo('web').value,
        }),
      });
      if (res.status === 429) return avisar(M.limite, true);
      if (!res.ok) throw new Error(String(res.status));
      reporte.reset();
      acepto.hidden = true;
      avisar(correo ? M.listoCorreo : M.listo);
    } catch {
      avisar(M.error, true);
    } finally {
      boton.disabled = false;
    }
  });
}
