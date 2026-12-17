-- Restore the production review marker expected by both reservation endpoints.
-- A persistent claim prevents the daily job and a staff click from sending twice.
ALTER TABLE public.reservas
  ADD COLUMN IF NOT EXISTS review_email_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_email_claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_email_failure text;

-- Run on Madrid time regardless of daylight saving, with a dedicated Vault secret.
CREATE OR REPLACE FUNCTION public.validar_cron_reservas_review(p_token text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'reservas_review_cron_secret' AND decrypted_secret = p_token);
$$;
REVOKE ALL ON FUNCTION public.validar_cron_reservas_review(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_cron_reservas_review(text) TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM vault.secrets WHERE name = 'reservas_review_cron_secret') THEN
    PERFORM vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'reservas_review_cron_secret', 'Internal token for the Karuma post-visit review scheduler');
  END IF;
END $$;

SELECT cron.schedule('karuma-reservas-review', '30 8,9 * * *', $job$
  SELECT net.http_get(
    url := 'https://www.karuma.es/api/cron/reservas-review-emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || decrypted_secret),
    timeout_milliseconds := 55000
  )
  FROM vault.decrypted_secrets
  WHERE name = 'reservas_review_cron_secret'
    AND extract(hour FROM (now() AT TIME ZONE 'Europe/Madrid')) = 10;
$job$);
