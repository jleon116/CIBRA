import { animate, createDrawable, createMotionPath, createTimeline, onScroll, stagger } from './vendor/anime.esm.min.js';

// Sin JavaScript se ve el primer mensaje; esto agrega los ejemplos y el movimiento.
const calma = matchMedia('(prefers-reduced-motion: reduce)').matches;
// La página en inglés (/en/) usa el mismo código; estos son sus textos.
const ingles = document.documentElement.lang.startsWith('en');
const idioma = ingles ? 'en-US' : 'es-CO';
const T = ingles
  ? { todas: 'You caught all three.', llevas: (n) => `${n} of 3 found.`, mes: 'COP per month', anio: 'COP per year', equivale: (m, a) => `Works out to ${m} per month. You save ${a} a year.`, persona: (p) => ` Less than ${p} per person per month.` }
  : { todas: 'Cazaste las tres.', llevas: (n) => `Llevas ${n} de 3.`, mes: 'COP al mes', anio: 'COP al año', equivale: (m, a) => `Equivale a ${m} al mes. Ahorras ${a} al año.`, persona: (p) => ` Menos de ${p} al mes por persona.` };
const bicho = document.querySelector('.bicho');
const casos = [...document.querySelectorAll('.caso')];
const botones = [...document.querySelectorAll('.casos button')];
const parte = (nombre) => bicho.querySelector(nombre);
const vuela = document.querySelector('.vuela');
let revision;

// Copia de la abejita para otras partes de la página, sin los estilos que deja la animación.
function copia(animo) {
  const abeja = bicho.cloneNode(true);
  abeja.setAttribute('aria-hidden', 'true');
  abeja.dataset.animo = animo;
  abeja.removeAttribute('style');
  abeja.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
  abeja.querySelectorAll('.sombra, .corazon').forEach((e) => e.remove());
  return abeja;
}
const asomada = copia('alerta');
const juez = copia('tranquila');
document.querySelector('.pantalla').append(asomada);
document.querySelector('.arbitro').append(juez);

document.querySelector('.casos').hidden = false;

// La abeja pequeña vuela a cada señal y la marca; la grande reacciona al resultado.
function revisar(caso, espera = 0) {
  revision?.cancel();
  const marcas = [...caso.querySelectorAll('mark')];
  const razones = [...caso.querySelectorAll('li, .consejo')];
  const estafa = caso.dataset.veredicto === 'estafa';
  const resultado = () => { bicho.dataset.animo = estafa ? 'alerta' : 'feliz'; };
  marcas.forEach((m) => m.classList.remove('visto'));
  bicho.dataset.animo = 'tranquila';
  if (calma) {
    marcas.forEach((m) => m.classList.add('visto'));
    return resultado();
  }

  const paso = 480;
  const fin = marcas.length * paso + 180;
  revision = createTimeline({ delay: espera });
  marcas.forEach((m, i) => {
    // Se mide al momento de volar, porque la escena puede estar inclinada.
    revision.call(() => {
      const r = m.getClientRects()[0];
      const v = vuela.getBoundingClientRect();
      const x = Number(vuela.dataset.x || 0) + r.right - v.left - v.width * 0.3;
      const y = Number(vuela.dataset.y || 0) + r.top - v.top - v.height * 0.9;
      Object.assign(vuela.dataset, { x, y });
      animate(vuela, { translateX: x, translateY: y, rotate: i % 2 ? 8 : -8, duration: 400, ease: 'inOutQuad' });
    }, i * paso + 1);
    revision.call(() => m.classList.add('visto'), 380 + i * paso);
  });
  revision.call(() => {
    resultado();
    Object.assign(vuela.dataset, { x: 0, y: 0 });
    animate(vuela, { translateX: 0, translateY: 0, rotate: 0, duration: 550, ease: 'inOutQuad' });
  }, fin);
  revision.add([caso.querySelector('.veredicto'), ...razones], {
    opacity: [0, 1], translateY: [8, 0], delay: stagger(110), duration: 350, ease: 'outQuad',
  }, fin);

  if (estafa) {
    revision.add(parte('.escudo'), { scale: [1, 1.16, 1], rotate: [0, -5, 0], duration: 650, ease: 'outBack' }, fin);
    revision.add(parte('.antena-izq'), { rotate: [0, -16, 0], duration: 500 }, fin);
    revision.add(parte('.antena-der'), { rotate: [0, 16, 0], duration: 500 }, fin);
  } else {
    revision.add(parte('.brazo'), { rotate: [0, -22, 8, -14, 0], duration: 900, ease: 'inOutSine' }, fin);
  }
}

botones.forEach((boton) => boton.addEventListener('click', () => {
  const n = Number(boton.dataset.caso);
  botones.forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
  casos.forEach((c, i) => { c.hidden = i !== n; });
  revisar(casos[n]);
}));

if (!calma) {
  // Entrada: la abejita aparece desde detrás del mensaje y luego flota.
  animate(bicho, { translateY: [90, 0], opacity: [0, 1], duration: 900, ease: 'outBack' });
  animate(parte('.cuerpo-entero'), { translateY: [0, -9], duration: 1700, loop: true, alternate: true, ease: 'inOutSine', delay: 900 });
  animate(parte('.sombra'), { scaleX: [1, 0.86], duration: 1700, loop: true, alternate: true, ease: 'inOutSine', delay: 900 });
  animate(parte('.corazon'), { scale: [1, 1.25, 1], translateY: [0, -8, 0], duration: 1600, loop: true, loopDelay: 1200 });
  animate(parte('.antena-izq'), { rotate: [-5, 5], duration: 1900, loop: true, alternate: true, ease: 'inOutSine', delay: 1900 });
  animate(parte('.antena-der'), { rotate: [5, -5], duration: 2300, loop: true, alternate: true, ease: 'inOutSine', delay: 1900 });
  animate(bicho.querySelectorAll('.ojo'), { scaleY: [1, 0.1, 1], duration: 220, loop: true, loopDelay: 3600 });
  animate(createDrawable('.circuitos path'), { draw: ['0 0', '0 1'], duration: 1600, delay: stagger(130), ease: 'inOutQuad' });

  bicho.addEventListener('click', () => {
    bicho.dataset.animo = 'feliz';
    animate(bicho, { translateY: [0, -34, 0], rotate: [0, -6, 6, 0], duration: 750, ease: 'outQuad' });
    animate(parte('.brazo'), { rotate: [0, -24, 10, 0], duration: 700 });
  });
}

// 3D: la escena y las tarjetas se inclinan hacia el puntero (solo con ratón).
if (!calma && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const raiz = document.documentElement.style;
  const entre = (n) => Math.max(-1, Math.min(1, n));
  addEventListener('pointermove', (ev) => {
    raiz.setProperty('--mx', entre((ev.clientX / innerWidth) * 2 - 1).toFixed(3));
    raiz.setProperty('--my', entre((ev.clientY / innerHeight) * 2 - 1).toFixed(3));
  }, { passive: true });

  document.querySelectorAll('.inclinable').forEach((tarjeta) => {
    const fuerza = tarjeta.classList.contains('juego') ? 5 : 11;
    tarjeta.addEventListener('pointermove', (ev) => {
      const r = tarjeta.getBoundingClientRect();
      tarjeta.style.setProperty('--ry', `${(entre((ev.clientX - r.left) / r.width * 2 - 1) * fuerza).toFixed(2)}deg`);
      tarjeta.style.setProperty('--rx', `${(entre((ev.clientY - r.top) / r.height * 2 - 1) * -fuerza).toFixed(2)}deg`);
    });
    tarjeta.addEventListener('pointerleave', () => {
      tarjeta.style.removeProperty('--rx');
      tarjeta.style.removeProperty('--ry');
    });
  });
}

revisar(casos[0], 700);

// Recorrido: la pantalla fija cambia según el paso que se está leyendo.
const pantalla = document.querySelector('.pantalla');
const pasos = [...document.querySelectorAll('.paso')];
const casillas = [...pantalla.querySelectorAll('.rejilla i')];
let cifrado;

function escena(n) {
  pantalla.dataset.ver = String(n);
  asomada.dataset.animo = ['alerta', 'tranquila', 'alerta', 'feliz'][n];
  if (!calma) animate(asomada, { translateY: [14, 0], duration: 450, ease: 'outBack' });
  pasos.forEach((p, i) => p.classList.toggle('activo', i === n));
  clearInterval(cifrado);
  casillas.forEach((c) => c.classList.remove('cifrado'));
  if (calma) return n === 2 && casillas.forEach((c) => c.classList.add('cifrado'));
  if (n === 1) animate(pantalla.querySelector('.barrido i'), { width: ['0%', '100%'], duration: 1600, ease: 'inOutQuad' });
  if (n === 2) {
    let i = 0;
    cifrado = setInterval(() => {
      casillas[i++].classList.add('cifrado');
      if (i === casillas.length) clearInterval(cifrado);
    }, 90);
  }
}

document.documentElement.classList.add('con-guion');
escena(0);
// En pantallas angostas la ilustración ocupa arriba, así que el paso activo se mide más abajo.
const franja = matchMedia('(max-width: 56rem)').matches ? '-75% 0px -20% 0px' : '-45% 0px -45% 0px';
const vigia = new IntersectionObserver((entradas) => {
  entradas.filter((e) => e.isIntersecting).forEach((e) => escena(Number(e.target.dataset.paso)));
}, { rootMargin: franja });
pasos.forEach((p) => vigia.observe(p));

// Reto: tocar las tres partes tramposas del mensaje.
const reto = document.querySelector('.reto');
const pistas = [...reto.querySelectorAll('.pista')];
const celdas = [...reto.querySelectorAll('.celdas i')];
const dictamen = reto.querySelector('.dictamen');
const otra = reto.querySelector('.otra');
const juego = reto.querySelector('.juego');
let cazadas = 0;
reto.hidden = false;

function festejar() {
  for (let i = 0; i < 18; i += 1) {
    const chispa = juego.appendChild(Object.assign(document.createElement('i'), { className: 'chispa' }));
    const angulo = (i / 18) * Math.PI * 2;
    animate(chispa, {
      translateX: Math.cos(angulo) * (90 + (i % 3) * 45),
      translateY: Math.sin(angulo) * (90 + (i % 3) * 45),
      translateZ: (i % 3) * 90,
      rotateY: 360, opacity: [1, 0], duration: 900, ease: 'outCubic',
      onComplete: () => chispa.remove(),
    });
  }
  animate(juez, { translateY: [0, -30, 0, -16, 0], duration: 900 });
}

pistas.forEach((pista) => pista.addEventListener('click', () => {
  if (pista.classList.contains('cazada')) return;
  const trampa = pista.dataset.trampa === '1';
  pista.classList.add(trampa ? 'cazada' : 'inocente');
  if (trampa) celdas[cazadas++].classList.add('llena');
  const completo = cazadas === celdas.length;
  juez.dataset.animo = completo ? 'feliz' : trampa ? 'alerta' : 'tranquila';
  dictamen.textContent = `${pista.dataset.dice} ${completo ? T.todas : T.llevas(cazadas)}`;
  if (calma) otra.hidden = !completo;
  else if (completo) { otra.hidden = false; festejar(); }
  else animate(juez, trampa ? { rotate: [0, -7, 7, 0], duration: 450 } : { translateY: [0, -8, 0], duration: 350 });
}));

otra.addEventListener('click', () => {
  cazadas = 0;
  pistas.forEach((p) => p.classList.remove('cazada', 'inocente'));
  celdas.forEach((i) => i.classList.remove('llena'));
  juez.dataset.animo = 'tranquila';
  dictamen.textContent = T.llevas(0);
  otra.hidden = true;
});

// En el cierre, la abeja pequeña recorre su rastro.
const mosca = document.querySelector('.mosca');
const cuerpo = document.createElementNS('http://www.w3.org/2000/svg', 'g');
cuerpo.append(...document.querySelector('.zumbona').cloneNode(true).childNodes);
cuerpo.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
mosca.append(cuerpo);
const mirar = (lado) => cuerpo.setAttribute('transform', `scale(${lado} 1) translate(-50 -48)`);
mirar(1);
if (calma) {
  mosca.setAttribute('transform', 'translate(940 150)');
} else {
  let antes = 0;
  const camino = createMotionPath('.rastro');
  animate(mosca, {
    translateX: camino.translateX,
    translateY: camino.translateY,
    duration: 7000,
    loop: true,
    alternate: true,
    ease: 'inOutSine',
    autoplay: onScroll({ target: '.cierre' }),
    onUpdate: () => {
      const x = mosca.getCTM()?.e ?? 0;
      if (Math.abs(x - antes) > 0.5) mirar(x > antes ? 1 : -1);
      antes = x;
    },
  });
}

if (!calma) {
  const titulo = document.querySelector('.hero h1');
  titulo.setAttribute('aria-label', titulo.textContent);
  titulo.replaceChildren(...titulo.textContent.split(' ').flatMap((texto) => {
    const palabra = Object.assign(document.createElement('span'), { className: 'palabra', textContent: texto });
    palabra.setAttribute('aria-hidden', 'true');
    return [palabra, ' '];
  }));
  animate(titulo.querySelectorAll('.palabra'), { opacity: [0, 1], translateY: ['0.6em', '0em'], rotate: [4, 0], delay: stagger(70), duration: 700, ease: 'outCubic' });

  document.querySelectorAll('.fila').forEach((fila, i) => {
    // Repite las frases para que la fila siga llenando el ancho mientras se desplaza.
    fila.append(...[...fila.children].map((frase) => frase.cloneNode(true)));
    animate(fila, {
      translateX: i ? [-240, 0] : [0, -420],
      ease: 'linear',
      autoplay: onScroll({ target: '.cinta', enter: 'bottom top', leave: 'top bottom', sync: true }),
    });
  });
}

// Clips de la abejita: se descargan y se reproducen solo cuando están a la vista.
// Con movimiento reducido se queda la imagen fija.
if (!calma) {
  const vigia = new IntersectionObserver((vistos) => vistos.forEach(({ target: clip, isIntersecting }) => {
    if (isIntersecting) clip.play().catch(() => {});
    else clip.pause();
  }), { rootMargin: '150px' });
  document.querySelectorAll('video.flow').forEach((clip) => vigia.observe(clip));
}

// Menú principal: submenús que se abren con clic o teclado y se cierran con Escape o al salir.
const barra = document.querySelector('.barra');
const abrirMenu = barra.querySelector('.abrir-menu');
const despliegues = [...barra.querySelectorAll('.despliega')];
const cerrarSub = (salvo) => despliegues.forEach((b) => b !== salvo && b.setAttribute('aria-expanded', 'false'));
despliegues.forEach((boton) => {
  boton.addEventListener('click', () => {
    const abrir = boton.getAttribute('aria-expanded') !== 'true';
    cerrarSub(boton);
    boton.setAttribute('aria-expanded', String(abrir));
  });
});
abrirMenu.addEventListener('click', () => {
  const abrir = !barra.classList.contains('abierta');
  barra.classList.toggle('abierta', abrir);
  abrirMenu.setAttribute('aria-expanded', String(abrir));
  if (!abrir) cerrarSub();
});
const cerrarTodo = () => {
  cerrarSub();
  barra.classList.remove('abierta');
  abrirMenu.setAttribute('aria-expanded', 'false');
};
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const abierto = despliegues.find((b) => b.getAttribute('aria-expanded') === 'true');
  cerrarTodo();
  abierto?.focus();
});
addEventListener('click', (e) => { if (!barra.contains(e.target)) cerrarTodo(); });
barra.addEventListener('focusout', (e) => { if (!barra.contains(e.relatedTarget)) cerrarSub(); });
barra.querySelectorAll('nav a').forEach((a) => a.addEventListener('click', cerrarTodo));

// Video: capítulos que saltan al caso.
const peli = document.querySelector('.peli');
const antesala = document.querySelector('.antesala');
const capitulos = [...document.querySelectorAll('.capitulos button')];
// El servidor no permite pedir partes del archivo, así que para poder saltar se descarga
// el video completo (2 MB) la primera vez que alguien lo reproduce.
let enMemoria;
const cargarVideo = () => (enMemoria ??= fetch(peli.querySelector('source').src)
  .then((r) => r.blob())
  .then((archivo) => new Promise((listo) => {
    peli.addEventListener('loadedmetadata', listo, { once: true });
    peli.src = URL.createObjectURL(archivo);
  }))
  .catch(() => {}));
// Antes de reproducir, la abejita invita a ver el video; al empezar se quita.
antesala.hidden = false;
antesala.addEventListener('click', () => { void ir(0); peli.focus(); });
peli.addEventListener('play', () => {
  antesala.querySelector('video').pause();
  antesala.remove();
}, { once: true });
const ir = (t) => cargarVideo().then(() => {
  if (t !== undefined) peli.currentTime = t;
  return peli.play().catch(() => {});
});
peli.addEventListener('play', () => { if (!enMemoria) { peli.pause(); void ir(); } });
capitulos.forEach((boton) => boton.addEventListener('click', () => void ir(Number(boton.dataset.t))));
peli.addEventListener('timeupdate', () => {
  const actual = capitulos.filter((b) => peli.currentTime >= Number(b.dataset.t) - 0.5).pop();
  capitulos.forEach((b) => b.setAttribute('aria-current', String(b === actual)));
});

// Noticias: titulares recientes desde la API de Cibra; si falla, quedan los enlaces a las fuentes.
const noticias = document.querySelector('.noticias');
const lista = noticias.querySelector('.titulares');
const fecha = new Intl.DateTimeFormat(idioma, { day: 'numeric', month: 'long', year: 'numeric' });
fetch(noticias.dataset.api, { signal: AbortSignal.timeout(8000) })
  .then((r) => (r.ok ? r.json() : null))
  .then((datos) => {
    const items = (datos?.items ?? []).filter((n) => /^https:\/\//.test(n.url)).slice(0, 6);
    if (!items.length) return;
    lista.replaceChildren(...items.map((n) => {
      const li = document.createElement('li');
      const a = Object.assign(document.createElement('a'), { href: n.url, rel: 'noopener' });
      const medio = Object.assign(document.createElement('span'), { className: 'medio' });
      medio.append(Object.assign(document.createElement('b'), { textContent: n.source }), ` ${fecha.format(new Date(n.published))}`);
      a.append(medio, Object.assign(document.createElement('strong'), { textContent: n.title }), lista.querySelector('.flecha').cloneNode(true));
      li.append(a);
      return li;
    }));
  })
  .catch(() => {});

// Planes: pago mensual o anual. El descuento anual se cambia aquí.
const DESCUENTO_ANUAL = 0.2;
const pesos = (n) => n.toLocaleString(idioma);
const signo = "$\u00a0";
const anual = (mensual) => Math.round((mensual * 12 * (1 - DESCUENTO_ANUAL)) / 1000) * 1000;
const periodo = document.querySelector('.periodo');
const precios = [...document.querySelectorAll('.precio[data-mensual]')];
document.querySelector('[data-descuento]').textContent = Math.round(DESCUENTO_ANUAL * 100);
function cobrar(modo) {
  periodo.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.periodo === modo)));
  precios.forEach((precio) => {
    const mensual = Number(precio.dataset.mensual);
    const th = precio.closest('th');
    const ahorro = mensual * 12 - anual(mensual);
    const porMes = Math.round(anual(mensual) / 12);
    precio.querySelector('.cifra').textContent = pesos(modo === 'anio' ? anual(mensual) : mensual);
    th.querySelector('.mes').textContent = modo === 'anio' ? T.anio : T.mes;
    let texto = '';
    if (modo === 'anio' && mensual) {
      texto = T.equivale(signo + pesos(porMes), signo + pesos(ahorro));
      if (th.classList.contains('total')) texto += T.persona(signo + pesos(Math.ceil(porMes / 5 / 100) * 100));
    }
    th.querySelector('.equivale').textContent = texto;
  });
}
periodo.addEventListener('click', (e) => {
  const boton = e.target.closest('button');
  if (boton) cobrar(boton.dataset.periodo);
});
periodo.hidden = false;

// Soporte: el reporte llega por correo al equipo, a través de la API de Cibra.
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
