// Aplica un script de vuelta atrás de db/revertir/ en una sola transacción (si algo falla, no cambia nada).
// Uso: node --env-file=.env db/revertir/aplicar.mjs 0018_cobros.sql
// Usa DATABASE_URL_MIGRACIONES (rol rukc_migraciones, conexión directa, sin -pooler).
import { Pool } from '@neondatabase/serverless';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const nombre = process.argv[2];
if (!/^\d{4}_[a-z0-9_]+\.sql$/.test(nombre || '')) {
  console.error('Indica el script: node db/revertir/aplicar.mjs NNNN_descripcion.sql');
  process.exit(1);
}
const url = process.env.DATABASE_URL_MIGRACIONES;
if (!url) { console.error('Falta DATABASE_URL_MIGRACIONES.'); process.exit(1); }

const sql = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), nombre), 'utf8');
const pool = new Pool({ connectionString: url });
const db = await pool.connect();
let codigo = 0;
try {
  await db.query('BEGIN');
  await db.query(sql);
  await db.query('COMMIT');
  console.log(`${nombre} revertida.`);
} catch (e) {
  await db.query('ROLLBACK').catch(() => {});
  console.error(`No se ha revertido nada: ${e.message}`);
  codigo = 1;
} finally {
  db.release();
  await pool.end();
}
process.exit(codigo);
