-- Landing de anuncios: la ronda que anuncia pasa sola a la siguiente cuando pasa la fecha de la carrera. Si se acaban
-- las plazas antes, el equipo puede adelantar el cambio desde el panel (Rondas): al momento o en una fecha concreta.
-- landing_hasta = desde cuándo esta ronda deja de salir en la landing (null: hasta el día de la carrera).
ALTER TABLE ronda ADD COLUMN landing_hasta timestamptz;
COMMENT ON COLUMN ronda.landing_hasta IS 'Desde cuándo la ronda deja de anunciarse en la landing de anuncios; null = hasta el día de la carrera.';
