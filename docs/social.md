# Social — pubblicazione automatica (dal 18/11/2026)

FVG Monitor pubblica da solo dei **post programmati** su Telegram, Facebook e
Instagram, e manda in privato una **bozza per il canale WhatsApp** da inoltrare a
mano (WhatsApp non ha API ufficiali per i canali).

**Stato al 27/12/2026:** tutto attivo. Telegram (bot + canale + chat admin), Facebook (Pagina FVG Monitor) e Instagram configurati, con secret su GitHub e prove di pubblicazione riuscite. Avvio puntuale ogni mattina tramite cron-job.org (vedi sotto).

## Come funziona

| Pezzo | File | Cosa fa |
|---|---|---|
| Contenuto | `lib/social/meteoMattino.tsx` (+ `index.ts`, `comune.ts`, `tipi.ts`) | Legge gli snapshot da Supabase, prepara i testi per ogni piattaforma e disegna la card |
| Testi (JSON) | `GET /api/social/<tipo>?giorno=YYYY-MM-DD` | `pronto: false` se i dati del giorno non ci sono ancora |
| Card (JPEG 1080×1350) | `GET /api/social/<tipo>/immagine` | `&formato=png` per il PNG, `&demo=1` per vederla con dati di esempio |
| Pubblicazione | `scripts/social-publish.mjs` | Orari (`PROGRAMMA`), registro anti-doppioni, invio alle piattaforme, avvisi di errore in privato |
| Avvio puntuale | **cron-job.org** (account dell'utente) | Chiama l'API GitHub `workflow_dispatch` alle 07:30 / 08:00, alle 19:30 / 20:00 (le seconde sono riserve) e ogni 10 minuti (terremoti), fuso Europe/Rome |
| Pianificazione di riserva | `.github/workflows/social.yml` | Cron GitHub ogni 15 minuti tra le 05:05 e le 09:50 UTC, ma **inaffidabile**: in pratica parte una volta al giorno tra le 11:30 e le 13:45, fuori finestra |
| Registro | `supabase/social.sql` → tabella `social_post` | Esito per piattaforma; si ritentano solo quelle fallite (max 6 tentativi al giorno) |

Post attivi:

| Tipo | Orario | Contenuto |
|---|---|---|
| `meteo-mattino` | 07:30 (finestra fino alle 10:30) | Previsioni OSMER di oggi, mappa con icone per zona, min/max pianura e costa, PM10 di ieri |
| `meteo-domani` | 19:30 (finestra fino alle 22:30) | "Domani in FVG": previsioni OSMER del giorno dopo, mappa con icone per zona, min/max pianura e costa (senza PM10) |
| `eventi-oggi` | 12:00 (finestra fino alle 15:00) | "Eventi di oggi": **carosello** con una card per provincia (Trieste, Gorizia, Udine, Pordenone), fino a 6 eventi per card (prima quelli con un orario), dallo snapshot `eventi:turismofvg` → `oggi`. Province senza eventi saltate; nessuna immagine degli eventi (foto di terzi) |
| `farmacie-turno` | **domeniche e festivi nazionali** alle 09:00 (finestra fino alle 12:00) | "Farmacie di turno": carosello con le card per provincia (7 farmacie per card, le province con più farmacie occupano più card, max 10 card), con orari e telefono. Dati letti direttamente dal dataset regionale (dati.friuliveneziagiulia.it), non dallo snapshot. Non può uscire la sera prima: il dataset contiene solo i turni del giorno in corso e si aggiorna verso l'1 di notte (verificato il 31/12/2026). Festività in `lib/social/festivi.ts` (Pasqua calcolata; patroni locali esclusi). Nei giorni feriali il sito risponde `salta: true` e lo script non fa nulla |

Post a evento (dal 27/12/2026):

| Tipo | Quando | Soglie | Contenuto |
|---|---|---|---|
| `terremoto` | entro ~10 minuti da una scossa nel riquadro INGV (FVG + zone vicine di Veneto, Slovenia, Austria), solo eventi delle ultime 3 ore | Telegram M ≥ 2,5; Facebook, Instagram e bozza WhatsApp M ≥ 3,0 | Mappa con l'epicentro, magnitudo, ora, profondità, link "Hai sentito il terremoto?" dell'INGV. Tra le 23 e le 7 su Telegram arriva senza suono, salvo M ≥ 4 |

I terremoti sono letti direttamente dall'INGV (FDSN Event Web Service) dalla route `/api/social/terremoto/eventi`, non dallo snapshot di Supabase, perché l'ingestione su GitHub è troppo lenta. Ogni scossa ha la sua riga nel registro (`terremoto:<eventId>`) e non viene mai pubblicata due volte; se l'INGV rivede la magnitudo dopo la pubblicazione, il post non viene aggiornato. Soglie e finestra sono nella voce `EVENTI` di `scripts/social-publish.mjs`; la card è in `lib/social/terremoto.tsx`.

La card mostra la sagoma della regione con un'icona meteo sui quattro capoluoghi, su Lignano (zona OSMER A8) e sulle due zone montane: Carnia (A1, Alpi Carniche) e Tarvisiano (A2, Alpi Giulie). I punti sono definiti in `PUNTI_MAPPA`. Le zone arrivano dal campo `per_zona` (A1–A9: cielo, pioggia, temporale, nebbia, neve) dello snapshot `meteo:previsioni`. Le icone sono ricavate dalle descrizioni OSMER (`classificaIcona()` in `meteoMattino.tsx`, tramite parole chiave); la neve viene dal campo separato `NEVE_DESCRIZIONE` dell'XML. Gli intervalli di temperatura OSMER ("6/9") sono mostrati come "6–9°" su due righe.

**Caroselli (dal 28/12/2026):** un contenuto può indicare più card in `immagini` (es. `["trieste","udine",…]`); la route immagine le genera con `&card=<id>`. Lo script pubblica un album su Telegram (`sendMediaGroup`), un post con più foto su Facebook (foto caricate con `published=false`, poi `/feed` con `attached_media`) e un carosello su Instagram (contenitori `is_carousel_item`, poi `media_type=CAROUSEL`). La provincia degli eventi si ricava dal comune (`provinciaDaComune()` in `lib/comuniFvg.ts`) più alcune località che non sono comuni (`LOCALITA` in `lib/social/eventiOggi.tsx`, es. Piancavallo).

I due post meteo nascono da `creaGeneratoreMeteo()` in `meteoMattino.tsx`: cambiano solo il giorno mostrato, il titolo, l'emoji e la riga PM10.

**Mappa nel post del mattino:** il dettaglio per zona della giornata di oggi viene dalla scadenza "DOMANI" del bollettino di ieri. Verso le 11 OSMER pubblica il bollettino nuovo, che copre domani e dopodomani; da quel momento per oggi resta solo il testo "OGGI" del sito OSMER, senza zone, e la card passa da sola alla versione solo testo. Il post delle 07:30 ha quindi sempre la mappa; una prova fatta nel pomeriggio no (normale). Il post della sera (`meteo-domani`) usa la scadenza "DOMANI" del bollettino uscito in giornata, quindi ha sempre la mappa.

**Crediti grafici (licenza CC BY 4.0, attribuzione obbligatoria):** sagoma del FVG da `@svg-maps/italy` (VictorCazanave/svg-maps); icone meteo [Twemoji](https://github.com/jdecked/twemoji) (citate sulla card). Entrambe sono incluse in `lib/social/risorseMappa.ts`.

Anteprima della card con dati di esempio: `https://monitor.fvg.it/api/social/meteo-mattino/immagine?demo=1`

## Problemi risolti (da ricordare)

- **18/12/2026 — dati vecchi nella card:** la Data Cache di Next/Vercel conservava la prima risposta di Supabase. Le letture di supabase-js in `lib/social/comune.ts` ora usano `cache: "no-store"` e le route hanno `fetchCache = "force-no-store"`. Non togliere.
- **18/12/2026 — 404 dopo l'unione:** il workflow lanciato subito dopo il merge interroga il sito vecchio. Aspettare 2–3 minuti che Vercel finisca il deploy.
- **19–26/12/2026 — nessun post:** il cron di GitHub partiva solo verso mezzogiorno, fuori finestra. Risolto con cron-job.org (27/12/2026).
- **27/12/2026 — "Malformed access token (code 190)":** il valore di `META_PAGE_TOKEN` su GitHub non era il token intero (virgolette, spazi o copia troncata). Non era scaduto. Verificare sempre il token nell'Access Token Debugger prima di salvarlo. Dal 27/12/2026 lo script distingue i due casi nel messaggio d'errore ("TOKEN NON VALIDO" vs "TOKEN SCADUTO O REVOCATO").

## Configurazione (una volta sola)

### 1. Supabase
SQL editor → incolla ed esegui `supabase/social.sql`.

### 2. Telegram
1. Su Telegram apri **@BotFather** → `/newbot` → scegli nome e username → copia il **token**.
2. Crea il **canale** pubblico (es. `@fvgmonitor`) → Amministratori → aggiungi il bot con il permesso "Pubblica messaggi".
3. Scrivi `/start` al tuo bot in privato, poi apri nel browser
   `https://api.telegram.org/bot<TOKEN>/getUpdates` e copia il numero in `"chat":{"id": …}`: è la tua **chat di amministrazione** (anteprime, bozze WhatsApp, errori).

### 3. Meta (Facebook + Instagram)
Prerequisiti: Pagina Facebook di FVG Monitor; account Instagram **professionale** (Business) collegato alla Pagina da Meta Business Suite.

1. [developers.facebook.com](https://developers.facebook.com) → *Le mie app* → *Crea app* → casi d'uso **"Manage everything on your Page"** e **"Manage messaging & content on Instagram"** (i casi d'uso non si possono rimuovere dopo), collegata al portfolio business. L'app risulta di tipo **Business**.
2. Le app Business usano il **Facebook Login for Business**, che richiede una **configurazione** (altrimenti il Graph API Explorer risponde "nessuna configurazione disponibile"): menu a sinistra → *Facebook Login for Business → Configurazioni → Crea configurazione* → variante *Generale*, tipo *Token d'accesso dell'utente*, risorse *Pagine* + *Account Instagram*, permessi `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `business_management`. Attenzione: serve `pages_read_engagement`, non `pages_manage_engagement` (senza, il login dava "Sorry, something went wrong").
3. **Graph API Explorer** → seleziona l'app → *Ottieni token di accesso utente* → scegli la configurazione → nella finestra di Facebook seleziona Pagina e account Instagram.
4. **Access Token Debugger** → incolla il token → *Extend Access Token* (token utente a lunga durata).
5. Di nuovo nel Graph API Explorer, con il token esteso nel campo a destra: `GET me/accounts` → per la Pagina FVG Monitor copia `id` (**META_PAGE_ID**) e `access_token` (**META_PAGE_TOKEN**, senza virgolette). Verificalo nel Debugger: tipo *Page*, scadenza *Mai*.
6. `GET <META_PAGE_ID>?fields=instagram_business_account` → l'`id` restituito è **META_IG_USER_ID**.
7. **Nessun passaggio a "Live":** le app Business non hanno modalità Sviluppo/Live, usano i livelli di accesso. L'accesso *Standard* basta perché Pagina e Instagram sono dell'utente, che ha un ruolo nell'app (nessuna App Review).

Alternativa se il login del Graph API Explorer non funziona: utente di sistema in *business.facebook.com → Impostazioni → Utenti → Utenti di sistema* (ruolo Amministratore, risorse Pagina + Instagram + app, token con scadenza *Mai*), poi `me/accounts` con quel token.

### 4. GitHub
Repository → *Settings → Secrets and variables → Actions*.

Secrets (`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` esistono già):

| Secret | Valore |
|---|---|
| `TELEGRAM_BOT_TOKEN` | token di BotFather |
| `TELEGRAM_CHANNEL_ID` | `@nomecanale` (o l'id numerico `-100…`) |
| `TELEGRAM_ADMIN_CHAT_ID` | il tuo id di chat privata |
| `META_PAGE_ID` | id della Pagina |
| `META_PAGE_TOKEN` | token della Pagina (non scade) |
| `META_IG_USER_ID` | id dell'account Instagram |

Variables facoltative: `SOCIAL_SITE_URL` (default `https://monitor.fvg.it`), `META_GRAPH_VERSION` (default `v23.0`).

Le piattaforme senza secret vengono saltate.

### 5. cron-job.org (avvio puntuale)
1. Token GitHub *fine-grained*: owner `FVG-codex`, solo repository `fvg-monitor`, permesso **Actions: Read and write**.
2. Cronjob su cron-job.org (fuso **Europe/Rome**): **07:30** e **08:00** (riserva) per il meteo del mattino, **19:30** e **20:00** (riserva) per "Domani in FVG", più uno **ogni 10 minuti** per i terremoti (dal 27/12/2026). Tutti identici: lo script decide da solo cosa pubblicare e non pubblica mai due volte. Il repository è pubblico, quindi le esecuzioni frequenti di GitHub Actions non hanno costi:
   - URL: `https://api.github.com/repos/FVG-codex/fvg-monitor/actions/workflows/social.yml/dispatches`
   - Metodo `POST`
   - Headers (chiave **senza** i due punti): `Accept` = `application/vnd.github+json`; `Authorization` = `Bearer <token>`; `X-GitHub-Api-Version` = `2022-11-28`; `Content-Type` = `application/json`
   - Body: `{"ref":"main","inputs":{"modo":"auto"}}`
   - Risposta corretta del test: **204 No Content**

**Scadenze:** il token GitHub scade il **26/12/2027** (rigenerarlo e aggiornare `Authorization` su entrambi i cronjob). La versione API `2022-11-28` verrà dismessa il **10/03/2028** (aggiornare `X-GitHub-Api-Version`).

## Uso

- **Prova**: *Actions → Social (post programmati) → Run workflow → modo `anteprima`*. Arriva tutto (card + i 4 testi) solo nella tua chat privata. Non contatta Meta.
- **Pubblica subito**: modo `forza` (salta l'orario ma non pubblica due volte lo stesso post nello stesso giorno). Con `piattaforme` = `facebook` o `instagram` si può provarne una sola.
- **Errori**: arrivano in privato su Telegram. Con code 190 controllare prima che il token salvato sia intero (Debugger), poi eventualmente rigenerarlo dal passo 3.3. Il "riprovo tra 15 minuti" vale solo se il workflow viene riavviato: con cron-job.org riparte alle 08:00, altrimenti rilanciarlo a mano in modo `forza`.

## Aggiungere un nuovo post programmato
1. `lib/social/<nome>.tsx` che implementa `GeneratoreSocial` (vedi `meteoMattino.tsx`).
2. Registrarlo in `lib/social/index.ts`.
3. Aggiungerlo a `PROGRAMMA` in `scripts/social-publish.mjs` (orario, finestra, piattaforme).
4. Creare un cronjob su cron-job.org all'orario del nuovo post (stesso URL, header e body).
