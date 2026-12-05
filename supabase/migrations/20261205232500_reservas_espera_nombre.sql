-- En espera preserves the planned table allocation without seating the customer.
ALTER TABLE public.reservas
  DROP CONSTRAINT reservas_estado_check,
  ADD CONSTRAINT reservas_estado_check
    CHECK (estado IN ('Confirmada', 'EnEspera', 'Sentado', 'Finalizada', 'Cancelada', 'NoShow', 'WalkIn')),
  ADD COLUMN IF NOT EXISTS nombre_reserva text;
