## WIP

### 0008_fantino_cavallo_sconosciuto.sql
- Il fantino «-» e il cavallo «-» (`source_id` `-1`, il «non si sa» di ilpalio.siena.it nei Palii antichi) non sono persone: i riferimenti in `palio_partecipazioni` e `palio_prove` diventano NULL e le due righe si cancellano
- `scrape-ilpalio` non li crea più (codice -1 o 0 = nessun cavallo/fantino)

### 0007_cavalli_modifiche.sql
- `cavalli.modificato_a_mano` — cavallo corretto o creato dalla pagina Cavalli (`palii.edit`): `scrape-ilpalio` lo collega ai Palii ma non ne riscrive il nome; i cavalli già inseriti a mano (`source_id` `manuale-…`) partono con il flag a true
- `cavallo_modifica` — storico dei salvataggi: utente, `changes` jsonb `[{field, before, after}]`, data; owner `app_palio` esplicito
- `REVOKE` su `palio_chat_ro`: lo storico contiene nomi di utenti
- Cavalli creati a mano: `source_id` `manuale-<uuid>`

### 0006_fantini_modifiche.sql
- `fantini.modificato_a_mano` — fantino corretto o creato dalla pagina Fantini (`palii.edit`): `scrape-ilpalio` lo collega ai Palii ma non ne riscrive nome e soprannome; i fantini già inseriti a mano (`source_id` `manuale-…`) partono con il flag a true
- `fantino_modifica` — storico dei salvataggi: utente (`user_id`, `user_name`), `changes` jsonb `[{field, before, after}]`, data
- `REVOKE` su `palio_chat_ro`: lo storico contiene nomi di utenti
- Fantini creati a mano: `source_id` `manuale-<uuid>`

### 0005_palii_modifiche.sql
- `palii.modificato_a_mano` — Palio corretto dalla pagina Palii (`palii.edit`): `scrape-ilpalio` lo salta, salvo `--overwrite-manual` (che azzera il flag)
- `palio_modifica` — storico dei salvataggi: utente (`user_id`, `user_name`), `changes` jsonb `[{field, before, after}]`, data
- `REVOKE` su `palio_chat_ro`: lo storico contiene nomi di utenti

### 0004_chat_history.sql
- `chat_conversation` (utente, titolo generato dall'AI, ultima attività) e `chat_message` (ruolo `user`/`assistant`, testo): chat salvate per utente
- `REVOKE` su `palio_chat_ro`: le conversazioni sono private

### 0003_auth.sql
- Login OIDC con ZITADEL: chi entra e con quali permessi lo decidono i ruoli del progetto Dimmelo (`chat.use`, `users.view`, `users.manage`)
- `app_user`: profilo di chi è entrato almeno una volta (`idp_user_id` ZITADEL, nome, email, ultimo accesso)
- `user_session`: solo hash del token; permessi dell'ultimo token, refresh token cifrato, ID token per il logout
- `REVOKE` su `palio_chat_ro`: la chat non vede le tabelle di autenticazione
- Utenti di `dimmelo_users` portati su ZITADEL con `npm run import:dimmelo-users` (non dalla migrazione); `dimmelo_users` resta ma non è più letta

### 0002_palii_pittore_drappellone.sql
- `palii.pittore_drappellone` — nome del pittore del drappellone (testo; NULL se assente sul sito)
- Scraper: dal sommario `#spAutoreDrappellone` (nessuna fetch extra); UPSERT su `palii`

### contrada_cuffia.sql
- `contrada_cuffia` — periodi di **cuffia** / **nonna** (`contrada_id`, `palio_id_inizio`, `palio_id_fine`; fine NULL = in corso)
- Semantica: cuffia **dopo** il risultato del Palio (vittorie ≤ quell’edizione); «corre da cuffia» = periodo del Palio precedente
- Popolamento: `cd server && npm run recompute:cuffia`; anche dopo ogni `COMMIT` di `scrape-ilpalio`
- Grant `SELECT` a `palio_chat_ro` se il ruolo esiste

### palio_prove.sql
- `palio_prove` — una riga per (palio, numero prova 1–6, contrada): `canape` (1–9, 10=R), `fantino_id`, `non_partecipa` (niente cavallo; etichetta derivabile da `numero`)
- Scraper: ottava fetch soft-fail `/prove`; DELETE+INSERT nella stessa TX del Palio
- Grant `SELECT` a `palio_chat_ro` se il ruolo esiste

### palio_partecipazioni_giro_caduta.sql
- `palio_partecipazioni.giro_caduta` — giro di caduta (1–3) da `/cadute`; NULL se non caduta
- CHECK: NULL oppure BETWEEN 1 AND 3
- Scraper: settima fetch soft-fail `/cadute`; merge su righe canape (`NULL` se assente o `non_partecipa`)

### contrada_rivalita.sql
- `contrada_rivalita` — periodi di rivalità tra due contrade (`contrada_id`, `rivale_id` con `contrada_id < rivale_id`, `data_inizio`, `data_fine`)
- Precisione annuale da ilpalio (`?rivalita`): inizio = 1 gen, fine = 31 dic; `data_fine` NULL = ancora in corso; `data_inizio` NULL = solo «fino al YYYY»
- Scraper: `cd server && npm run scrape:rivalita` (`server/src/tasks/scrape-contrade-rivalita.ts`)
- Grant `SELECT` a `palio_chat_ro` se il ruolo esiste

### regolamento_chunks.sql
- `regolamento_chunks` — chunk testo regolamento + embedding `vector(384)` (modello e5-small)
- Richiede estensione `vector` ([`db/bootstrap/03_pgvector.sql`](../bootstrap/03_pgvector.sql) come superuser)
- Popolamento: `cd server && npm run index-regolamento`
- Grant `SELECT` a `palio_chat_ro` (e DML a `app_palio`) se i ruoli esistono

### 0001_dimmelo_users.sql
- `dimmelo_users` — email (unique, lowercase), `display_name`, `created_at`; seed Marco

### palio_chat_ro.sql
- Ruolo `palio_chat_ro` (LOGIN) con `SELECT` sulle tabelle Palio per chat e MCP sidecar
- Configurare `CHAT_DATABASE_URL` o profile `chat_ro` in `.skills/postgres/config.toml` (password via `CHAT_DB_PASSWORD` / `POSTGRES_PASSWORD`)
- Include `contrada_rivalita` tra le tabelle in SELECT

### prerelease.sql
- `palii`, anagrafiche, `palio_partecipazioni` con colonna **`canape`** (1–9 posto canape, **10** = rincorsa `R`)
- `palio_partecipazioni.non_partecipa` — contrada estratta ma non corre (`N.P.` sul sito): `canape`, `cavallo_id`, `fantino_id` NULL
- `palio_partecipazione_mangini` (ordine = ordine lista mangini, non canape)
- Scraper: sommario + `/ingresso-canape` per cavallo/fantino di tutte le contrade; righe `N.P.` importate con flag
- `palio_partecipazioni.ordine` — posizione nell’estrazione (1–10, da `/ordine-estrazione`; distinto da `canape`)
- `palio_partecipazioni.estratta` — contrada tra le dieci estratte (`true` se presente nel blocco «Estrazione di …»)
- `palio_partecipazioni.estratta_da_id` — FK su `contrade` quando il sito indica «estratta da [contrada]»; NULL per Sindaco o assenza riga
- Scraper: terza fetch `/ordine-estrazione`; merge su righe canape esistenti (non importa «Le altre sette»)
- `palio_partecipazioni.ordine`, `estratta`, `estratta_da_id` — da `/ordine-estrazione`: `ordine` per le 10 al canape; `estratta` solo con riga «estratta da …»; `estratta_da_id` NULL per Sindaco o assente
- Scraper: terza richiesta `/ordine-estrazione` (merge sulle righe canape)
- `palio_partecipazioni.ordine_assegnazione`, `orecchio`, `coscia`, `proprietario_cavallo`, `cavallo_preso_da` — da `/assegnazione-cavalli` (tabella `.RigaTabCavalli`)
- Scraper: quarta fetch `/assegnazione-cavalli`; merge su righe canape esistenti (come ordine-estrazione)
- `palio_partecipazioni.ordine_arrivo` — posizione in arrivo (1, 2, 3…; da `/ordine-arrivo`; NULL se non elencata)
- Scraper: quinta fetch `/ordine-arrivo`; merge su righe canape esistenti (come ordine-estrazione)

## RELEASED
