-- 0006_fantini_modifiche: gestione dei fantini dall'app (pagina Fantini, permesso palii.edit).
--
-- - fantini.modificato_a_mano: nome o soprannome corretti a mano; lo scraper continua a collegare
--   il fantino ai Palii ma non ne riscrive i dati, altrimenti le correzioni andrebbero perse.
-- - fantino_modifica: storico dei salvataggi (chi, quando, campi cambiati prima/dopo).
--
-- In produzione lo esegue scripts/release.sh (ruolo app_palio). A mano:
--   PGOPTIONS='-c role=app_palio' psql -d palio -v ON_ERROR_STOP=1 -f db/migrations/0006_fantini_modifiche.sql
-- Ripetibile (IF NOT EXISTS).

BEGIN;

ALTER TABLE fantini
  ADD COLUMN IF NOT EXISTS modificato_a_mano boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN fantini.modificato_a_mano IS
  'Corretto o creato a mano dalla pagina Fantini: lo scraper non ne riscrive nome e soprannome';

-- I fantini inseriti a mano finora (dalla modifica dei Palii) sono già «a mano».
UPDATE fantini SET modificato_a_mano = true
 WHERE source_id LIKE 'manuale-%' AND NOT modificato_a_mano;

-- Un salvataggio della scheda di un fantino. changes: [{ "field", "before", "after" }].
CREATE TABLE IF NOT EXISTS fantino_modifica (
  id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fantino_id  bigint      NOT NULL REFERENCES fantini (id) ON DELETE CASCADE,
  -- chi ha salvato; il nome resta anche se l'utente viene eliminato
  user_id     bigint      REFERENCES app_user (id) ON DELETE SET NULL,
  user_name   text        NOT NULL,
  changes     jsonb       NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_fantino_modifica_fantino ON fantino_modifica (fantino_id, id DESC);

-- Owner esplicito (anche se lo script gira come superuser): l'API usa il ruolo app_palio.
-- La sequenza dell'identity segue la tabella.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_palio') THEN
    ALTER TABLE fantino_modifica OWNER TO app_palio;
  END IF;
  -- Lo storico contiene nomi di utenti: la chat in sola lettura non lo vede.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'palio_chat_ro') THEN
    REVOKE ALL ON TABLE fantino_modifica FROM palio_chat_ro;
  END IF;
END
$$;

COMMIT;
