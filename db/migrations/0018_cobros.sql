-- 0018 · Cobros en el circuito (sección Cobros del panel): métodos del circuito, anulación de cobros con motivo,
-- nota y clave de idempotencia. Solo añade: columnas que admiten nulo, valores nuevos en dos CHECK y dos transiciones
-- nuevas del pago. No cambia ni borra ninguna fila. Vuelta atrás: db/revertir/0018_cobros.sql.
--
-- - tarjeta_tpv: tarjeta cobrada con el datáfono del circuito (no pasa por Stripe). otro: cualquier otro medio.
-- - anulado: un cobro manual mal registrado no se borra; se anula con motivo y deja de contar (como un fallido).
--   Solo desde confirmado o pendiente_verificacion, solo cobros que no son de Stripe (esos van por reembolso) y sin
--   reembolsos. Es un estado final. Quién lo anuló queda en anulado_por y en el historial (evento, cambio de estado).
-- - clave_idempotencia: la genera el móvil para cada intento de cobro; repetir la petición devuelve el mismo pago.

ALTER TABLE pago DROP CONSTRAINT pago_metodo_check;
ALTER TABLE pago ADD CONSTRAINT pago_metodo_check CHECK (metodo IN (
  'stripe_tarjeta', 'stripe_bizum', 'stripe_otro', 'bizum_manual', 'transferencia', 'efectivo', 'tarjeta_tpv', 'otro'));

ALTER TABLE pago DROP CONSTRAINT pago_estado_check;
ALTER TABLE pago ADD CONSTRAINT pago_estado_check CHECK (estado IN (
  'pendiente_verificacion', 'confirmado', 'fallido', 'reembolsado_parcial', 'reembolsado', 'anulado'));

ALTER TABLE pago ADD COLUMN clave_idempotencia uuid UNIQUE;
ALTER TABLE pago ADD COLUMN nota text CHECK (char_length(nota) <= 300);
ALTER TABLE pago ADD COLUMN anulado_en timestamptz;
ALTER TABLE pago ADD COLUMN anulado_por text CHECK (anulado_por ~ '^admin:[0-9a-f-]{36}$');
ALTER TABLE pago ADD COLUMN motivo_anulacion text CHECK (char_length(motivo_anulacion) <= 300);
ALTER TABLE pago ADD CONSTRAINT pago_anulado CHECK (
  (estado = 'anulado') = (anulado_en IS NOT NULL)
  AND (estado <> 'anulado' OR (anulado_por IS NOT NULL AND motivo_anulacion IS NOT NULL AND btrim(motivo_anulacion) <> '')));

COMMENT ON COLUMN pago.clave_idempotencia IS 'Clave del intento de cobro desde el panel: la misma clave nunca crea dos pagos.';
COMMENT ON COLUMN pago.nota IS 'Nota opcional del cobro (sin datos bancarios ni de tarjeta).';

-- Transiciones de pago (0003) más la anulación.
CREATE OR REPLACE FUNCTION transicion_pago() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.estado = OLD.estado THEN RETURN NEW; END IF;
  PERFORM exigir_transicion('pago', CASE WHEN TG_OP = 'UPDATE' THEN OLD.estado END, NEW.estado, ARRAY[
    '(nuevo)>confirmado', '(nuevo)>pendiente_verificacion', '(nuevo)>fallido',
    'pendiente_verificacion>confirmado', 'pendiente_verificacion>fallido',
    'confirmado>reembolsado_parcial', 'confirmado>reembolsado', 'reembolsado_parcial>reembolsado',
    'confirmado>anulado', 'pendiente_verificacion>anulado']);
  IF NEW.estado IN ('reembolsado_parcial', 'reembolsado') AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'El estado reembolsado lo pone el registro del reembolso, no se pone a mano' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.estado = 'anulado' THEN
    IF NEW.metodo LIKE 'stripe\_%' THEN
      RAISE EXCEPTION 'Un pago de Stripe no se anula: se reembolsa' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM reembolso WHERE pago_id = NEW.id AND estado IN ('pendiente', 'emitido')) THEN
      RAISE EXCEPTION 'El pago % tiene reembolsos: no se puede anular', NEW.codigo USING ERRCODE = 'check_violation';
    END IF;
    NEW.anulado_en := coalesce(NEW.anulado_en, now());
  END IF;
  IF NEW.estado = 'confirmado' THEN
    NEW.confirmado_en := coalesce(NEW.confirmado_en, now());
    NEW.recibido_en := coalesce(NEW.recibido_en, NEW.confirmado_en);
  END IF;
  RETURN NEW;
END
$$;

-- Lo comprometido en una inscripción (0003): un pago anulado deja de contar, igual que uno fallido.
CREATE OR REPLACE FUNCTION inscripcion_comprometido_cent(p_inscripcion uuid) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT sum(a.importe_cent) FROM aplicacion_pago a JOIN pago p ON p.id = a.pago_id
                   WHERE a.inscripcion_id = p_inscripcion AND p.estado NOT IN ('fallido', 'anulado')), 0)::int
       + inscripcion_credito_cent(p_inscripcion)
$$;

-- Límites de aplicacion_pago (0003), con el pago anulado tratado como fallido.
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
  IF vieja_insc = NEW.inscripcion_id AND p.estado NOT IN ('fallido', 'anulado') THEN
    comprometido := comprometido - viejo_importe;
  END IF;
  IF p.estado NOT IN ('fallido', 'anulado') AND comprometido + NEW.importe_cent > precio THEN
    RAISE EXCEPTION 'Lo aplicado a la inscripción (% + % céntimos) supera su precio (% céntimos)',
      comprometido, NEW.importe_cent, precio USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
