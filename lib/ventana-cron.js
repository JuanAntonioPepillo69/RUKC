// Ventana de los crons frecuentes del bot (/api/wa/programador y /api/wa/pendientes).
//
// Por qué existe: Neon (plan Free, 100 CU-horas al mes por proyecto) solo suspende la base de datos tras 5 minutos sin
// consultas. Con los dos crons cada 5 y 10 minutos, día y noche, la base no dormía nunca: 0,25 CU x 24 h = 6 CU-horas
// al día, unas 180 al mes. El 29-11-2026 se agotó la cuota y la web dejó de vender (catálogo, borradores y pago dan
// 503) hasta el reinicio del día 1.
//
// Ahora los dos crons van cada 15 minutos a la vez (vercel.json), así que comparten cada despertar, y fuera de esta
// ventana salen sin tocar la base de datos. De todos modos no hacían nada de noche: la cola manda de 9:30 a 21:30
// (bot_settings) y lo atrasado se contesta por la mañana. La ventana es más ancha que ese horario para que cambiarlo en
// bot_settings no obligue a tocar esto. Consumo esperado: unas 40 CU-horas al mes entre los dos.
export const VENTANA_CRON = { desde: 8, hasta: 23 };   // horas de Madrid: de 08:00 a 22:59

const horaMadrid = (ahora) =>
  Number(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(ahora));

/** true si el cron debe salir sin hacer nada (y sin despertar la base de datos). */
export function fueraDeVentanaCron(ahora = new Date()) {
  const h = horaMadrid(ahora);
  return h < VENTANA_CRON.desde || h >= VENTANA_CRON.hasta;
}
