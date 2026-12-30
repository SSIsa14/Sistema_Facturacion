-- Los abonos anteriores conservan NULL en los tres campos nuevos.
ALTER TABLE public.abonos
  ADD COLUMN IF NOT EXISTS metodo_pago text,
  ADD COLUMN IF NOT EXISTS banco_transferencia text,
  ADD COLUMN IF NOT EXISTS pago_grupo_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'abonos_metodo_banco_valido'
      AND conrelid = 'public.abonos'::regclass
  ) THEN
    ALTER TABLE public.abonos
      ADD CONSTRAINT abonos_metodo_banco_valido CHECK (
        (metodo_pago IS NULL AND banco_transferencia IS NULL)
        OR (metodo_pago = 'efectivo' AND banco_transferencia IS NULL)
        OR (metodo_pago = 'transferencia' AND banco_transferencia IS NOT NULL
            AND banco_transferencia IN ('BAC', 'LAFISE', 'BANPRO'))
      );
  END IF;
END $$;

-- Un solo pago puede quedar repartido entre varias facturas. Toda la función
-- corre dentro de una transacción: si falta saldo o falla una escritura, no
-- queda ningún abono parcial. La factura específica usa la misma función.
CREATE OR REPLACE FUNCTION public.registrar_abono_cliente(
  p_cliente_id uuid,
  p_monto numeric,
  p_fecha date,
  p_metodo_pago text,
  p_banco_transferencia text DEFAULT NULL,
  p_factura_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_factura public.facturas%ROWTYPE;
  v_abono public.abonos%ROWTYPE;
  v_grupo uuid := gen_random_uuid();
  v_restante numeric := round(p_monto, 2);
  v_abonado numeric;
  v_pendiente numeric;
  v_aplicar numeric;
  v_aplicaciones jsonb := '[]'::jsonb;
BEGIN
  IF p_cliente_id IS NULL OR p_fecha IS NULL OR p_monto IS NULL
     OR p_monto <= 0 OR p_monto <> round(p_monto, 2) THEN
    RAISE EXCEPTION 'Ingresa un monto y una fecha válidos.';
  END IF;
  IF NOT COALESCE((
    (p_metodo_pago = 'efectivo' AND p_banco_transferencia IS NULL)
    OR (p_metodo_pago = 'transferencia' AND p_banco_transferencia IN ('BAC', 'LAFISE', 'BANPRO'))
  ), false) THEN
    RAISE EXCEPTION 'Selecciona efectivo o una transferencia a BAC, LAFISE o Banpro.';
  END IF;

  FOR v_factura IN
    SELECT f.* FROM public.facturas AS f
    WHERE f.cliente_id = p_cliente_id
      AND (p_factura_id IS NULL OR f.id = p_factura_id)
      AND f.tipo = 'credito'
      AND COALESCE(f.estado, '') <> 'pagado'
    ORDER BY f.fecha ASC, f.numero ASC, f.id ASC
    FOR UPDATE OF f
  LOOP
    SELECT COALESCE(SUM(a.monto), 0) INTO v_abonado
    FROM public.abonos AS a WHERE a.factura_id = v_factura.id;
    v_pendiente := GREATEST(round(v_factura.total - v_abonado, 2), 0);
    IF v_pendiente <= 0 THEN CONTINUE; END IF;

    v_aplicar := LEAST(v_restante, v_pendiente);
    INSERT INTO public.abonos
      (factura_id, monto, fecha, metodo_pago, banco_transferencia, pago_grupo_id)
    VALUES
      (v_factura.id, v_aplicar, p_fecha, p_metodo_pago, p_banco_transferencia, v_grupo)
    RETURNING * INTO v_abono;

    UPDATE public.facturas
    SET estado = CASE WHEN v_aplicar >= v_pendiente THEN 'pagado' ELSE 'abonado' END
    WHERE id = v_factura.id;

    v_aplicaciones := v_aplicaciones || jsonb_build_array(jsonb_build_object(
      'id', v_abono.id,
      'factura_id', v_factura.id,
      'numero', v_factura.numero,
      'monto', v_aplicar,
      'fecha', p_fecha,
      'metodo_pago', p_metodo_pago,
      'banco_transferencia', p_banco_transferencia,
      'pago_grupo_id', v_grupo
    ));
    v_restante := v_restante - v_aplicar;
    EXIT WHEN v_restante = 0;
  END LOOP;

  IF v_restante <> 0 THEN
    RAISE EXCEPTION 'El abono supera el saldo pendiente disponible.';
  END IF;

  RETURN jsonb_build_object(
    'grupo_id', v_grupo,
    'monto', p_monto,
    'aplicaciones', v_aplicaciones
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_abono_cliente(uuid, numeric, date, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_abono_cliente(uuid, numeric, date, text, text, uuid)
  TO anon, authenticated;
