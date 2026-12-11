-- 0008: il fantino e il cavallo «-» non esistono.
-- Su ilpalio.siena.it il codice -1 indica il fantino o il cavallo che non si conosce (Palii antichi);
-- lo scraper lo importava come un fantino «-» e un cavallo «-» da centinaia di Palii.
-- Qui i riferimenti diventano NULL e le due righe finte si cancellano; lo scraper non li crea più.

BEGIN;

UPDATE palio_partecipazioni
   SET fantino_id = NULL
 WHERE fantino_id IN (SELECT id FROM fantini WHERE source_id IN ('-1', '0'));

UPDATE palio_prove
   SET fantino_id = NULL
 WHERE fantino_id IN (SELECT id FROM fantini WHERE source_id IN ('-1', '0'));

UPDATE palio_partecipazioni
   SET cavallo_id = NULL
 WHERE cavallo_id IN (SELECT id FROM cavalli WHERE source_id IN ('-1', '0'));

-- lo storico (fantino_modifica, cavallo_modifica) va via in cascata: per queste righe è vuoto
DELETE FROM fantini WHERE source_id IN ('-1', '0');
DELETE FROM cavalli WHERE source_id IN ('-1', '0');

COMMIT;
