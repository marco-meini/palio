-- 0007_cavalli_modifiche: gestione dei cavalli dall'app (pagina Cavalli, permesso palii.edit).
--
-- - cavalli.modificato_a_mano: nome corretto a mano; lo scraper continua a collegare il cavallo
--   ai Palii ma non ne riscrive il nome, altrimenti la correzione andrebbe persa.
-- - cavallo_modifica: storico dei salvataggi (chi, quando, campi cambiati prima/dopo).
--
-- In produzione lo esegue scripts/release.sh (ruolo app_palio). A mano:
--   PGOPTIONS='-c role=app_palio' psql -d palio -v ON_ERROR_STOP=1 -f db/migrations/0007_cavalli_modifiche.sql
-- Ripetibile (IF NOT EXISTS).

BEGIN;

ALTER TABLE cavalli
  ADD COLUMN IF NOT EXISTS modificato_a_mano boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN cavalli.modificato_a_mano IS
  'Corretto o creato a mano dalla pagina Cavalli: lo scraper non ne riscrive il nome';

-- I cavalli inseriti a mano finora (dalla modifica dei Palii) sono già «a mano».
UPDATE cavalli SET modificato_a_mano = true
 WHERE source_id LIKE 'manuale-%' AND NOT modificato_a_mano;

-- Un salvataggio della scheda di un cavallo. changes: [{ "field", "before", "after" }].
CREATE TABLE IF NOT EXISTS cavallo_modifica (
  id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cavallo_id  bigint      NOT NULL REFERENCES cavalli (id) ON DELETE CASCADE,
  -- chi ha salvato; il nome resta anche se l'utente viene eliminato
  user_id     bigint      REFERENCES app_user (id) ON DELETE SET NULL,
  user_name   text        NOT NULL,
  changes     jsonb       NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_cavallo_modifica_cavallo ON cavallo_modifica (cavallo_id, id DESC);

-- Owner esplicito (anche se lo script gira come superuser): l'API usa il ruolo app_palio.
-- La sequenza dell'identity segue la tabella.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_palio') THEN
    ALTER TABLE cavallo_modifica OWNER TO app_palio;
  END IF;
  -- Lo storico contiene nomi di utenti: la chat in sola lettura non lo vede.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'palio_chat_ro') THEN
    REVOKE ALL ON TABLE cavallo_modifica FROM palio_chat_ro;
  END IF;
END
$$;

COMMIT;
