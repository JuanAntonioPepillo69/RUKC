// Crons frecuentes del bot: no pueden mantener Neon despierto día y noche (29-11-2026: cuota agotada, la web sin vender).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fueraDeVentanaCron } from '../lib/ventana-cron.js';

test('crons del bot: programador y pendientes a la vez, cada 15 minutos y solo de día', () => {
  const { crons } = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const de = (ruta: string) => crons.find((c: { path: string }) => c.path === ruta)?.schedule;
  assert.equal(de('/api/wa/programador'), de('/api/wa/pendientes'), 'mismo horario: comparten cada despertar de Neon');
  for (const c of crons) {
    const [min, hora] = c.schedule.split(' ');
    assert.ok(!/^\*\/([1-9])$/.test(min) && !/^\*\/1[0-4]$/.test(min) && min !== '*', `${c.path}: más de una vez cada 15 minutos`);
    if (min.startsWith('*/')) assert.notEqual(hora, '*', `${c.path}: un cron frecuente no puede correr toda la noche`);
  }
});

test('ventana de los crons: de 08:00 a 22:59 en Madrid, en invierno y en verano', () => {
  assert.equal(fueraDeVentanaCron(new Date('2026-12-01T06:59:00Z')), true);    // 07:59 Madrid
  assert.equal(fueraDeVentanaCron(new Date('2026-12-01T07:00:00Z')), false);   // 08:00
  assert.equal(fueraDeVentanaCron(new Date('2026-12-01T21:59:00Z')), false);   // 22:59
  assert.equal(fueraDeVentanaCron(new Date('2026-12-01T22:30:00Z')), true);    // 23:30
  assert.equal(fueraDeVentanaCron(new Date('2026-07-01T06:00:00Z')), false);   // 08:00 (verano)
  assert.equal(fueraDeVentanaCron(new Date('2026-07-01T21:00:00Z')), true);    // 23:00 (verano)
});
