-- 0020 · Formulario de reserva: "¿Cómo nos has conocido?" (opcional). Solo añade una columna que admite nulo a
-- solicitud_inscripcion; no cambia ni borra nada. Va con número 0020 porque 0019 está reservado para la rama de la
-- landing (ronda.landing_hasta); el orden entre las dos da igual.
-- La web funciona sin esta migración: si falta la columna, el dato no se guarda y la reserva sigue (api/solicitud.js).
ALTER TABLE solicitud_inscripcion ADD COLUMN como_nos_conocio text
  CHECK (como_nos_conocio IN ('instagram_facebook', 'amigo', 'whatsapp', 'otro'));
