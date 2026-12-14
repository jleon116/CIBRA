import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatCOP } from '../src/plans.ts';
import { anonymizeUrl, sha256Hex } from '../src/url.ts';

test('quita credenciales, parámetros y fragmento', () => {
  assert.deepEqual(anonymizeUrl('HTTPS://ana:clave@Nequi-Premios.EXAMPLE./login?cel=3001234567#x'), {
    url: 'https://nequi-premios.example/login',
    domain: 'nequi-premios.example',
  });
});

test('oculta datos personales en la ruta', () => {
  assert.equal(
    anonymizeUrl('pagos.example/u/3001234567/ana%40correo.com/a8f3k2j9d0s7q1w6e5r4t3y2')?.url,
    'https://pagos.example/u/:id/:id/:id',
  );
});

test('usa el dominio real cuando el enlace finge otro con @', () => {
  assert.equal(anonymizeUrl('https://bancolombia.com@malo.example')?.domain, 'malo.example');
});

test('rechaza lo que no es un enlace web', () => {
  for (const bad of ['', 'hola mundo', 'file:///C:/x.txt', 'javascript:alert(1)', 'localhost']) {
    assert.equal(anonymizeUrl(bad), null, bad);
  }
});

test('sha256 y formato de pesos', async () => {
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(formatCOP(19900), '$ 19.900 COP');
});
