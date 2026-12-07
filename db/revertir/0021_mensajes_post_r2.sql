-- Vuelta atrás de db/migrations/0021_mensajes_post_r2.sql (sección temporal Mensajes post-R2).
-- Uso: node --env-file=.env db/revertir/aplicar.mjs 0021_mensajes_post_r2.sql
-- Borra solo las dos tablas de la sección. Los descuentos ya aplicados se quedan: viven en inscripcion.precio_cent y en
-- el historial (evento). Las filas de evento de mensaje_post_r2 también se quedan (evento no se borra).
DROP TABLE IF EXISTS mensaje_post_r2;
DROP TABLE IF EXISTS mensaje_post_r2_ajuste;
DELETE FROM _migraciones WHERE nombre = '0021_mensajes_post_r2.sql';
