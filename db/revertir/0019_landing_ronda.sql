-- Vuelta atrás de db/migrations/0019_landing_ronda.sql. No está en migrations/ porque db/migrar.mjs aplicaría todo lo que hay ahí.
-- Uso: node --env-file=.env db/revertir/aplicar.mjs 0019_landing_ronda.sql
-- Se pierden los cambios de ronda programados para la landing: vuelve a salir la próxima ronda por fecha.
ALTER TABLE ronda DROP COLUMN landing_hasta;
