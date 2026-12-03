-- 0005_palii_modifiche: dati dei Palii modificabili dalla pagina Palii (permesso palii.edit).
--
-- - palii.modificato_a_mano: il Palio è stato corretto a mano; lo scraper non lo reimporta
--   (salvo --overwrite-manual), altrimenti le correzioni andrebbero perse.
-- - palio_modifica: storico dei salvataggi (chi, quando, campi cambiati prima/dopo).
--
-- In produzione lo esegue scripts/release.sh (ruolo app_palio). A mano:
--   PGOPTIONS='-c role=app_palio' psql -d palio -v ON_ERROR_STOP=1 -f db/migrations/0005_palii_modifiche.sql
-- Ripetibile (IF NOT EXISTS).

BEGIN;

ALTER TABLE palii
  ADD COLUMN IF NOT EXISTS modificato_a_mano boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN palii.modificato_a_mano IS
  'Corretto a mano dalla pagina Palii: lo scraper lo salta (salvo --overwrite-manual)';

-- Un salvataggio della scheda di un Palio. changes: [{ "field", "before", "after" }] con
-- etichette e valori leggibili (es. «Onda · Fantino»: «Aceto» → «Trecciolino»).
CREATE TABLE IF NOT EXISTS palio_modifica (
  id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  palio_id    bigint      NOT NULL REFERENCES palii (id) ON DELETE CASCADE,
  -- chi ha salvato; il nome resta anche se l'utente viene eliminato
  user_id     bigint      REFERENCES app_user (id) ON DELETE SET NULL,
  user_name   text        NOT NULL,
  changes     jsonb       NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_palio_modifica_palio ON palio_modifica (palio_id, id DESC);

-- Lo storico contiene nomi di utenti: la chat in sola lettura non lo vede.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'palio_chat_ro') THEN
    REVOKE ALL ON TABLE palio_modifica FROM palio_chat_ro;
  END IF;
END
$$;

COMMIT;
