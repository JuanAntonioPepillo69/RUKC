-- Vuelta atrás de db/migrations/0018_cobros.sql. No está en migrations/ porque db/migrar.mjs aplicaría todo lo que hay ahí.
-- Uso (con el rol rukc_migraciones, conexión directa): psql "$DATABASE_URL_MIGRACIONES" -1 -f db/revertir/0018_cobros.sql
-- o node --env-file=.env db/revertir/aplicar.mjs 0018_cobros.sql
-- Se niega a seguir si ya hay cobros que usan lo que añadió la 0018 (pagos anulados o con los métodos nuevos):
-- esos datos no caben en el esquema anterior y no se pierden sin querer.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pago WHERE estado = 'anulado' OR metodo IN ('tarjeta_tpv', 'otro')) THEN
    RAISE EXCEPTION 'Hay pagos anulados o con método tarjeta_tpv/otro: revísalos antes de revertir la 0018';
  END IF;
END
$$;

-- Funciones tal como las dejó la 0003.
CREATE OR REPLACE FUNCTION transicion_pago() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.estado = OLD.estado THEN RETURN NEW; END IF;
  PERFORM exigir_transicion('pago', CASE WHEN TG_OP = 'UPDATE' THEN OLD.estado END, NEW.estado, ARRAY[
    '(nuevo)>confirmado', '(nuevo)>pendiente_verificacion', '(nuevo)>fallido',
    'pendiente_verificacion>confirmado', 'pendiente_verificacion>fallido',
    'confirmado>reembolsado_parcial', 'confirmado>reembolsado', 'reembolsado_parcial>reembolsado']);
  IF NEW.estado IN ('reembolsado_parcial', 'reembolsado') AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'El estado reembolsado lo pone el registro del reembolso, no se pone a mano' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.estado = 'confirmado' THEN
    NEW.confirmado_en := coalesce(NEW.confirmado_en, now());
    NEW.recibido_en := coalesce(NEW.recibido_en, NEW.confirmado_en);
  END IF;
  RETURN NEW;
END
$$;

CREATE OR REPLACE FUNCTION inscripcion_comprometido_cent(p_inscripcion uuid) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT sum(a.importe_cent) FROM aplicacion_pago a JOIN pago p ON p.id = a.pago_id
                   WHERE a.inscripcion_id = p_inscripcion AND p.estado <> 'fallido'), 0)::int
       + inscripcion_credito_cent(p_inscripcion)
$$;

CREATE OR REPLACE FUNCTION comprobar_aplicacion_pago() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  p pago;
  reembolsado integer;
  aplicado_pago integer;
  precio integer;
  comprometido integer;
  viejo_pago uuid;
  vieja_insc uuid;
  viejo_importe integer := 0;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    viejo_pago := OLD.pago_id; vieja_insc := OLD.inscripcion_id; viejo_importe := OLD.importe_cent;
  END IF;

  SELECT * INTO p FROM pago WHERE id = NEW.pago_id FOR UPDATE;
  SELECT coalesce(sum(importe_cent), 0) INTO reembolsado FROM reembolso WHERE pago_id = NEW.pago_id AND estado = 'emitido';
  SELECT coalesce(sum(importe_cent), 0) INTO aplicado_pago FROM aplicacion_pago
  WHERE pago_id = NEW.pago_id AND (pago_id, inscripcion_id) IS DISTINCT FROM (viejo_pago, vieja_insc);
  IF aplicado_pago + NEW.importe_cent > p.importe_cent - reembolsado THEN
    RAISE EXCEPTION 'Lo aplicado del pago % (% + % céntimos) supera su importe menos lo reembolsado (% céntimos)',
      p.codigo, aplicado_pago, NEW.importe_cent, p.importe_cent - reembolsado USING ERRCODE = 'check_violation';
  END IF;

  SELECT precio_cent INTO precio FROM inscripcion WHERE id = NEW.inscripcion_id FOR UPDATE;
  comprometido := inscripcion_comprometido_cent(NEW.inscripcion_id);
  IF vieja_insc = NEW.inscripcion_id AND p.estado <> 'fallido' THEN
    comprometido := comprometido - viejo_importe;
  END IF;
  IF p.estado <> 'fallido' AND comprometido + NEW.importe_cent > precio THEN
    RAISE EXCEPTION 'Lo aplicado a la inscripción (% + % céntimos) supera su precio (% céntimos)',
      comprometido, NEW.importe_cent, precio USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

ALTER TABLE pago DROP CONSTRAINT pago_anulado;
ALTER TABLE pago DROP COLUMN motivo_anulacion;
ALTER TABLE pago DROP COLUMN anulado_por;
ALTER TABLE pago DROP COLUMN anulado_en;
ALTER TABLE pago DROP COLUMN nota;
ALTER TABLE pago DROP COLUMN clave_idempotencia;

ALTER TABLE pago DROP CONSTRAINT pago_estado_check;
ALTER TABLE pago ADD CONSTRAINT pago_estado_check CHECK (estado IN (
  'pendiente_verificacion', 'confirmado', 'fallido', 'reembolsado_parcial', 'reembolsado'));
ALTER TABLE pago DROP CONSTRAINT pago_metodo_check;
ALTER TABLE pago ADD CONSTRAINT pago_metodo_check CHECK (metodo IN (
  'stripe_tarjeta', 'stripe_bizum', 'stripe_otro', 'bizum_manual', 'transferencia', 'efectivo'));

DELETE FROM _migraciones WHERE nombre = '0018_cobros.sql';
