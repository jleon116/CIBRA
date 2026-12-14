import { animate, createTimeline, onScroll, stagger } from './vendor/anime.esm.min.js';

// Sin JavaScript se ve el primer mensaje; esto agrega los ejemplos y el movimiento.
const calma = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bicho = document.querySelector('.bicho');
const casos = [...document.querySelectorAll('.caso')];
const botones = [...document.querySelectorAll('.casos button')];
const parte = (nombre) => bicho.querySelector(nombre);
let revision;

document.querySelector('.casos').hidden = false;

// Marca una a una las señales del mensaje; la abejita reacciona al resultado.
function revisar(caso, espera = 0) {
  revision?.cancel();
  const marcas = [...caso.querySelectorAll('mark')];
  const razones = [...caso.querySelectorAll('li, .consejo')];
  marcas.forEach((m) => m.classList.remove('visto'));
  if (calma) return marcas.forEach((m) => m.classList.add('visto'));

  revision = createTimeline({ delay: espera });
  marcas.forEach((m, i) => revision.call(() => m.classList.add('visto'), 150 + i * 320));
  revision.add([caso.querySelector('.veredicto'), ...razones], {
    opacity: [0, 1], translateY: [8, 0], delay: stagger(110), duration: 350, ease: 'outQuad',
  }, 200);

  if (caso.dataset.veredicto === 'estafa') {
    revision.add(parte('.escudo'), { scale: [1, 1.16, 1], rotate: [0, -5, 0], duration: 650, ease: 'outBack' }, 250);
    revision.add(parte('.antena-izq'), { rotate: [0, -16, 0], duration: 500 }, 250);
    revision.add(parte('.antena-der'), { rotate: [0, 16, 0], duration: 500 }, 250);
  } else {
    revision.add(parte('.brazo'), { rotate: [0, -22, 8, -14, 0], duration: 900, ease: 'inOutSine' }, 250);
  }
}

botones.forEach((boton) => boton.addEventListener('click', () => {
  const n = Number(boton.dataset.caso);
  botones.forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
  casos.forEach((c, i) => { c.hidden = i !== n; });
  revisar(casos[n]);
}));

if (!calma) {
  // Entrada: la abejita aparece desde detrás del mensaje y saluda.
  animate(parte('.cuerpo-entero'), { translateY: [90, 0], opacity: [0, 1], duration: 900, ease: 'outBack' });
  animate(parte('.antena-izq'), { rotate: [-5, 5], duration: 1900, loop: true, alternate: true, ease: 'inOutSine', delay: 1900 });
  animate(parte('.antena-der'), { rotate: [5, -5], duration: 2300, loop: true, alternate: true, ease: 'inOutSine', delay: 1900 });
  animate(parte('.ojo'), { scaleY: [1, 0.1, 1], duration: 220, loop: true, loopDelay: 3600 });

  const brillo = parte('.brillo');
  addEventListener('pointermove', (e) => {
    const r = bicho.getBoundingClientRect();
    const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 3)) / 400));
    const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 400));
    brillo.setAttribute('transform', `translate(${(dx * 4).toFixed(1)} ${(dy * 4).toFixed(1)})`);
  }, { passive: true });

  bicho.addEventListener('click', () => {
    animate(parte('.cuerpo-entero'), { translateY: [0, -26, 0], duration: 600, ease: 'outQuad' });
    animate(parte('.brazo'), { rotate: [0, -24, 10, 0], duration: 600 });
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

// La abejita vuelve a aparecer en el cierre.
const despedida = bicho.cloneNode(true);
despedida.setAttribute('aria-hidden', 'true');
despedida.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
document.querySelector('.cierre .ancho').prepend(despedida);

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
    animate(fila, {
      translateX: i ? [-240, 0] : [0, -420],
      ease: 'linear',
      autoplay: onScroll({ target: '.cinta', enter: 'bottom top', leave: 'top bottom', sync: true }),
    });
  });

  animate(despedida.querySelector('.brazo'), { rotate: [0, -20, 6, 0], duration: 1100, loop: true, loopDelay: 1400, autoplay: onScroll({ target: '.cierre' }) });
}
