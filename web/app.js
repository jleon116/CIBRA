import { animate, createDrawable, createTimeline, stagger } from './vendor/anime.esm.min.js';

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

if (!calma) {
  const titulo = document.querySelector('.hero h1');
  titulo.setAttribute('aria-label', titulo.textContent);
  titulo.replaceChildren(...titulo.textContent.split(' ').flatMap((texto) => {
    const palabra = Object.assign(document.createElement('span'), { className: 'palabra', textContent: texto });
    palabra.setAttribute('aria-hidden', 'true');
    return [palabra, ' '];
  }));
  animate(titulo.querySelectorAll('.palabra'), { opacity: [0, 1], translateY: ['0.6em', '0em'], rotate: [4, 0], delay: stagger(70), duration: 700, ease: 'outCubic' });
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

// La frase grande se ilumina palabra por palabra mientras bajas.
const frase = document.querySelector('.frase-grande');
if (frase && !calma) {
  const palabras = frase.textContent.trim().split(/\s+/).map((texto) => {
    const s = document.createElement('span');
    s.className = 'palabra';
    s.textContent = texto;
    return s;
  });
  frase.replaceChildren(...palabras.flatMap((s, i) => (i ? [' ', s] : [s])));
  let pendiente = false;
  const pinta = () => {
    pendiente = false;
    const r = frase.getBoundingClientRect();
    const avance = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (innerHeight * 0.55)));
    const n = Math.round(avance * palabras.length);
    palabras.forEach((s, i) => s.classList.toggle('luz', i < n));
  };
  addEventListener('scroll', () => { if (!pendiente) { pendiente = true; requestAnimationFrame(pinta); } }, { passive: true });
  pinta();
}

// Soporte por plan: el escudo suma una capa por plan y la lista marca lo incluido.
const capas = document.querySelector('.capas');
if (capas) {
  const planes = capas.querySelector('.capas-planes');
  const botones = [...planes.querySelectorAll('button')];
  const anillos = [...capas.querySelectorAll('.anillo')];
  const ayudas = [...capas.querySelectorAll('.ayudas li')];
  const resumen = capas.querySelector('.capas-resumen');
  const nombres = ['CIBRA Free', 'CIBRA Plus', 'CIBRA Total'];
  let actual = -1;
  const elige = (nivel, anima = true) => {
    const antes = actual;
    actual = nivel;
    capas.dataset.nivel = nivel;
    botones.forEach((b, i) => b.setAttribute('aria-pressed', String(i === nivel)));
    anillos.forEach((a, i) => {
      a.classList.toggle('encendido', i <= nivel);
      a.classList.remove('dibuja');
      if (anima && !calma && i <= nivel && i > antes) { void a.getBBox(); a.classList.add('dibuja'); }
    });
    let n = 0, k = 0;
    ayudas.forEach((li) => {
      const desde = Number(li.dataset.desde);
      const dentro = desde <= nivel;
      if (dentro) n++;
      li.classList.toggle('fuera', !dentro);
      li.classList.remove('entra');
      if (anima && !calma && dentro && desde > antes) { void li.offsetWidth; li.style.setProperty('--i', k++); li.classList.add('entra'); }
    });
    resumen.textContent = ingles ? `${nombres[nivel]} includes ${n} of ${ayudas.length}.` : `${nombres[nivel]} incluye ${n} de ${ayudas.length}.`;
  };
  let tocado = false;
  planes.hidden = false;
  botones.forEach((b, i) => b.addEventListener('click', () => { tocado = true; elige(i); }));
  elige(2, false);
  if (!calma) {
    const vigia = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      vigia.disconnect();
      if (tocado) return;
      actual = -1;
      elige(0);
      setTimeout(() => { if (!tocado) elige(1); }, 1100);
      setTimeout(() => { if (!tocado) elige(2); }, 2200);
    }, { threshold: 0.45 });
    vigia.observe(capas);
  }
}

// Cifras: cada una trae una pequeña muestra de lo que significa. Se anima al
// aparecer y se repite al pasar el puntero o tocar la tarjeta.
const datos = document.querySelector('.datos');
if (datos) {
  const svgNS = "http://www.w3.org/2000/svg";
  const el = (tag, clase, vars = {}) => {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    for (const [k, v] of Object.entries(vars)) n.style.setProperty(k, v);
    return n;
  };
  const persona = () => {
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const c = document.createElementNS(svgNS, "circle");
    c.setAttribute("cx", "12"); c.setAttribute("cy", "7.5"); c.setAttribute("r", "4");
    const p = document.createElementNS(svgNS, "path");
    p.setAttribute("d", "M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5z");
    svg.append(c, p);
    return svg;
  };
  const muestras = {
    precio: () => {
      const b = el("div", "barras");
      for (const [n, v] of [["Free", 0], ["Plus", 9.9], ["Total", 19.9]]) {
        const s = el("span", "", { "--h": v / 19.9 });
        const t = el("small"); t.textContent = n;
        s.append(el("i"), t); b.append(s);
      }
      return b;
    },
    peso: () => { const c = el("div", "carga"); c.append(el("i")); return c; },
    motores: () => { const m = el("div", "motores"); for (let i = 0; i < 70; i++) m.append(el("i", "", { "--i": i })); return m; },
    personas: () => { const g = el("div", "gente"); for (let i = 0; i < 5; i++) { const s = el("span", "", { "--i": i }); s.append(persona()); g.append(s); } return g; },
  };
  const coma = ingles ? '.' : ',';
  const tarjetas = [...datos.querySelectorAll('li[data-muestra]')].map((li) => {
    const m = document.createElement('div');
    m.className = 'muestra';
    m.setAttribute('aria-hidden', 'true');
    m.append(muestras[li.dataset.muestra]());
    li.querySelector('strong').after(m);
    const strong = li.querySelector('strong');
    const final = strong.textContent;
    const partes = final.match(/^(\D*?)(\d+(?:[.,]\d+)?)(.*)$/);
    strong.setAttribute('aria-label', final);
    return { li, strong, final, partes };
  });

  const cuenta = ({ strong, final, partes }) => {
    if (!partes || calma) return;
    const [, antes, num, despues] = partes;
    const meta = parseFloat(num.replace(',', '.'));
    if (!meta) return;
    const decimales = (num.split(/[.,]/)[1] || '').length;
    const inicio = performance.now();
    const paso = (t) => {
      const p = Math.min(1, (t - inicio) / 1100);
      const v = meta * (1 - (1 - p) ** 3);
      strong.textContent = p < 1 ? antes + v.toFixed(decimales).replace('.', coma) + despues : final;
      if (p < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  };

  const enciende = (t) => {
    t.li.classList.remove('vivo');
    void t.li.offsetWidth;
    t.li.classList.add('vivo');
    cuenta(t);
  };

  if (calma) tarjetas.forEach((t) => t.li.classList.add('vivo'));
  else {
    new IntersectionObserver((entradas, obs) => {
      if (!entradas.some((e) => e.isIntersecting)) return;
      obs.disconnect();
      tarjetas.forEach((t, i) => setTimeout(() => enciende(t), i * 120));
    }, { threshold: 0.4 }).observe(datos);
    const fino = matchMedia('(hover: hover) and (pointer: fine)').matches;
    tarjetas.forEach((t) => {
      let ultima = 0;
      const repite = () => { if (performance.now() - ultima > 1300) { ultima = performance.now(); enciende(t); } };
      t.li.addEventListener(fino ? 'pointerenter' : 'click', repite);
    });
  }
}
