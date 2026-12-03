# AGENTS.md — Palio / Dimmelo

Istruzioni per agenti AI che lavorano su questo repository. Preferire questo file e le skill in `.claude/skills/` rispetto a ipotesi generiche.

## Cos’è

Monorepo per:

1. **Database Palio** — schema Postgres e import da [ilpalio.siena.it](https://www.ilpalio.siena.it/)
2. **Dimmelo** — chat Angular che interroga il DB in **sola lettura** via Claude (Anthropic) + tool SQL/RAG

Documentazione umana: `README.md`. Non duplicare runbook lunghi qui; punta ai path giusti.

## Layout

| Path | Ruolo |
|------|--------|
| `client/` | Angular 21 (standalone) + Tailwind 4 — UI Dimmelo |
| `server/` | API Express 5 + scraper + chat agent + MCP |
| `db/bootstrap/` | Bootstrap istanza / pgvector |
| `db/migrations/` | Script di schema `NNNN_*.sql` in sospeso e `released/` (spostati da `scripts/release.sh`) |
| `db/dumps/` | Schema/dump iniziali |
| `docker/`, `scripts/release.sh` | Rilascio sul VPS (migrazioni + container FE/BE da GHCR), Caddy |
| `.github/workflows/ci.yml` | CI al push di un tag `vX.Y.Z` (`npm version`): typecheck, test e build, poi immagini `:X.Y.Z` su GHCR |
| `.claude/skills/` | Skill operative (es. scrape) |
| `.env` | Segreti locali (mai commitare); template: `.env.example` |

Root `package.json`: orchestrazione `dev` / `dev:api` / `dev:client`. Dipendenze app in `server/` e `client/`.

## Comandi essenziali

```bash
# Dev (root)
npm install && cd server && npm install && cd ../client && npm install
cp .env.example .env   # poi DATABASE_URL, ANTHROPIC_API_KEY, …
npm run dev            # API :3001 + Angular :4200

# Typecheck / test / build (root; stessi controlli della CI: .github/workflows/ci.yml)
npm run typecheck && npm test && npm run build

# Scrape (skill dedicata)
# .claude/skills/scrape-ilpalio/SKILL.md

# Regolamento RAG (dopo pgvector + migration)
cd server && npm run index-regolamento
```

## Stack reale (fonte di verità = codice)

- **Backend**: Express 5, TypeScript (`NodeNext`, ESM), `tsx` in dev, Vercel AI SDK + `@ai-sdk/anthropic`, `pg`, Cheerio, Zod
- **Frontend**: Angular 21 standalone, signals, Tailwind 4, `marked` + DOMPurify
- **DB**: Postgres; chat preferisce utente read-only (`CHAT_DATABASE_URL` / `palio_chat_ro`)
- **Auth**: OIDC con ZITADEL (`lib/auth/oidc-client.ts`, `openid-client`; login su ZITADEL con passkey o Google), sessioni server-side (cookie httpOnly `palio_sid`, in DB solo l'hash, refresh token cifrato). Permessi = ruoli del progetto Dimmelo su ZITADEL; pagina Utenti via API di gestione (`lib/zitadel.ts`, user grant). Dimmelo ha la sua organizzazione su ZITADEL (`ZITADEL_ORG_ID`, obbligatoria): login e ricerca utenti restano lì, gli utenti non sono condivisi con le altre app

Nota: il README può citare Fastify storicamente — il server è **Express**.

---

## Convenzioni server (`server/src/`)

### Struttura

- `controllers/*.controller.ts` — route Express; estendono `Abstract_Controller`
- `lib/` — logica riusabile (chat, auth, parser, pg, RAG)
- `model/*.model.ts` — accesso dati Postgres (`ModelX`)
- `tasks/` — CLI one-shot (scrape, index regolamento); non route HTTP
- `lib/auth/`, `lib/users/` — login OIDC, sessioni, permessi, utenti (accessi al progetto su ZITADEL); collegati in `auth-services.ts`
- `mcp/` — server MCP sidecar DB

### Moduli e naming

- `"type": "module"`: import relativi con suffisso **`.js`** anche da file `.ts`  
  (`import { X } from './foo.js'`)
- File: `kebab-case.ts` (`chat-agent.ts`, `pg-readonly-driver.ts`)
- Classi controller: `SomethingController`; modelli: `ModelSomething`
- Config runtime: `Environment` + `config.ts` / `load-env.ts` (`.env` nella **root** del repo)

### Autenticazione e permessi

- Ogni rotta dichiara cosa serve: `env.auth.guard.public()`, `.anyUser()` o `.require('permesso', …)` — non esiste un default; le richieste non-GET devono avere `Origin` = `APP_URL`
- Permessi `<sezione>.<azione>` definiti in `lib/auth/permissions.ts` (e nel tipo `Permission` del client, `core/auth/dto.ts`): una funzione nuova aggiunge lì i suoi e crea lo stesso ruolo nel progetto Dimmelo su ZITADEL
- Errori HTTP con `HttpError` (`lib/http-error.ts`): corpo `{ message, errors? }`, messaggi in italiano
- Config auth (`auth-config.ts`) caricata solo dall'API: scraper/MCP/task non richiedono ZITADEL

### Chat e sicurezza SQL (inviolabile)

- Tool chat/MCP: **solo** `SELECT` / `WITH` / `EXPLAIN` — enforced da `assertReadOnlySql` in `lib/postgres-cli.ts`
- Nessun INSERT/UPDATE/DELETE/DDL esposto all’assistente
- Scrivere/modificare dati solo via scraper, task espliciti, migration SQL o la modifica di Palii, fantini e cavalli dall'app (`palii.edit`, con storico in `palio_modifica`, `fantino_modifica`, `cavallo_modifica`) — mai “aiutare” la chat a scrivere
- Preferire `CHAT_DATABASE_URL` (ruolo RO); non indebolire i guardrail per “comodità”
- Errori utente in italiano quando possibile; rate-limit Anthropic: messaggio chiaro (vedi `chat.controller.ts`)

### Scraper / parser

- Import Palio: **otto pagine** per edizione (sommario, ingresso-canape, dirigenze, ordine-estrazione, assegnazione-cavalli, ordine-arrivo, cadute, prove) — skill `scrape-ilpalio`
- Parser in `lib/ilpalio-parser.ts`; test con fixture HTML in `server/test/fixtures/`
- Dominio: `canape` ≠ `ordine` (estrazione) ≠ `ordine_assegnazione` ≠ `ordine_arrivo`; `giro_caduta` 1–3 o NULL; prove 1–6 in `palio_prove` (canape+fantino); `canape=10` = rincorsa; `non_partecipa` = N.P.
- Rispettare `--delay-ms` verso il sito; non martellare il source

### Test

- Node test runner: `cd server && npm test` → `test/**/*.test.ts`
- Nuova logica di parse/SQL guardrail/auth: aggiungere test; riusare fixture HTML dove possibile

---

## Convenzioni client (`client/src/`)

- Standalone components, **signals** (`signal`, `computed`), `inject()`
- Feature folders: `app/features/<feature>/`, shared in `app/core/` (services, guards, utils)
- Area riservata nella cornice `core/layout/app-shell.ts` (sidebar come dimora): una pagina nuova è una rotta figlia in `app.routes.ts` (con `permissionGuard`) più una voce in `core/layout/nav.ts`; icone in `core/layout/icon.ts`
- Template inline o file collocati al componente; stili Tailwind utility-first
- Markdown assistente: `core/utils/markdown.ts` (sanitizzato) — non renderizzare HTML grezzo dalla API
- Proxy `/api` → backend in dev; non hardcodare host di produzione nell’UI
- Auth: `core/auth/` (servizio, guard per permesso, interceptor 401, WebAuthn); sessione solo in cookie httpOnly, il client non vede token. Frontend e API sullo stesso origin (proxy/nginx): niente CORS

UI esistente: palette ambrata/stone. Nuove schermate: allinearsi al look Dimmelo, non inventare un design system parallelo.

---

## Database e migration

- **Gli script SQL li esegue sempre e solo l'utente, a mano.** L'agent non esegue mai script di `db/` né `psql`/client SQL che modificano dati o schema, **a meno che l'utente non lo chieda esplicitamente**. Scrive lo script e indica il comando da lanciare.
- **Nessun automatismo che esegua SQL sul database**: niente runner di migrazioni, tabelle di versionamento, script npm, entrypoint Docker, hook di avvio dell'app o step di CI che applichino script. Unica eccezione: `scripts/release.sh`, che l'utente lancia a mano sul server per il rilascio in produzione ed esegue le migrazioni non ancora in `db/migrations/released/`. L'agent non lo lancia mai e non sposta file in `released/`: lo fa lo script, con un commit.
- Ogni modifica di schema è un **nuovo** file `db/migrations/NNNN_descrizione.sql` (numero successivo, nome in snake_case minuscolo), che l'utente esegue a mano; nota descrittiva in `db/migrations/CHANGELOG.md`.
- Non modificare uno script già consegnato/eseguito (in particolare quelli in `db/migrations/released/`): per correggere se ne scrive uno nuovo.
- Le migrazioni in produzione girano come superuser con il ruolo applicativo (`PG_APP_ROLE`, di norma `app_palio`): gli oggetti creati sono suoi.
- Ogni tabella (o vista, sequenza non identity) nuova ha **sempre** l'owner esplicito nello script: `ALTER TABLE … OWNER TO app_palio;` (in un `DO` con `IF EXISTS` sul ruolo). Non contare sul ruolo con cui lo script viene lanciato.
- Bootstrap: `db/bootstrap/` (istanza, DB, pgvector)
- Config skill Postgres (non versionata): `.skills/postgres/config.toml`, profile tipico `local`
- Tabelle di autenticazione (`app_user`, `user_session`) mai leggibili da `palio_chat_ro`
- Non esporre Postgres su Internet; in prod binding/host hardening documentati in `docker/harden-postgres.md`

Prima di alterare schema: leggere CHANGELOG e colonne domain-specific sopra; non rinominare `canape`/`ordine` senza aggiornare scraper, chat knowledge e test.

---

## Env e deploy

- Dev: `.env` root (da `.env.example`)
- Prod: `.env.production` (da `.env.production.example`); rilascio con `scripts/release.sh` (versione = tag `vX.Y.Z` via `npm version`, immagini dalla CI su GHCR) — vedi README «CI e rilascio in produzione»
- Non commitare `.env`, token ZITADEL, dump con dati sensibili
- Login sempre attivo (anche in dev, con il ZITADEL di produzione); health pubblico, chat con `chat.use`

### VPS — divieto assoluto senza richiesta esplicita

**NON eseguire MAI azioni sul VPS** (SSH, `scp`, `rsync`, `git pull`/`reset` remoto, `docker compose`, `scripts/release.sh`, modifica `.env.production`, restart container, ecc.) **a meno che l’utente non lo chieda esplicitamente in quel messaggio**.

- Un log di errore da un terminale SSH, un paste di `git pull` fallito, o “guarda questo errore” **non** sono un’autorizzazione a intervenire sul server.
- In quei casi: spiegare la causa e proporre i comandi da far girare **all’utente**; non lanciarli tu sul VPS.
- Vale anche se in chat precedenti hai già avuto accesso SSH o hai deployato: ogni volta serve il via libera esplicito.

---

## Skill e quando usarle

| Skill | Quando |
|-------|--------|
| `.claude/skills/scrape-ilpalio/` | scrape / import / backfill da ilpalio.siena.it |
| Skill Postgres dell’utente (`~/.agents/skills/postgres`) | query diagnostiche, migration release — con profile appropriato |

Per scrape: seguire la skill (non reinventare CLI o URL).

---

## Principi di lavoro

1. **Minimo diff**: solo ciò che serve al task; niente refactor estetici o doc non richiesti
2. **Sicurezza chat**: read-only è un requisito di prodotto, non un dettaglio implementativo
3. **Fonte di verità**: codice + test + `AGENTS.md` / skill; correggere README se diverge (es. Express vs Fastify) quando si tocca quell’area
4. **Lingua**: messaggi UI/API verso utente in italiano; codice/identifier in inglese (o termini di dominio italiani già consolidati: `canape`, `contrade`, `palii`)
5. **Commit/PR**: solo se richiesti esplicitamente dall’utente
6. **Segreti**: mai loggare API key, session secret, password DB
7. **VPS**: nessuna azione sul server di produzione senza richiesta esplicita (vedi sezione Env e deploy)

## Anti-pattern

- Esporre DML/DDL ai tool della chat o rimuovere `assertReadOnlySql`
- Scraping senza delay / senza usare `tasks/scrape-ilpalio.ts`
- Import ESM senza estensione `.js`
- Nuovi componenti Angular non-standalone o NgModule legacy
- Spostare a mano file in `db/migrations/released/` o modificare script già rilasciati
- Hardcoded URL produzione nel client al posto di env/proxy
- SSH / deploy / git / docker sul VPS “per aiutare” senza che l’utente l’abbia chiesto nero su bianco
