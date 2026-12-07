-- 0021 · Mensajes post-R2 (sección temporal del panel, diciembre 2026). Solo añade dos tablas nuevas; no toca ninguna
-- existente. Es TEMPORAL: después de la R3 se quita la sección y una migración posterior borra estas tablas (lo que
-- tiene que quedar, el precio rebajado de la inscripción de la R3, ya está en inscripcion y en su historial).
-- Vuelta atrás: db/revertir/0021_mensajes_post_r2.sql.
--
-- - mensaje_post_r2: una fila por piloto que corrió la R2. Guarda lo que John decide (sanción, línea personal, texto
--   editado), cuándo marcó el mensaje como enviado (= se le ofreció el descuento de 10 €) y cuándo se aplicó el
--   descuento a su inscripción de la R3 (precio 99 → 89; en el circuito paga 10 € menos).
-- - mensaje_post_r2_ajuste: una sola fila con los datos globales (fecha de cierre y plazas, si John las fija a mano).

CREATE TABLE mensaje_post_r2 (
  persona_id              uuid PRIMARY KEY REFERENCES persona (id) ON DELETE RESTRICT,
  sancion                 text NOT NULL DEFAULT 'limpio' CHECK (sancion IN ('limpio', 'sancionado', 'por_revisar')),
  texto_sancion           text CHECK (char_length(texto_sancion) <= 300),
  linea_personal          text CHECK (char_length(linea_personal) <= 500),
  mensaje_editado         text CHECK (char_length(mensaje_editado) <= 3000),
  enviado_en              timestamptz,
  descuento_inscripcion_id uuid REFERENCES inscripcion (id) ON DELETE RESTRICT,
  descuento_aplicado_en   timestamptz,
  nota                    text CHECK (char_length(nota) <= 300),
  creado_en               timestamptz NOT NULL DEFAULT now(),
  actualizado_en          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mensaje_post_r2_sancion CHECK (sancion <> 'sancionado' OR (texto_sancion IS NOT NULL AND btrim(texto_sancion) <> '')),
  CONSTRAINT mensaje_post_r2_descuento CHECK ((descuento_inscripcion_id IS NULL) = (descuento_aplicado_en IS NULL))
);

CREATE TABLE mensaje_post_r2_ajuste (
  id             boolean PRIMARY KEY DEFAULT true CHECK (id),
  fecha_cierre   text NOT NULL DEFAULT 'jueves 10' CHECK (char_length(fecha_cierre) BETWEEN 1 AND 40),
  plazas         smallint CHECK (plazas BETWEEN 0 AND 200),   -- NULL = las que da la base (regla del 18 %)
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO mensaje_post_r2_ajuste DEFAULT VALUES;

CREATE TRIGGER mensaje_post_r2_actualizado_en BEFORE UPDATE ON mensaje_post_r2 FOR EACH ROW EXECUTE FUNCTION set_actualizado_en();
CREATE TRIGGER mensaje_post_r2_ajuste_actualizado_en BEFORE UPDATE ON mensaje_post_r2_ajuste FOR EACH ROW EXECUTE FUNCTION set_actualizado_en();
CREATE TRIGGER mensaje_post_r2_evento AFTER INSERT OR UPDATE ON mensaje_post_r2
  FOR EACH ROW EXECUTE FUNCTION registrar_evento('sancion,enviado_en,descuento_aplicado_en', 'persona_id');

REVOKE DELETE, TRUNCATE ON mensaje_post_r2, mensaje_post_r2_ajuste FROM rukc_app;
