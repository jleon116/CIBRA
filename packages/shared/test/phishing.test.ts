import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analyzeMessage, analyzeUrl, OFFICIAL_DOMAINS } from '../src/phishing.ts';

const verdict = (url: string) => analyzeUrl(url).verdict;

test('los dominios oficiales son seguros', () => {
  for (const d of Object.keys(OFFICIAL_DOMAINS)) assert.equal(verdict(`https://www.${d}/personas`), 'safe', d);
});

test('detecta suplantaciones', () => {
  for (const url of [
    'https://nequi-premios.example/x',
    'https://bancolombia.com.seguro-cliente.example',
    'https://banc0lombia.example',
    'https://bancolomba.example',
    'https://dav1plata-bloqueo.top',
    'http://192.168.10.4/nequi',
    'https://bit.ly/abc',
  ]) assert.equal(verdict(url), 'suspicious', url);
  assert.equal(analyzeUrl('https://malo.example', 'https://bancolombia.com@malo.example').verdict, 'suspicious');
});

test('no marca sitios normales', () => {
  for (const url of ['https://wikipedia.org', 'https://www.gov.co/tramites', 'https://equipo.example']) {
    assert.equal(verdict(url), 'unknown', url);
  }
});

test('analiza un mensaje de texto', () => {
  const r = analyzeMessage('URGENTE: su Nequi fue bloqueado. Ingrese su clave en nequi-premios.example/ya. Dudas: ana@correo.com');
  assert.deepEqual(r.links, ['nequi-premios.example/ya']);
  assert.equal(r.warnings.length, 2);
});

test('la lista de dominios oficiales coincide con la base de datos', () => {
  const dir = new URL('../../../supabase/migrations/', import.meta.url);
  const sql = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const inDb: Record<string, string> = {};
  for (const block of sql.matchAll(/insert into public\.official_domains[^;]+;/g)) {
    for (const [, domain, brand] of block[0].matchAll(/\('([^']+)',\s*'([^']+)'\)/g)) inDb[domain] = brand;
  }
  assert.deepEqual(inDb, OFFICIAL_DOMAINS);
});
