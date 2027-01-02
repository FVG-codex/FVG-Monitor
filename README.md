# FVG Monitor

Sito "monitor" per il Friuli Venezia Giulia, ispirato a worldmonitor.app: meteo,
allerte, viabilità, ambiente e notizie della regione in un'unica pagina, più 4
pagine dedicate alle province (`/trieste`, `/udine`, `/gorizia`, `/pordenone`).

Stile: palette Adriatico notturno, Barlow Condensed + Newsreader + JetBrains
Mono, chip di zona A/B/C/D come elemento firma ricorrente (vedi
[mockup originale](fvg-monitor-mockup.html)).

## Setup locale

```bash
npm install
cp .env.example .env.local   # poi compila con i valori Supabase (vedi sotto)
npm run dev                  # http://localhost:3000
```

## Setup da fare una tantum (account personali)

Questi passaggi richiedono i tuoi account (GitHub/Vercel/Supabase) e non
possono essere eseguiti da qui:

1. **Repository Git** — `git init && git add . && git commit -m "..."`, poi crea
   un repository su GitHub e collegalo (`git remote add origin ...`)
2. **Supabase** — crea un progetto (**regione EU/Francoforte**), esegui
   `supabase/schema.sql` nell'SQL Editor, copia `URL` e `anon public key` in
   `.env.local`
3. **Vercel** — importa il repository, aggiungi le stesse variabili
   d'ambiente (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   nelle impostazioni del progetto — il deploy parte da solo ad ogni push
4. **Secrets GitHub Actions** (*Settings → Secrets and variables → Actions*):
   - `SUPABASE_URL` — stesso valore di `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` — chiave **service_role** (Project Settings →
     API → Legacy anon, service_role API keys). **Non** la chiave anon: questa
     bypassa Row Level Security ed è l'unica autorizzata a scrivere. Non va mai
     in `.env.local` né nel codice del sito

Il workflow `.github/workflows/ingest-light.yml` gira ogni 15 minuti e popola
tutti i moduli elencati sotto. Puoi lanciarlo a mano dalla tab *Actions* →
"Ingestion leggera" → "Run workflow" per un primo popolamento immediato.

## Struttura

```
app/            pagine Next.js (App Router)
  page.tsx        homepage — vista d'insieme
  trieste/        pagina dedicata Trieste
  udine/          pagina dedicata Udine
  gorizia/        pagina dedicata Gorizia
  pordenone/      pagina dedicata Pordenone
components/     componenti riutilizzabili (un file per modulo, vedi sotto)
lib/            client Supabase + configurazione condivisa delle 4 province
supabase/       schema.sql del database
scripts/        ingest-light.mjs — tutti i job di ingestione dati
.github/        workflow di ingestione schedulata
```

## Moduli attivi

Ogni modulo ha una funzione `ingestXxx()` in `scripts/ingest-light.mjs` e un
componente React che legge da Supabase con lo stesso nome.

| Modulo | Fonte | Note |
|---|---|---|
| **Meteo** (4 province) | Bollettino OSMER ARPA FVG | Solo previsioni domani/dopodomani + osservazioni di ieri — i dati OSMER real-time non sono ripubblicabili prima di 24h |
| **Condizioni live** (4 province) | Widget ufficiale ARPA FVG | Uno per capoluogo, vedi sezione widget sotto |
| **Notizie** | RSS ANSA FVG | Solo titolo/link/data — il feed dichiara "for personal use only", da rivalutare se il progetto cresce |
| **Allerta Protezione Civile** (4 province) | Widget ufficiale PC FVG | Uno per capoluogo, vedi sezione widget sotto |
| **Bora/Vento** (4 province) | API monitoraggio PC FVG (CC BY 4.0) | Stazioni verificate: Trieste (212), Udine S+M (558), Gorizia aeroporto (65), Pordenone meteo (131) |
| **Pioggia** (4 province) | Stessa API, stesse stazioni | Sensori `P_1h` / `Prec_24_ore` |
| **Temperatura live** (4 province) | Stessa API, stesse stazioni | Sensore `T` — aggira il vincolo 24h di OSMER (fonte diversa, licenza esplicita) |
| **Livelli fiumi** (4 province) | Stessa API, stazioni idrometriche dedicate | Gorizia idro/Isonzo (66), Latisana 1 idro/Tagliamento (240), Pordenone Noncello (132), Francovez Rosandra/Trieste (602) |
| **Livello mare** | Stessa API, 3 stazioni costiere | Trieste (502), Grado (68), Lignano (77) — sensore `LIV_MARE_IGM42`, rilevante per l'acqua alta a Trieste |
| **Maree** — pagina dedicata `/maree` (da Ambiente) | Osservate: stessa API PC FVG (endpoint storico non documentato) · Previste: tide-forecast.com (non ufficiale, JSON `window.FCGON` incorporato nella pagina) | Due blocchi separati per stazione (picchi registrati oggi + previsione dei prossimi giorni) più un grafico "Andamento di oggi" con le 3 stazioni sovrapposte (osservato continuo, previsione tratteggiata) — vedi nota "Maree" sotto per fonti e decisioni |
| **Qualità acque di balneazione** — homepage | Dataset Socrata ARPA FVG "Acqua - Acque di Balneazione" (`fpj6-y9vk`) | `BalneazionePanel.tsx`, un tab per provincia. 66 punti di monitoraggio in tutta la regione (non solo i capoluoghi) — sia acque marino-costiere sia acque interne (laghi, fiumi). Provincia ricavata dal codice ufficiale `id_area_balneazione` (`IT006` + codice provincia ISTAT: 030 Udine, 031 Gorizia, 032 Trieste, 093 Pordenone), più affidabile del match per nome usato altrove. Per ciascun punto, esito favorevole/sfavorevole sull'ultimo prelievo confrontando enterococchi/E. coli con i valori limite per singolo campione dell'Allegato A del D.Lgs 116/2008 (soglie diverse tra acque marine e interne) — **non** è la classificazione stagionale eccellente/buona/sufficiente/scarsa (quella si basa sul 95°/90° percentile di 4 stagioni, non riproducibile da un solo prelievo). Indicativo, non sostituisce un'eventuale ordinanza comunale di divieto |
| **Qualità dell'aria** (4 province, 4 inquinanti a tab) | 4 dataset Socrata ARPA FVG: PM10 (`qp5k-6pvm`), PM2.5 (`d63p-pqpr`), Ozono (`7vnx-28uy`), NO2 (`ke9b-p6z2`) | Un unico pannello (`AriaQualitaPanel.tsx`) con tab per inquinante — dato giornaliero/orario con qualche giorno di ritardo (validazione ARPA). Match per nome città in `ubicazione` (il campo `rete` esisteva nei dati storici ma non in quelli recenti). Soglie: PM10 50 µg/m³, PM2.5 linea guida OMS 15 µg/m³ 24h (l'Italia ha solo limite annuale), Ozono 120 µg/m³ media mobile 8h, NO2 200 µg/m³ media oraria. Pordenone spesso "n.d." per l'ozono: la stazione storica è dismessa dal 2013-2014 |
| **Pollini** (tab per provincia) | Dataset Socrata ARPA FVG "Aria - Pollini" (`rnci-smsu`), rete aerobiologica POLLnet | `PolliniPanel.tsx`, un tab per provincia invece che per genere (a differenza del pannello qualità aria) — dentro ogni tab, i generi con presenza rilevata questa settimana (media > 0 granuli/m³), ordinati dal più alto. Dato **settimanale** (rilevamento continuo, pubblicazione a cadenza settimanale), non giornaliero. Stazioni attive verificate manualmente (agosto 2026): Trieste (Castello di S. Giusto), Lignano Sabbiadoro e Tolmezzo (entrambe provincia di Udine — nessuna stazione è nel capoluogo), Pordenone. **Nessuna stazione attiva in provincia di Gorizia** (Monfalcone, l'unica storica lì, ferma al 2011) — gap reale della rete regionale, il tab mostra il messaggio esplicito invece di "n.d." silenzioso. Nessuna classificazione di rischio (assente/scarsa/media/alta): ARPA la pubblica ma con soglie diverse per ciascun genere, non estratte in modo affidabile — mostriamo solo il dato grezzo, rimandando al bollettino ufficiale per l'interpretazione |
| **Sport** — hub `/sport` | — | Riquadro con icona per ciascuno sport, punto di ingresso a `/calcio`, `/basket`, `/baseball` — raggiungibile dal menu ad amburger. Ogni pagina sportiva ha un link "← Sport" per tornare all'hub |
| **Calcio** — pagina dedicata `/calcio` | gare.lnd.it (LND Comitato FVG) | App Inertia.js: la pagina incorpora l'intero stato (partite + classifica) in un tag `<script data-page="app">`, estratto con `cheerio` — niente scraping di HTML visibile. 9 campionati (Eccellenza, Promozione, Prima Categoria A/B/C, Seconda Categoria Gorizia/Pordenone/Udine-B/Udine-C — quest'ultima organizzata per provincia invece che su gironi regionali unificati) selezionabili da tab in pagina — vedi `COMPETIZIONI_CALCIO` in `ingest-light.mjs` per aggiungerne altri. **Due stagioni sempre in ingestione** (`CALCIO_STAGIONI` in `ingest-light.mjs`, snapshot `calcio:<slug>:<stagione>`): quella corrente (default in UI) e la precedente, consultabile da un toggle "Stagione" a fondo pagina su `/calcio` (`CalcioPage.tsx`). **⚠️ Promemoria annuale**: a inizio di ogni nuova stagione (di solito settembre) va aggiornato manualmente l'array `CALCIO_STAGIONI` (nuovo anno in `[0]`, quello uscente scala a `[1]`) e lo `STAGIONI` corrispondente in `CalcioPage.tsx` — altrimenti il sito resta bloccato sulle due stagioni precedenti. Aggiornato il 31/08/2026: `["2026", "2025"]`, verificato che gare.lnd.it pubblica già il calendario 2026/27 (screenshot utente, 1ª giornata 5 settembre 2026) |
| **Basket** — pagina dedicata `/basket` | fip.it/risultati (FIP) | A differenza del calcio, qui i dati sono già nell'HTML servito dal server (nessun tag JSON incorporato) — scraping diretto con `cheerio`. **Nota di fragilità aggiuntiva**: l'URL non specifica un girone/comitato esplicito come per il calcio, la pagina mostra un "default" (al momento Trieste, Serie C/Divisione Regionale 1) che potrebbe cambiare lato FIP nel tempo — se i dati smettono di tornare coerenti, verificare se serve un URL più specifico. Estendibile via `COMPETIZIONI_BASKET` in `ingest-light.mjs` |
| **Baseball & Softball** — pagina dedicata `/baseball` | live.baseballfvg.it (sito dell'utente, con 2 route API dedicate: `/api/calendario`, `/api/classifiche`) | Fetch semplice, nessuna protezione anti-bot (a differenza del tentativo iniziale con fibs.it direttamente, bloccato con HTTP 403). Le competizioni (Serie A Silver, Serie B Baseball, Serie A2 Softball) vengono scoperte dinamicamente dal calendario filtrato `fvg=true`. Squadre FVG evidenziate in ciano, classifiche raggruppate per girone |
| **Tennis** — pagina dedicata `/tennis` | API FITP (Federazione Italiana Tennis e Padel), `dp-myfit-test-function-v2.azurewebsites.net` | 6 classifiche (Maschile/Femminile × 2ª/3ª/4ª categoria) Top 10 FVG per grado di classifica — vedi nota "Tennis" sotto per i dettagli (sortcolumn server-side inaffidabile, ordinamento e deduplica fatti lato ingest) |
| **Sci** — pagina dedicata `/sci` | API FISI (Federazione Italiana Sport Invernali), `comitati.fisi.org` (WordPress admin-ajax) | Calendario gare (non classifica) FVG, sport invernali — fondo, salto, combinata nordica, biathlon, alpino ecc. — vedi nota "Sci" sotto |
| **Webcam regionali** — pagina dedicata `/webcam` | osmer.fvg.it (CC BY-SA 3.0) + turismofvg.it (Panomax/Feratel, statico) | OSMER fa da specchio/proxy delle immagini di terze parti sul proprio dominio (`data-src` relativo) — le mostriamo da un unico dominio. Ogni card è cliccabile e apre la fonte originale (`data-url`) in una nuova scheda; se l'immagine non carica, mostra "Anteprima non disponibile" (`WebcamCard.tsx`, componente condiviso con `/viabilita`). **Nota sulla provincia**: le "zone geografiche" di OSMER non coincidono sempre con i confini provinciali (es. "Costa ovest e Laguna" include sia Grado/GO sia Lignano/UD) — mappa comune→provincia il più precisa possibile (`OSMER_COMUNE_PROVINCIA`), con fallback sulla zona quando il nome non è riconosciuto. Le webcam autostradali (A4/A23/A28/SR354) sono escluse qui e vivono in `/viabilita`. I panorami 360° di turismofvg.it (Panomax/Feratel) sono hardcoded in `WebcamPage.tsx` (elenco statico, non cambia spesso) — embeddati come iframe, non scrapati. **Non verificato**: se l'API monitor.protezionecivile.fvg.it abbia un endpoint webcam (non sembra dall'elenco sensori già esplorato, ma non controllato esplicitamente) |
| **Meteo** — pagina dedicata `/meteo` | Riusa componenti già esistenti (nessuna nuova ingestione) | Consolida bollettino OSMER + temperatura live + widget ARPA + vento + pioggia + radar, organizzati per provincia (o "Tutta la regione"). Raggiungibile dal menu ad amburger, in cima |
| **Radar meteo** | API monitoraggio PC FVG, gruppo `radar` | Solo il radar di Fossalon (id 1) è attivo — Lussari e Mosaico risultano spenti (`status: "X"`). 4 prodotti selezionabili da tab, ciascuno con una breve spiegazione in pagina: `SRTLBM_1` (pioggia, mm), `SSI` (severità temporale), `HMC` (classificazione idrometeore — pioggia/neve/grandine), `LBM_V` (velocità Doppler, m/s) — tutti recuperati in un'unica chiamata (`/radars/1/products` restituisce già tutti i prodotti disponibili insieme). Le immagini sono **trasparenti fuori dalle zone colorate** (nessuna base geografica) — sovrapposte a una vera mappa (Leaflet + tile OpenStreetMap) usando l'`extent` fornito dall'API stessa (`RadarMeteoMap.tsx`, caricato dinamicamente lato client — Leaflet richiede il DOM del browser) |
| **Terremoti** — pagina dedicata `/terremoti` | INGV (FDSN Event Web Service, standard internazionale, gratuito) | L'API PC FVG ha uno schema dati "Earthquake" predisposto ma **nessun endpoint GET pubblicato** per interrogarlo — usiamo quindi la fonte ufficiale italiana per la sismologia. Filtrato per area geografica FVG (bounding box), ultimi 30 giorni. Mappa Leaflet con marker colorati per magnitudo (`TerremotiMap.tsx`) + elenco cronologico |
| **Viabilità** — pagina dedicata `/viabilita` (nel menù ad amburger) + pannello homepage | InfoViaggiando (eventi, feed WFS non dichiarato pubblico — stessa cautela di ANSA) + OSMER (webcam A4/A23/A28/SR354) | La pagina dedicata combina il pannello eventi (`ViabilitaPanel`, stesso dato del pannello homepage), il prezzo carburanti e le webcam autostradali filtrate dallo stesso snapshot `webcam:osmer` usato da `/webcam` |
| **Colonnine elettriche** — pagina dedicata `/colonnine-elettriche` (riassunto su `/viabilita`) | OpenChargeMap (registro comunitario, richiede una chiave API gratuita) | Mappa di tutte le colonnine di ricarica EV censite in FVG, con selettore di posizione (geolocalizzazione browser o ricerca manuale via Nominatim/OpenStreetMap) e filtro per raggio (10/30/50/100 km). Dato comunitario non garantito aggiornato — ogni colonnina mostra la propria data di verifica, vedi nota "Colonnine elettriche" sotto per i dettagli e i limiti noti |
| **Trasporti** — pagina dedicata `/trasporti` (nel menù ad amburger) | Trieste Airport (voli) + ViaggiaTreno (treni, vedi nota "Ferrovie" sotto) + TPL FVG (autobus, vedi nota "Autobus" sotto) | Pagina distinta da Viabilità (quella resta sul traffico stradale). Contiene il pannello voli (stesso `VoliPanel`/dato `voli:trieste-airport` della homepage), il pannello treni (`TreniPanel.tsx`, fetch lato client verso una Route Handler nostra che interroga ViaggiaTreno lato server) e il pannello autobus (`AutobusPanel.tsx`, fetch **diretto dal browser** verso TPL FVG, niente proxy — vedi nota "Autobus" per il perché) |
| **Prezzo carburanti** (benzina, gasolio, GPL) — homepage + pagina `/viabilita` | CSV ufficiale MIMIT (`MediaRegionaleStradale.csv`, pubblicato ogni mattina alle 8:00) | `CarburantiPanel.tsx`, un solo valore per l'intera regione per ciascun carburante (non per provincia — è così che il ministero lo pubblica, il dato regionale FVG non è scorporato per provincia). Benzina e gasolio self-service, GPL servito (unica modalità rilevante in Italia per ciascuno) — snapshot unico `carburanti` (`{ carburanti: { benzina, gasolio, gpl } }`). Il CSV include anche il metano (servito), non ingerito perché non richiesto — estendibile in futuro aggiungendo una voce a `CARBURANTI_TIPI`. Formato CSV non standard (riga "Aggiornamento" prima dell'intestazione, `;` come separatore) — parsing manuale in `ingest-light.mjs`, nessuna libreria CSV necessaria |
| **Eventi** | Scraping HTML turismofvg.it | Pagina server-rendered, no browser headless — fragile per natura (classi CSS specifiche) |
| **TGR** | — | Nessun feed trovato, link statico alla sezione ufficiale |
| **Trieste Airport** | Scraping HTML triesteairport.it | Stesso approccio degli Eventi, stessa fragilità |
| **Registro modifiche** — pagina dedicata `/changelog`, link nel footer di ogni pagina | Dati statici, `lib/changelog.ts` | Cronologia di ciò che è cambiato sul sito, più recente in cima — vedi nota "Registro modifiche" sotto per il promemoria di aggiornamento |
| **Aviazione** — pagina dedicata `/aviazione` (nel menù ad amburger) | Dati statici raccolti da webaai.it + qnhfly.com, `lib/aviostrutture.ts` | 32 aviostrutture FVG (aeroporti, aviosuperfici, campi volo, elisuperfici), mappa + elenco filtrabile per categoria, con orientamento/lunghezza/pavimentazione pista dove disponibili — vedi note "Aviazione" sotto per i limiti (dati premium esclusi, ecc.) |
| **Farmacie** — hub `/farmacie` (nel menù ad amburger) + 2 pagine | Dataset Socrata Regione FVG "Farmacie di turno" (`jbxd-m6xe`) | Hub con 2 card (stesso pattern di `/sport`/`/strutture-ricettive`): `/farmacie-tutte` (elenco completo, orari di oggi + contatti) e `/farmacie-di-turno` (solo le aperture straordinarie di oggi). Un solo componente `FarmaciePage.tsx` (prop `soloTurno`), stessa snapshot Supabase filtrata client-side — vedi nota "Farmacie" sotto per i dettagli sul calcolo del giorno, sul fuso orario e sulla finestra dati |
| **Strutture ricettive** — hub `/strutture-ricettive` (nel menù ad amburger) + 8 pagine dedicate | 8 dataset Socrata Regione FVG (uno per tipo), `lib/struttureRicettive.ts` | Bed & Breakfast, Affittacamere, Campeggi e Villaggi Turistici, Alloggi Agrituristici, Alberghi Diffusi, Strutture Ricettive a carattere Sociale, Dry Marina/Marina Resort, Rifugi Alpini Escursionistici — un hub con una card per tipo (stesso pattern di `/sport`), ciascuno con la propria pagina (tab per provincia + ricerca testuale). Nessuna mappa: la fonte non pubblica indirizzo, telefono né coordinate per queste 8 categorie — vedi nota "Strutture ricettive" sotto |

**Abbandonato**: trasporto pubblico TPL FVG — nessun endpoint pubblico per il
tracciamento GPS trovato (verificato via devtools/WebSocket), solo l'elenco
statico delle fermate, ritenuto di scarso interesse.

## Widget ufficiali ARPA e Protezione Civile

Il sito è organizzato per provincia, quindi entrambi i widget richiedono
**4 richieste separate**, una per capoluogo (Trieste, Udine, Gorizia,
Pordenone):

- **Meteo**: [widget.meteo.fvg.it](https://widget.meteo.fvg.it) → 4 URL di
  script ricevuti via email → incollali in `components/MeteoWidgetSlot.tsx`
  (`WIDGET_URL_PER_CITTA`). Usano `document.write()`, quindi girano dentro un
  `<iframe>` isolato (`ArpaWidgetEmbed.tsx`) — nessuna azione extra richiesta.
- **Allerte**: [protezionecivile.fvg.it/it/widget-allerta](https://www.protezionecivile.fvg.it/it/widget-allerta)
  → 4 snippet ricevuti → incollali in `components/AllertaWidgetSlot.tsx`
  (`SNIPPET_PER_CITTA`, tra backtick). Se lo snippet è uno `<script src="...">`
  che usa `document.write()`, va isolato come sopra invece di `HtmlEmbed`.

## Resilienza di rete

Tutte le chiamate `fetch` dello script passano da `fetchConRetry()` (3
tentativi, con breve pausa crescente tra uno e l'altro) — le fonti esterne
hanno occasionalmente timeout transitori (`ETIMEDOUT`), e senza retry un
singolo timeout fa fallire l'intero job anche se gli altri moduli sono
andati a buon fine.

L'esecuzione risulta "rossa" su GitHub Actions solo se **tutti** i moduli
falliscono (segno di un problema comune e serio, es. credenziali Supabase
rotte) — non più per il fallimento persistente di un singolo modulo (es.
un blocco di rete specifico verso una fonte, come capitato con
`pianiemergenza.protezionecivile.fvg.it` da GitHub Actions). Ogni job
fallito viene comunque loggato per nome, per capire subito cosa non ha
funzionato in una singola esecuzione.

### Fix — esecuzione rimasta "queued" per oltre 10 minuti (26/08/2026)

Segnalato dall'utente: un'esecuzione dell'ingestione leggera rimasta
"queued" per oltre 10 minuti, non cancellabile dall'interfaccia GitHub.
Verificato su githubstatus.com: nel momento esatto della segnalazione era
in corso un incident reale lato GitHub ("Incident with Actions" — un
failover di database — e "Disruption with some GitHub services") — la
causa immediata di **quel** blocco è quindi un disservizio della
piattaforma, non un bug del progetto: in questi casi l'unica cosa da fare
è aspettare che GitHub risolva.

Rimaneva però un vero punto debole indipendente dall'incident, aggravato
dallo scraper turismofvg.it aggiunto lo stesso giorno (~40 chiamate
`fetch` sequenziali per esecuzione, molte verso siti terzi meno affidabili
delle API della Regione): senza un timeout esplicito, una singola fonte
che accetta la connessione ma non risponde mai può tenere bloccato il job
per diversi minuti a tentativo (default del fetch nativo di Node), e
senza un gruppo di concorrenza nel workflow le esecuzioni successive del
cron (ogni 15 minuti) partono comunque in parallelo invece di aspettare —
in caso di blocco reale, si accumulano finché non si esaurisce il limite
di job concorrenti dell'account, e le nuove restano "queued" indefinitamente.

**Corretto (indipendentemente dall'incident, come prevenzione)**:
- `fetchConRetry()` in `scripts/ingest-light.mjs` ora usa un
  `AbortController` con timeout di 20 secondi per tentativo, invece di
  aspettare il timeout di default del fetch nativo.
- `.github/workflows/ingest-light.yml`: aggiunto `timeout-minutes: 10`
  sul job (tetto rigido, sotto i 15 minuti del cron) e un blocco
  `concurrency` con `cancel-in-progress: true` — se una nuova esecuzione
  parte mentre la precedente è ancora in corso, questa viene cancellata
  invece di restare bloccata, azzerando la possibilità di accumulo.

## Fix — Allerte mai realmente collegate, poi spostate lato client (fatto)

Scoperto che il banner allerta in homepage e il pannello "Allerte · Zone"
erano rimasti **dati statici scritti a mano** fin dallo scaffold iniziale
(mai collegati a una fonte reale). Trovato l'endpoint reale dietro il
widget ufficiale (`pianiemergenza.protezionecivile.fvg.it/api/alerts.jsonp`,
formato JSONP) — ma si è rivelato **bloccato in modo persistente per le
richieste da GitHub Actions** (timeout di connessione TCP puro, confermato
su più tentativi anche a sito raggiungibile normalmente da browser).

**Soluzione finale**: spostato interamente lato client (`lib/jsonp.ts` +
`lib/allerte.ts`) — i componenti React (`AlertBannerLive`,
`AllertaZonePanel`, `ZonaAllertamentoLive`) interrogano l'endpoint JSONP
**direttamente dal browser** di chi visita il sito, esattamente come fa
già il widget ufficiale — bypassa il blocco perché usa l'indirizzo IP del
visitatore, non quello di GitHub Actions. Nessun dato passa più da
Supabase per questo modulo.

**Scoperta importante**: l'API restituisce la zona di allertamento reale
per comune (via istatcode), e non sempre coincide con la mappa statica
provincia→zona in `lib/province.ts` (es. Trieste risultata zona D per
un'allerta, non C come assunto lì). La zona è disponibile **solo quando
c'è un'allerta attiva** — senza allerte attive, i chip di zona mostrano
"—" invece di indovinare una lettera potenzialmente sbagliata.

## Note di fragilità

I moduli **Eventi** e **Trieste Airport** fanno scraping HTML (non un'API
dichiarata) — dipendono da classi CSS specifiche ispezionate manualmente via
devtools. Se i siti sorgente cambiano veste grafica, i rispettivi
`ingestXxx()` in `scripts/ingest-light.mjs` andranno aggiornati ripetendo lo
stesso procedimento di ispezione.

## Ferrovie — dentro `/trasporti`

Dati treni in tempo reale (partenze/arrivi) per un elenco di stazioni della
regione, dentro la pagina `/trasporti` (distinta da `/viabilita`, che resta
sul traffico stradale). Fonte: **ViaggiaTreno** (Trenitalia/RFI), API REST
non ufficiale/non documentata pubblicamente — stessa cautela già usata per
InfoViaggiando e ANSA in questo progetto.

Il sito ha un frontend nuovo (SPA) dal 2026: il vecchio percorso API
`viaggiatrenonew/resteasy/...` citato in guide di terze parti (spesso datate
2015-2020) **non funziona più** — reindirizza a una pagina "nuovo sito
disponibile qui". L'API è però ancora viva sotto un percorso diverso,
verificato manualmente in questa sessione (agosto 2026):

- Base: `https://www.viaggiatreno.it/infomobilitamobile/resteasy/viaggiatreno/`
  — HTTPS, non HTTP (vedi cronologia bug sotto).
- Ricerca stazione: `autocompletaStazione/{testo}` → testo semplice
  `NOME|CODICE` (es. `TRIESTE CENTRALE|S03317`)
- Partenze: `partenze/{codiceStazione}/{orario}` — `{orario}` nel formato
  `Sat Aug 22 2026 22:18:00 GMT+0200` (stile `Date.toString()` di
  JavaScript), risponde con un array JSON (numeroTreno, categoria,
  destinazione, orarioPartenza, ritardo, binarioEffettivo/Programmato,
  stato, circolante, nonPartito, arrivato — testato con dati reali)
- Arrivi: stessa struttura su `arrivi/{codiceStazione}/{orario}`

Stazioni attive (elenco piatto in `STAZIONI_TRENI`, non più legato 1:1 alle
4 province — vedi sotto): Trieste Centrale `S03317`, Udine `S03026`,
Gorizia Centrale `S03304`, Pordenone `S02701`, Monfalcone `S03310`,
Trieste Airport `S03213`, Tarvisio Boscoverde `S03015`. Altre stazioni
verranno aggiunte in futuro su richiesta — codici sempre verificati
manualmente con `autocompletaStazione/{testo}` prima di aggiungerle.

**Cronologia bug "dati treni mai raccolti" (agosto 2026):**

1. Prima versione di `lib/treni.ts` chiamava l'API direttamente dal browser
   (fetch lato client, come le allerte) usando `http://` come base. In
   produzione (Vercel forza HTTPS) il browser blocca in silenzio le
   richieste "mixed content" verso un endpoint `http://` da una pagina
   `https://` — nessun errore visibile, il modulo restava fermo su "dati
   non disponibili". **Fix 1**: cambiata la base in `https://`.
2. L'utente ha confermato via screenshot che il problema persisteva
   identico anche dopo il fix HTTPS (voli OK, treni sempre "dati non
   disponibili", sia sera che mattina dopo). Causa più probabile: l'API di
   ViaggiaTreno non è pensata per essere chiamata da domini terzi e non
   manda header CORS (`Access-Control-Allow-Origin`) — il browser scarta
   quindi la risposta a qualunque fetch cross-origin verso quell'host,
   anche quando la richiesta di rete va a buon fine lato server. L'errore
   che ne risulta lato JavaScript è generico ("Failed to fetch"),
   indistinguibile nel nostro `catch` da qualunque altro fallimento —
   stesso identico sintomo del bug HTTP/HTTPS precedente. **Fix 2**
   (architetturale, sostituisce il fetch diretto): il fetch verso
   ViaggiaTreno ora avviene **server-side**, dentro una Route Handler
   Next.js (`app/api/treni/[tipo]/[stazione]/route.ts`), che non è mai
   soggetta a CORS (restrizione che esiste solo per richieste fatte da un
   browser). `lib/treni.ts`, lato client, chiama solo questa route sul
   nostro stesso dominio (`/api/treni/...`, same-origin, nessun CORS
   possibile) e la route interroga ViaggiaTreno lato server, normalizza i
   dati e li restituisce già pronti. Confermato dall'utente: dopo questo
   fix i dati arrivano regolarmente (voli e treni entrambi popolati).
3. Con i dati finalmente in arrivo, l'utente ha segnalato un problema di
   visualizzazione: treni non ancora partiti (es. partenza schedulata più
   tardi nella mattinata) venivano mostrati come **"Cancellato"** invece
   che "Non ancora partito" — confermato con screenshot a confronto col
   widget ufficiale ViaggiaTreno, che per quegli stessi treni mostra
   correttamente "non partito". Causa: la logica in `normalizzaRiga()`
   usava `circolante === false` come indicatore di cancellazione, ma dai
   dati reali (verificati con una nuova chiamata all'API) risulta che
   `circolante` è `false` per **qualunque** treno non ancora partito
   (diventa `true` solo dopo la partenza effettiva) — non è affatto un
   indicatore di soppressione, nonostante il nome suggerisca il contrario.
   **Fix 3**: sostituito con `provvedimento` (0 regolare, 1 treno
   cancellato, 2 treno parzialmente cancellato/deviato/riprogrammato —
   valori dedotti da documentazione di terze parti sull'API, dato che
   ViaggiaTreno non pubblica una spec ufficiale), aggiunto un nuovo stato
   intermedio `"modificato"` per il caso 2 (distinto da una cancellazione
   piena), e il testo mostrato ora usa **il testo ufficiale di
   ViaggiaTreno stesso** (`compRitardo[0]`, lo stesso testo del loro
   widget, es. "non partito", "ritardo 1 min.") invece di una frase
   ricostruita a mano, per restare sempre coerente con la fonte.

Nota tecnica sulla Route Handler: gira su funzioni serverless che su Vercel
girano in fuso orario UTC, non Europe/Rome — se il parametro `{orario}`
fosse calcolato con `Date.prototype.getHours()` (che usa il fuso del
processo) risulterebbe sbagliato di 1-2 ore rispetto all'Italia. Per questo
`formattaOrarioRichiesta()` nella route usa esplicitamente
`Intl.DateTimeFormat` con `timeZone: "Europe/Rome"` per calcolare sia l'ora
locale italiana sia il relativo offset UTC (gestendo CET/CEST
automaticamente), indipendentemente dal fuso orario del server — verificato
con `TZ=UTC node -e ...` che produce l'offset corretto sia in agosto
(`GMT+0200`) che in gennaio (`GMT+0100`).

Non verificato (perché non riproducibile da questa sessione senza un
browser reale in un ambiente di produzione): se l'endpoint ViaggiaTreno
blocchi anche IP di datacenter/cloud in generale — non dovrebbe più
rilevare visto che ora il fetch verso ViaggiaTreno parte dal server Vercel
e non più dal browser del visitatore, ma è un'ipotesi da tenere presente se
il problema dovesse ripresentarsi anche col proxy.

## Autobus — dentro `/trasporti`

Passaggi (arrivi e partenze insieme, a differenza dei treni) in tempo
reale per le fermate degli autobus, dentro `/trasporti` accanto a Voli e
Treni. Fonte: **TPL FVG** (myCicero), API REST non ufficiale/non
documentata pubblicamente — stessa cautela già usata per ViaggiaTreno.

A differenza di ViaggiaTreno, questa sessione non è mai riuscita a
raggiungere l'endpoint reale da sola: né WebFetch (vede solo l'HTML
statico iniziale della pagina di ricerca fermate su tplfvg.it — i dati
arrivano via chiamate JS che non può osservare) né un tentativo diretto
sul sottodominio `realtime.tplfvg.it` (irraggiungibile anche solo per il
suo `robots.txt`, verificato più volte — coerente col blocco IP di
datacenter/cloud poi confermato per il bug sotto: questo stesso sandbox
è quasi certamente un altro IP di quel tipo). L'endpoint è stato scoperto
dall'utente stesso, ispezionando la scheda Rete/Network del proprio
browser mentre usava `https://tplfvg.it/it/orari/mappa/` e poi
`https://realtime.tplfvg.it/?stopcode=...` (il sottodominio dedicato al
tempo reale, linkato da un bottone "Realtime" nei risultati di ricerca
fermata):

- Base: `https://realtime.tplfvg.it/API/v1.0/polemonitor`
- Passaggi (arrivi + partenze insieme): `mrcruns?StopCode={codice}&IsUrban=true`
  — risponde con un array JSON (`Line`, `TransitType` — `"ArrivalAtStop"` o
  `"DepartureFromStop"`, distingue arrivo/partenza — `Destination`,
  `Departure`, `ArrivalTime` già in formato `HH:MM`, `Race`, `Direction`,
  `Platform`, `IsStarted`, `Latitude`/`Longitude` — testato con dati reali)
- Anagrafica fermata: `info?StopCode={codice}` — risponde con `Address`,
  coordinate, `IsUrban`/`IsExtraUrban`/`IsMaritime`/`IsStation`

**Nota su `IsUrban`**: per la fermata di verifica (`TS608`, "TRIESTE
piazza della Libertà (autostazione)"), `/info` la classifica
`IsUrban:false` / `IsExtraUrban:true` — eppure la richiesta reale del
sito ufficiale a `/mrcruns` usa comunque `IsUrban=true` e riceve
regolarmente corse extraurbane (Grado, Aeroporto). Il parametro non
sembra quindi filtrare i risultati in base alla classificazione della
fermata; per ora `IsUrban=true` è tenuto costante nella Route Handler,
l'unico valore verificato con dati reali — da rivedere se una fermata
futura restituisse un array sospettosamente vuoto.

**Confermato dall'utente in produzione** (screenshot: pannello popolato
con corse reali, G51R per Aeroporto e G51A da Aeroporto).

**Blocchi (aggiornamento 23/08/2026)**: TPL FVG usa più codici fermata
distinti per pensiline/binari diversi che sono fisicamente lo stesso
posto — l'utente ha chiesto di unire più fermate vicine in un'unica
vista invece di una tab per codice. `BLOCCHI_AUTOBUS` in `lib/autobus.ts`
sostituisce il vecchio `FERMATE_AUTOBUS`: ogni blocco ha uno slug/nome
(diventa una tab nel pannello) e un elenco di fermate (`stopCode` +
`nome`). `fetchPassaggiBlocco()` interroga tutte le fermate del blocco
in parallelo (`Promise.allSettled`, non `Promise.all`: se una singola
fermata ha un problema momentaneo le altre restano visibili — errore
solo se **nessuna** fermata del blocco risponde), unisce i risultati e
li ordina cronologicamente per orario di transito reale (campo `Time`
dell'API, timestamp ISO completo — più preciso di `ArrivalTime`, che è
solo `HH:MM`). Ogni passaggio mostra anche la fermata fisica di origine
(`fermataNome` + `fermataCodice`), necessario perché più fermate di uno
stesso blocco possono condividere lo stesso indirizzo pubblicato.

Primo blocco: **Trieste**, 11 fermate intorno alla Stazione
Ferroviaria/Piazza della Libertà — indirizzi e coordinate verificati
dall'utente con una chiamata reale a `info?StopCode=...` per ciascuna
(vedi tabella sotto). 9 delle 11 condividono l'indirizzo "STAZIONE
FERROVIARIA" (pensiline diverse nello stesso piazzale, l'API non li
distingue oltre al codice); `32206` non ha un indirizzo pubblicato
dall'API ma le coordinate lo collocano a poche decine di metri dalle
altre, quindi resta nel blocco mostrato col solo codice.

| Codice | Nome mostrato | Indirizzo API | isUrban / isExtraUrban |
| --- | --- | --- | --- |
| `04007` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |
| `04011` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |
| `04022` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |
| `32206` | *(nessuno — indirizzo non pubblicato)* | *(vuoto)* | true / true |
| `04016` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |
| `04018` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |
| `04019` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |
| `04023` | Stazione Ferroviaria (varco Porto Vecchio) | stazione ferroviaria (varco porto Vecchio) | true / false |
| `TS608` | Piazza della Libertà (autostazione) | TRIESTE piazza della Libertà (autostazione) | false / true |
| `04015` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |
| `04014` | Stazione Ferroviaria | STAZIONE FERROVIARIA | true / false |

**Altre province, aggiunte il 23/08/2026** con lo stesso metodo (script
dalla console del browser, `info` + `mrcruns` per ogni codice, nessun
dato "a naso"):

| Blocco | Codice | Nome mostrato | Indirizzo API | isUrban / isExtraUrban |
| --- | --- | --- | --- | --- |
| Udine | `70101` | Viale Europa Unita (autostazione) | UDINE viale Europa Unita 37 (autostazione) | false / true |
| Udine | `UD237` | Viale Europa Unita (lato Stazione FS) | UDINE viale Europa Unita 54 (lato stazione FS) | true / false |
| Udine | `70C37` | Viale Europa Unita (fronte Stazione FS) | UDINE viale Europa Unita 99 (fronte stazione FS) | true / false |
| Gorizia | `CIPN0` | Centro Intermodale Passeggeri | GORIZIA Centro Intermodale Passeggeri | false / true |
| Gorizia | `CIPN1` | Centro Intermodale Passeggeri (corsia 1) | GORIZIA Centro Intermodale Passeggeri (corsia 1) | true / true |
| Gorizia | `CIPN4` | Centro Intermodale Passeggeri (corsia 4) | GORIZIA Centro Intermodale Passeggeri (corsia 4) | true / true |
| Gorizia | `CIPN5` | Centro Intermodale Passeggeri (corsia 5) | GORIZIA Centro Intermodale Passeggeri (corsia 5) | true / true |
| Pordenone | `P3322` | Stazione Ferroviaria | PORDENONE Stazione Ferroviaria | false / true |
| Pordenone | `UP129` | Stazione Ferroviaria | PORDENONE Stazione Ferroviaria | true / false |
| Trieste Airport | `G1650` | Aeroporto Trieste Airport | AEROPORTO Trieste Airport | false / true |
| Monfalcone | `M2033` | Stazione Ferroviaria | MONFALCONE stazione ferroviaria | true / true |
| Monfalcone | `M2019` | Stazione Ferroviaria (lato entrata) | MONFALCONE stazione ferroviaria (lato entrata) | true / true |

Nota: alcuni codici (es. `M2019`, `04022`, `32206`, `04016`, `04019`)
hanno restituito 0 corse nel momento del test — verificato che sia un
array vuoto valido, non un errore, quindi probabilmente solo un
momento senza passaggi programmati su quella pensilina specifica; da
tenere d'occhio se dovesse restare sempre vuoto.

Altri blocchi/fermate verranno aggiunti in futuro su richiesta esplicita
dell'utente, stesso metodo di verifica.

**Link alla pagina in tempo reale ufficiale per fermata (09/09/2026)**:
l'utente ha chiesto che ogni fermata (nome + codice, es. `TS608`) generi
un link diretto a `https://realtime.tplfvg.it/?stopcode=<codice>` — la
pagina web pubblica di TPL FVG per quella singola fermata (diversa
dall'API `polemonitor` sopra, che è il dato grezzo che usiamo noi).
Nuovo helper `urlRealtimeFermata()` in `lib/autobus.ts`. Due punti in
`AutobusPanel.tsx`: (1) la riga "fermata di origine" già mostrata sotto
ogni passaggio (nome · codice) è ora un link a quella pagina; (2) un
nuovo elenco "Fermate:" nel footer del pannello elenca **tutte** le
fermate del blocco selezionato con link, non solo quelle con un
passaggio attualmente visibile — altrimenti una fermata senza corse
imminenti (es. `32206`, sempre mostrata col solo codice non avendo un
nome pubblicato) non avrebbe mai avuto un link cliccabile. Stessa
convenzione di accessibilità già in uso nel sito per i link `target="_blank"`
(testo "(si apre in una nuova scheda)" invisibile a schermo).

`npx tsc --noEmit` pulito. Verificato con `next dev` + Chromium headless
(screenshot di `/trasporti`, blocco Trieste) che l'elenco fermate compare
correttamente e che gli `href` generati sono esattamente nella forma
richiesta (es. `https://realtime.tplfvg.it/?stopcode=TS608`, confermato
leggendo gli attributi `href` renderizzati, non solo a occhio).

**Scelta architetturale, AGGIORNATA dopo il bug sotto**: fetch
**direttamente dal browser** del visitatore, non un proxy server-side.
Partito diversamente (proxy `app/api/autobus/[stopCode]/route.ts` fin
dall'inizio, applicando la lezione di Ferrovie su mixed-content/CORS),
ma quel proxy si è rivelato lui stesso bloccato lato server per un
motivo diverso (vedi "Bug 1" sotto) — rimosso. `lib/autobus.ts` ora
chiama direttamente `https://realtime.tplfvg.it/...` dal browser
dell'utente finale.

**Bug 1 (dati mai disponibili, nonostante il proxy)**: l'utente ha
testato subito dopo la prima consegna — identico sintomo dei bug 1/2 di
Ferrovie ("Dati autobus non disponibili al momento"). Causa non ancora
confermata con certezza (questa sessione non riesce a raggiungere
`realtime.tplfvg.it` in nessun modo, nemmeno per leggerne il
`robots.txt` — fallimento di rete/timeout, non un errore HTTP, vedi sopra
— quindi non è possibile riprodurre il problema da qui). Prima ipotesi:
una protezione anti-bot (WAF/CDN) che blocca richieste senza intestazioni
"da browser vero". **Fix tentativo 1**: aggiunte intestazioni
`User-Agent`/`Accept`/`Referer` da browser alla richiesta server-side —
**confermato dall'utente che NON ha risolto** ("ancora una volta stesso
problema"). Aggiunto anche un campo `dettaglio` nella risposta JSON di
errore della route (non visibile nell'interfaccia, solo visitando
direttamente `/api/autobus/TS608` nel browser) con il messaggio reale
dell'errore — non ancora usato, in attesa che l'utente lo visiti e mandi
il contenuto.

Con l'ipotesi 1 smentita, l'utente ha visitato `/api/autobus/TS608`
direttamente: `dettaglio` conteneva `"TypeError: fetch failed"` — errore
generico di Node/undici per un fallimento di rete a basso livello.
**Fix tentativo 2**: `vercel.json` con `"regions": ["fra1"]`
(Francoforte, EU) al posto del default USA. Deployato, **smentito
anche questo**: dopo il redeploy `dettaglio` mostra ora
`"TypeError: fetch failed | cause: ConnectTimeoutError: Connect Timeout
Error (attempted address: realtime.tplfvg.it:443, timeout: 10000ms)"` —
stesso identico fallimento (timeout in fase di connessione TCP/TLS,
prima ancora di mandare l'HTTP request) da una regione USA E da una
regione EU. Questo esclude un semplice blocco per paese/continente.

**Ipotesi 3, CONFERMATA**: non è la geografia, ma la natura dell'IP. Un
pattern comune per le protezioni anti-scraping (Cloudflare e simili
offrono un'opzione dedicata) è bloccare a monte tutto il traffico
proveniente da intervalli IP noti di datacenter/cloud (AWS, GCP, Azure,
Vercel...) indipendentemente dal paese, lasciando passare solo IP
residenziali/mobili — e spesso lo fanno scartando silenziosamente la
connessione (da cui il timeout in fase di connect osservato nei fix 1 e
2, non un 403 applicativo) invece di rispondere con un errore HTTP.
Verificato chiedendo all'utente di lanciare, dalla console del browser
sul sito fvgmonitor stesso, un fetch diretto e cross-origin verso
`realtime.tplfvg.it`: **ha funzionato subito**, dati reali ricevuti,
nessun errore CORS (quindi l'endpoint accetta richieste cross-origin dal
browser — non lo si sapeva finché non è stato testato). Confermato anche
che cambiare regione Vercel (fix 2) non serviva a nulla per questo
motivo: qualunque IP di un provider cloud, USA o EU, viene trattato
uguale.

**Fix 3 (applicato, CONFERMATO risolto dall'utente)**: rimosso il proxy
server-side (`app/api/autobus/[stopCode]/route.ts`, cancellato) e la
normalizzazione dei dati grezzi spostata in `lib/autobus.ts`, che ora
chiama `https://realtime.tplfvg.it/API/v1.0/polemonitor/mrcruns?...`
**direttamente dal browser del visitatore** — bypassa il blocco alla
radice perché l'IP è quello del visitatore, non di un server. Eccezione
motivata e documentata al pattern standard "sempre proxy server-side"
(che resta valido per Ferrovie, dove funziona). Screenshot dell'utente:
pannello Autobus popolato con corse reali (G51R/G51A per/da Aeroporto).

**Bug 2 (17/12/2026, pannello bloccato su "Caricamento autobus…", mai
aggiornato)**: segnalato dall'utente mesi dopo il Fix 3 sopra. Verificato
dal vivo in produzione (bridge browser di questa sessione, pagina
`/trasporti`, blocco Trieste): il fetch diretto dal browser **funziona
correttamente** — dati reali ricevuti e pannello aggiornato entro un
minuto, stesso identico contenuto di un fetch manuale eseguito nella
stessa pagina/origine (`G51R per AEROPORTO 12:35`, confermato parola per
parola). Trovata però una lacuna reale nel codice, a prescindere dalla
riproduzione: `fetchPassaggiBlocco()` in `lib/autobus.ts` non impostava
alcun timeout sul `fetch()` verso `realtime.tplfvg.it`. Il `fetch()` del
browser non ha un timeout proprio — se la connessione verso l'API si
blocca silenziosamente per UNA sola fermata del blocco (rete/estensione/
antivirus del singolo visitatore, non necessariamente un problema del
sito), quella promise non si risolve mai; `AutobusPanel.tsx` fa `await`
sull'intero blocco in `carica()`, quindi l'intero pannello resta
bloccato sullo stato "loading" per sempre — non passa nemmeno allo stato
"error", perché non arriva mai un reject che lo faccia uscire da quello
stato. Più plausibile di un blocco permanente della fonte (smentito dal
test dal vivo sopra) per un sintomo descritto come persistente nel
tempo.

**Fix (applicato)**: aggiunto `signal: AbortSignal.timeout(8000)` al
`fetch()` di ciascuna fermata. Le altre fermate del blocco continuano a
essere mostrate (gestite comunque da `Promise.allSettled`, invariato); se
TUTTE le fermate del blocco sono bloccate, ora il pannello passa allo
stato "error" (`Dati autobus non disponibili`) dopo 8s invece di restare
bloccato all'infinito, e il polling ogni 60s riprova comunque alla
chiamata successiva.

**Pulizia collegata**: trovato ancora presente nel repository il file
`app/api/autobus/[stopCode]/route.ts` — il proxy server-side che il Fix
3 sopra documentava già come "rimosso"/"cancellato", ma la cancellazione
non risulta essersi mai salvata (nessun'altra parte del codice lo
importa: `AutobusPanel.tsx` chiama solo `lib/autobus.ts`). Era innocuo
per i visitatori reali (nessuno lo chiamava) ma fonte di confusione
diagnostica: questa stessa sessione lo ha prima testato per errore
visitando `/api/autobus/TS608` direttamente, ottenendo un 502 con
`ConnectTimeoutError` identico a quello già documentato nel Fix 1/2 — un
falso indizio, dato che quel percorso non è mai quello che un visitatore
reale attraversa. Rimosso ora per completare quanto il Fix 3 intendeva
già fare.

Verificato: `npx tsc --noEmit` pulito, `npx next build` completo (route
`/api/autobus/[stopCode]` assente dal manifest come atteso, nessun altro
errore), `git status --short` pulito a parte le due modifiche volute
dopo il ripristino dei font stub/`.env.local` di verifica.


## Tennis — dentro `/tennis` (25/08/2026)

Idea iniziale dell'utente: prendere i dati dal ranking FITP
(fitp.it/Campionati-tornei-e-classifiche/Classifiche/Ricerca-Giocatore).
La pagina ufficiale è una SPA Angular — l'HTML statico mostra solo
placeholder di template (`{{ giocatore.c }}`) non renderizzati, stesso
ostacolo incontrato con il tentativo di Nuoto (vedi "Idee future" sotto).
A differenza del Nuoto, qui l'utente ha trovato e condiviso (via DevTools
→ Network → Fetch/XHR → "Copia come cURL") la vera richiesta API dietro
la pagina, sbloccando l'integrazione.

**Endpoint**: `POST https://dp-myfit-test-function-v2.azurewebsites.net/api/v1/tesserati/list`
(Azure Function), `Content-Type: application/json`. Corpo:
`{ id_disciplina, id_provincia, id_regione, id_gruppo_rank,
id_categoria_rank, id_categoria_eta, sesso, freetext, rowstoskip,
fetchrows, sortcolumn, sortorder }`. `id_regione: 6` = Friuli-Venezia
Giulia, `id_disciplina: 4332` = Tennis (entrambi confermati
sperimentalmente confrontando i conteggi restituiti). Risposta:
`{ giocatori: [...], record: <totale> }`.

Gli header `Origin`/`Referer` presenti nella richiesta del browser
dell'utente sono enforcement lato browser (CORS) — dato che l'ingestione
gira lato server (Node `fetch()` in GitHub Actions, non un browser),
non serve replicarli e non sono infatti stati inclusi.

**Verifiche fatte prima di implementare** (script di test con richieste
reali, non assunzioni):

- `sesso` (`"M"`/`"F"`) è un filtro server-side affidabile: M=2691 +
  F=757 = 3448, combacia esattamente col totale non filtrato.
- `sortcolumn` **non è affidabile** per ordinare per classifica. Testati
  `"gr"`, `"grado"`, `"classifica_ranking"`: nessuno produce un ordine
  corretto — con `"grado"`/`"classifica_ranking"` il primo risultato
  aveva `gr: "4.NC"` (una delle classifiche peggiori possibili), e i due
  nomi colonna davano risultati identici tra loro, segno che vengono
  ignorati lato server con fallback a un ordine arbitrario.
- Il parametro `id_categoria_eta` (presumibile filtro server-side per
  "categoria età": Assoluti/Over 40/Under 16/ecc.) non è stato scoperto
  — nessun valore noto per "Assoluti". Aggirato filtrando lato client sul
  campo restituito `ce`: si ipotizza (in base a tutti gli esempi
  osservati, mai smentita, ma **non confermata da un'etichetta esplicita
  dell'API**) che `ce === "NOR"` = Assoluti maschile e `ce === "NOF"` =
  Assoluti femminile.

**Soluzione adottata** (`ingestTennis()` in `scripts/ingest-light.mjs`):
niente ordinamento server-side. Si pagina l'intero elenco per genere
(`fetchrows: 500`), si filtra lato client per `ce === "NOR"` / `"NOF"`,
poi si ordina con un semplice confronto **alfabetico ascendente** sulla
stringa `gr` (formato sempre `<cifra>.<cifra o NC>`, es. `"2.4"`,
`"4.NC"` — 1 è la categoria migliore, "NC" = non classificato, peggio
di qualsiasi cifra). Un confronto stringa produce da solo l'ordine
corretto perché il carattere `N` ha valore ASCII maggiore di qualsiasi
cifra — non serve interpretare la gerarchia delle classifiche italiane.
Verificato su tutti i valori `gr` osservati nei campioni reali (tutti
nel formato atteso).

**Se in futuro l'ipotesi NOR/NOF risultasse sbagliata** (es. classifiche
vuote o palesemente incoerenti), va rivista in `ingestGenereTennis()` —
non c'è modo di confermarla dall'API senza un'etichetta esplicita che
al momento non è stata trovata.

**Bug — giocatori duplicati (25/08/2026, corretto)**: la prima versione
consegnata mostrava lo stesso giocatore ripetuto più volte (stessi
nome/cognome/comune/grado/V-P), segnalato dall'utente con uno screenshot
di produzione. Non è stato possibile riprodurre/diagnosticare la causa
esatta da questa sessione: l'host dell'API (`dp-myfit-test-function-v2.
azurewebsites.net`) non è nella allowlist di rete di questo sandbox —
anche un fetch Node diretto (non tramite WebFetch) fallisce con
`403 Host not in allowlist`, un blocco della rete di questo ambiente,
non dell'API stessa. Cause plausibili non escluse a vicenda: (a) l'API
non rispetta `rowstoskip` in modo affidabile e restituisce pagine
sovrapposte; (b) con `id_gruppo_rank`/`id_categoria_rank` a `null`
l'API restituisce più righe per la stessa persona (es. una per gruppo
di ranking). **Fix robusto indipendentemente dalla causa esatta**:
deduplicazione per `nome+cognome+comune` (`dedupeGiocatoriTennis`) dopo
il filtro `ce`, prima di ordinare; rimossa anche la condizione di stop
`giocatori.length < fetchrows` nella paginazione (poteva fermarsi troppo
presto se l'API limita silenziosamente la dimensione di pagina), sostituita
da un contatore di sicurezza anti-loop-infinito (`TENNIS_MAX_PAGINE`).
**Non ancora riconfermato dall'utente in produzione dopo il fix.**

**Richiesta aggiuntiva dell'utente**: dividere le classifiche per
categoria di grado (2ª/3ª/4ª), non solo per genere, invece di un'unica
lista "assoluta" dominata dai pochi giocatori di 1ª/2ª categoria.
Implementato derivando la categoria dalla cifra prima del punto in `gr`
(`categoriaDiGrado()`) — sempre presente nel formato osservato, nessun
bisogno di un parametro API dedicato. Risultato: 6 classifiche
(Maschile/Femminile × 2ª/3ª/4ª categoria), 10 giocatori ciascuna.

Pagina `/tennis` (`TennisPage.tsx`) mostra un tab per ciascuna delle 6
classifiche e un'unica tabella (posizione, giocatore, comune, grado,
V-P), sullo stesso modello visivo di Calcio/Basket/Baseball ma con un
solo pannello invece di calendario+classifica (il tennis non ha un
"calendario partite" nello stesso senso). Card aggiunta all'hub
`/sport`.

## Sci — dentro `/sci` (25/08/2026)

Richiesta dell'utente: aggiungere lo sci alla sezione Sport, fonte
`https://comitati.fisi.org/friuli-venezia-giulia/calendario/?d=`
(calendario gare del Comitato FVG della FISI — Federazione Italiana
Sport Invernali). Come per Nuoto e Tennis, la pagina è JS/AJAX-dipendente
(WebFetch vede solo il template vuoto, "Nessuna gara trovata" + bottone
"Carica di più"); niente endpoint REST dedicato trovato su `/wp-json/`
(solo le route standard di WordPress). Sbloccato di nuovo con l'aiuto
dell'utente via DevTools → Network → "Copia come cURL".

**Endpoint**: `GET https://comitati.fisi.org/wp-admin/admin-ajax.php
?action=competizioni_get_all&offset=&limit=&url=&idStagione=&dataInizio=
&dataFine=` — un'azione AJAX custom di WordPress, non una vera REST
API. Risposta: array di gare `{ disciplina, dataInizio, comune,
provincia, nazione, nome, formato, livello, status, idCompetizione,
logo_url }`. **A differenza di Calcio/Basket/Baseball/Tennis, questo è
un calendario di gare singole, non una classifica di campionato** —
stesso tipo di modello dati mai implementato per il Nuoto (nessun
"campionato" nello sci più di quanto ce ne sia nel nuoto), ma qui la
fonte è stata effettivamente sbloccata e non c'è motivo di ripensare il
modello: mostriamo il calendario così com'è.

**Particolarità/limiti scoperti da UNA sola risposta reale** (non da
uno script di test sistematico come per calcio/tennis — l'host
`comitati.fisi.org` risulta anch'esso bloccato dalla allowlist di rete
di questo sandbox, stesso limite già incontrato con l'host Tennis, non
verificabile da qui con un fetch diretto):

1. Il filtro regionale (FVG) passa per il parametro `url` (deve
   corrispondere alla pagina calendario del comitato), non per un id
   numerico come nel Tennis — comodo, un solo valore fisso da usare.
2. `idStagione`/`dataInizio`/`dataFine`: la richiesta reale catturata
   aveva `idStagione=2026` con `dataInizio=01/06/2026` e
   `dataFine=30/05/2027` — dedotto che la "stagione sciistica" va da
   giugno a maggio dell'anno successivo, etichettata con l'anno di
   inizio (convenzione tipica sport invernali, non documentata da
   FISI). **Calcolata dinamicamente** ad ogni esecuzione
   (`stagioneScisticaCorrente()` in `ingest-light.mjs`) invece di
   scritta a mano come `COMPETIZIONI_CALCIO` — qui non serve nessun
   promemoria annuale da aggiornare manualmente.
3. Il campione catturato (fine agosto) aveva solo 4 gare, tutte estive
   (skiroll, allenamenti estivi) — la stagione invernale vera
   (dicembre-marzo) non è ancora popolata nel calendario a questa data.
   Non un bug: il calendario si riempie progressivamente durante la
   stagione. Atteso che la lista cresca molto da qui a dicembre.
4. Solo lo status `"In Calendario"` osservato nella risposta API — e
   (confermato dall'utente in produzione, 25/08/2026) **resta
   `"In Calendario"` anche per gare con data già passata**: il campo
   non è affidabile per sapere se una gara si è svolta. Non più usato
   per questo — vedi "Risultati gare passate" più sotto.
5. Paginazione non testata con più di una pagina reale (il campione
   aveva 4 risultati, meno del `limit=10` richiesto). Per la stessa
   ragione del bug duplicati sul Tennis (vedi sopra), applicata da
   subito la stessa cautela: la paginazione si ferma solo su pagina
   vuota (mai per `lunghezza pagina < limit`), con deduplica per
   `idCompetizione` applicata preventivamente.
6. Questa azione AJAX restituisce solo il calendario (data, luogo,
   nome, livello) — non le classifiche di gara. I risultati passano
   da pagine HTML statiche separate, vedi sotto.

Pagina `/sci` (`SciPage.tsx`): un tab "Tutte" più un tab per ciascuna
disciplina effettivamente presente nei dati (scoperte dinamicamente,
non una lista fissa — il comitato FVG copre più discipline invernali,
non solo lo sci alpino), un solo pannello con elenco cronologico delle
gare (data, comune/provincia, nome, disciplina, livello, stato) — niente
tabella classifica, coerente col fatto che non esiste un campionato.
Card aggiunta all'hub `/sport`.

`npx tsc --noEmit` e `node --check` puliti. Modulo calendario
**confermato funzionante in produzione dall'utente** (screenshot,
25/08/2026) — il campo `stato` è stato corretto subito dopo (vedi
punto 4 sopra e sezione seguente).

### Risultati gare passate (25/08/2026)

Richiesta successiva dell'utente, dopo aver verificato il calendario in
produzione: mostrare anche i risultati completi delle gare già svolte,
non solo la loro presenza a calendario. Contestualmente segnalato che
il campo `status` dell'API non si aggiorna mai (vedi punto 4 sopra) —
quindi in `mappaGaraSci()` lo stato mostrato (`stato: "Svolta" /
"In programma"`, campo `svolta: boolean`) è ora **sempre calcolato
confrontando la data della gara con oggi**, mai letto da `g.status`
(tenuto comunque come `statoApi`, solo per riferimento/debug).

**Struttura a due livelli scoperta cliccando sul sito**: ogni riga del
calendario è in realtà una "competizione" (evento, es. "Coppa Italia
Skiroll..."), che raggruppa più "gare" singole (una per
disciplina/specialità/categoria/genere — 23 osservate nell'evento
campione). I risultati (posizione, atleta, società, tempo, punti) sono
per singola gara, su una pagina a parte:

- `https://comitati.fisi.org/friuli-venezia-giulia/competizione/?idComp={id}`
  — elenco delle gare di una competizione.
- `https://comitati.fisi.org/friuli-venezia-giulia/gara/?idGara={id}&idComp={idComp}&d=`
  — tabella risultati di una singola gara.

A differenza del calendario (JSON via AJAX), queste due pagine sono
HTML statico — scaricate e analizzate con `cheerio`, struttura
verificata su due pagine reali (outerHTML incollato dall'utente via
DevTools, lo stesso host risulta bloccato dalla allowlist di rete di
questo sandbox). **Trappola scoperta**: entrambe le pagine riusano le
STESSE classi CSS (`.disciplina`, `.luogo`, `.nome`, `.specialità`,
`.status`) con significati completamente diversi da una pagina
all'altra (e diversi anche dal loro significato sul calendario), e il
nome `specialità` contiene un accento — rischioso da usare come
selettore letterale. Per questo l'estrazione in
`fetchGareCompetizioneSci()`/`fetchRisultatiGaraSci()` è **sempre
posizionale** (`.x-col` per indice fisso dentro `.x-row-inner`), mai
per nome di classe — verificato con uno script cheerio contro l'HTML
reale prima di scrivere il codice definitivo, risultati confermati
identici (23 gare, 36 risultati nell'esempio). Altre osservazioni utili
dalla pagina risultati reale: nomi atleta arrivano sia TUTTO MAIUSCOLO
che Title Case (normalizzati in `SciPage.tsx` come per il Tennis);
alcune righe hanno cod.FISI/atleta/anno/società vuoti ma tempo/punti
valorizzati (normale, gestito); "Punti gara" è quasi sempre il
segnaposto letterale `"-"`, trattato come nessun dato (`null`), non
come stringa.

**Volume di richieste**: nessun endpoint bulk noto — una competizione
con 20+ gare richiede 1 richiesta per l'elenco gare + 1 per gara. In
piena stagione (dicembre-marzo) possono esserci decine di competizioni
passate insieme. Per non generare centinaia di richieste ad ogni
esecuzione (ogni 15 minuti): i risultati sono messi in cache in un
secondo snapshot, `sci:risultati` (competizioni già scaricate per
intero non vengono mai ripetute — i risultati di una gara passata non
cambiano più una volta pubblicati, per quanto osservato finora), e al
massimo `FISI_MAX_COMPETIZIONI_NUOVE_PER_ESECUZIONE` (5) competizioni
NUOVE vengono scaricate per esecuzione — le altre restano in coda e
vengono recuperate nelle esecuzioni successive. Lo snapshot non viene
riscritto (niente riga `history` aggiuntiva) se non ci sono novità in
quella esecuzione.

Pagina `/sci`: le gare "Svolta" nel calendario sono cliccabili — si
aprono mostrando l'elenco delle gare della competizione, ciascuna a sua
volta espandibile per vedere la tabella risultati completa. Se i
risultati non sono ancora stati scaricati (in coda, vedi sopra), viene
mostrato un messaggio esplicito invece di una lista vuota.

`npx tsc --noEmit` e `node --check` puliti; logica di estrazione
verificata con uno script cheerio a parte contro l'HTML reale fornito
dall'utente (non solo per ispezione visiva). **Confermato dall'utente in
produzione** (screenshot, 25/08/2026): risultati mostrati correttamente
per una gara di combinata nordica passata.

## Registro modifiche — dentro `/changelog` (25/08/2026)

Richiesta dell'utente: un link in fondo a ogni pagina che porti a un log
con data di tutte le modifiche fatte al sito dall'inizio, aggiornato ad
ogni nuova implementazione/correzione.

**Dati statici**, non un modulo ingerito: `lib/changelog.ts` esporta un
array `CHANGELOG` (`{ data, titolo, dettagli[] }`, più recente in cima)
letto direttamente da `components/ChangelogPage.tsx` (`/changelog`) —
nessuna tabella Supabase, non è un dato che cambia da solo, cambia solo
quando consegniamo qualcosa. Popolato ricostruendo la cronologia da
questo stesso README/dal doc di progetto: le voci dal 22/08/2026 in poi
hanno una data precisa (sessioni datate esplicitamente), quelle
precedenti no (nessun repository Git, nessuno storico consultabile) —
raggruppate sotto l'etichetta "Fase iniziale" invece di inventare una
data, con una nota esplicita in pagina su questo limite.

**Nuovo `Footer.tsx`**, condiviso da tutte le pagine (stesso pattern di
`TopHeader`: importato e reso da ogni pagina, non da `app/layout.tsx`),
con il link "Registro modifiche →" e uno slot opzionale `extra` per
contenuto specifico di pagina (usato solo in homepage, per la riga
"Fonti: ..." che c'era già). Prima di questa modifica solo la homepage
aveva un footer — ora tutte le pagine ne hanno uno, coerente col resto
del sito.

**⚠️ Promemoria per ogni sessione futura, non solo per questa**: da qui
in avanti, ad ogni modifica consegnata (nuovo modulo, correzione,
qualunque cambiamento visibile) va aggiunta una voce in cima a
`CHANGELOG` in `lib/changelog.ts`, oltre ai soliti aggiornamenti di
README.md e `claude/fvgmonitor-stato.md`. Poche righe pensate per chi
usa il sito (cosa è cambiato), non il dettaglio tecnico — quello resta
nei due documenti già esistenti.

`npx tsc --noEmit` pulito. Non ancora confermato dall'utente in
produzione.

## Aviazione — dentro `/aviazione` (25/08/2026)

Richiesta dell'utente: una nuova sezione Aviazione con il database delle
aviostrutture (aeroporti, aviosuperfici, campi volo) del FVG, fonte
`https://webaai.it/it/aviostrutture/friuli_venezia_giulia` (WebAAI —
World Airfields Directory), integrando tutti i dati disponibili.

**Dati statici, non un modulo ingerito**: a differenza di Calcio/Basket/
Baseball/Tennis/Sci questo non è un dato che cambia di frequente (sono
strutture fisiche, non classifiche/calendari sportivi) — nessuna
`ingestXxx()` in `ingest-light.mjs`, nessuna tabella Supabase. Popolato
una tantum in `lib/aviostrutture.ts` (27 strutture, tipo `Aviostruttura`)
leggendo ogni pagina via **WebFetch** — l'host `webaai.it`, come già
successo con `comitati.fisi.org` e l'host Tennis, risulta bloccato dalla
allowlist di rete di questo sandbox per un fetch/curl diretto, ma qui
**WebFetch stesso ha funzionato**, restituendo i dati reali invece del
solito "nessun markup"/template vuoto che si ha con pagine JS/AJAX-
dipendenti (Nuoto, calendario Sci, ranking Tennis): la pagina è HTML
statico lato server, quindi WebFetch (che converte HTML in markdown) ha
potuto leggerla per intero senza bisogno che l'utente incollasse
l'outerHTML a mano. 27 chiamate WebFetch (una per pagina di dettaglio,
più l'elenco) invece di scrivere selettori cheerio alla cieca su una
struttura HTML mai vista.

**Solo dati pubblici**: gran parte delle informazioni sulla fonte
(contatti, orari, frequenze radio, lunghezza/orientamento/superficie
pista, foto, carte di avvicinamento) è dietro un abbonamento "Premium" a
pagamento — non incluse. Campi pubblici raccolti per struttura: nome,
tipo, categoria (normalizzata per i filtri), codice avioportolano ENAC,
ICAO, comune/località/provincia, indirizzo/CAP (quando presente),
coordinate GPS, quota, numero piste, categorie/abilitazioni di volo
(General Aviation, Advanced UL, Basic UL, Gliders, Helicopters), ENAC
Direzione Territoriale e numero fascicolo (quando presenti), data di
ultimo aggiornamento dichiarata dalla fonte per quella specifica
struttura (varia molto, dal 2019 al 2026 — non è la data della nostra
raccolta).

**Particolarità/limiti scoperti**:

1. La pagina elenco dichiara un totale di "33 strutture", ma l'elenco
   effettivo mostrato ne contiene 27 (verificato con due letture
   indipendenti) — possibile che alcune strutture censite ENAC non siano
   ancora schedate pubblicamente da WebAAI. Usati i 27 confermati, senza
   inventare le altre 6.
2. Una voce ("Aviosuperficie Enemonzo", da non confondere con "Enemonzo"
   campo volo — due strutture distinte nello stesso comune) compare solo
   nell'elenco, senza una pagina di dettaglio propria: nessuna
   coordinata/quota disponibile per questa, mostrata comunque in elenco
   con i soli campi noti.
3. **Diffidare del prefisso del codice avioportolano come indicatore di
   provincia** (stessa lezione già annotata per altri parametri non
   documentati — vedi nota generale in `claude/fvgmonitor-stato.md`):
   "Casarsa della Delizia" ha codice `UD19` (prefisso Udine) ma il comune
   è amministrativamente in provincia di **Pordenone** — corretto nel
   dataset (`provincia: "PN"`), ignorando il prefisso.
4. Le coordinate sulla fonte usano due notazioni diverse a seconda della
   pagina (gradi+minuti decimali in formato aeronautico, es.
   "4549.650N", oppure gradi/minuti/secondi, es. "45°49'39\"N") —
   convertite una volta per tutte in gradi decimali, verificate contro le
   coordinate reali note di Trieste Airport (LIPQ) e Rivolto come
   controllo di sanità prima di fidarsi della conversione per le altre 25.

Pagina `/aviazione` (`AviazionePage.tsx`): filtri per categoria (Tutte,
Aeroporti civili, Aeroporti militari, Aviosuperfici, Campi volo, Piste
dismesse, ciascuno con conteggio), mappa Leaflet (`AviazioneMap.tsx`,
stesso pattern di `TerremotiMap.tsx` — colori per categoria riusati dalla
palette esistente, nessun nuovo colore da verificare per il contrasto) +
elenco testuale equivalente affiancato, link alla scheda completa su
webaai.it quando disponibile. Voce "Aviazione" aggiunta al menu ad
amburger (`MenuHamburger.tsx`).

`npx tsc --noEmit` pulito. **Confermato dall'utente in produzione**
(25/08/2026, dopo il redeploy che include anche l'arricchimento dati
pista/elisuperfici sotto).

## Aviazione — dati pista ed elisuperfici (25/08/2026)

Richiesta di follow-up dell'utente: usare il portale ufficiale ENAC
(`avio-superfici.enac.gov.it`) come fonte, e recuperare orientamento
pista (QFU), lunghezza pista e coordinate per ogni struttura (esempio
dato dall'utente: Casarsa della Delizia, "06/24", "350 metri").

**Il portale ENAC è stato scartato come fonte**: è un'applicazione
JS-dipendente (nessun modo di esprimere il filtro per regione via
parametri URL — tentati senza successo `?regione_id=`, `?province=`,
`/api/public/surfaces?...`), bloccata dalla allowlist di rete di questo
sandbox come gli altri host già noti (`comitati.fisi.org`, host Tennis,
`webaai.it`, `qnhfly.com` — tutti restituiscono `403` a un `curl`
diretto, aggirabile solo con WebFetch). Più importante: le pagine di
dettaglio raggiungibili via WebFetch (`/it/public/surface/show/{id}`)
dichiarano esplicitamente che i dati tecnici (coordinate, comune,
provincia, orientamento/lunghezza pista) "sono pubblicati e
consultabili, previa registrazione, al seguente link www.webaai.it" —
cioè ENAC stesso rimanda al portale già usato (webaai.it) con la stessa
barriera di registrazione per questi campi. Non una fonte alternativa
gratuita.

**Trovata una fonte alternativa gratuita per i dati di pista**:
`qnhfly.com`, un sito italiano di campi volo/aviosuperfici, pubblica
senza registrazione orientamento (QFU), lunghezza e pavimentazione della
pista, oltre a coordinate e quota — dati che su webaai.it sono dietro
paywall "Premium". Verificato leggendo 22 schede di dettaglio via
WebFetch (elenco FVG: `qnhfly.com/en/airfields/06/friuli-venezia giulia`)
e incrociandole per comune/nome con le strutture già presenti nel
dataset. Copre solo le aviosuperfici/campi volo civili minori — non gli
aeroporti militari (Aviano, Rivolto, Casarsa della Delizia) né alcune
strutture minori assenti dal suo elenco (AS77, Piancada, Pravisdomini,
"Aviosuperficie Enemonzo").

**"33 vs 27" — parzialmente risolto**: cercando anche la pagina separata
"elisuperfici" di webaai.it (`webaai.it/it/elistrutture/friuli_venezia_giulia`,
non letta nella raccolta iniziale) e incrociando l'elenco di qnhfly.com,
sono emerse 5 strutture non presenti nell'elenco "aviostrutture"
originale: 2 campi volo civili (Pajaro Loco a Sesto al Reghena,
Aerocampo Prosecco a Sgonico — prima struttura di questo dataset in
provincia di **Trieste**, aggiunta `"TS"` al tipo `provincia`) + 3
elisuperfici (Elifriulia Ronchi, Elifriulia Tolmezzo, Mondschein a
Sappada). Nuovo totale: **32 strutture** (da 27) — 1 in meno del "33"
dichiarato dalla fonte, non risolto del tutto: nessuna fonte pubblica
elenca con certezza una 33ª struttura.

**Casarsa della Delizia — dato dell'utente non riprodotto**:
l'orientamento "06/24" e la lunghezza "350 metri" indicati come esempio
dall'utente non sono stati trovati in nessuna fonte pubblica verificata
per questa specifica struttura (webaai.it: paywall; ENAC: rimanda a
webaai.it; qnhfly.com: non copre installazioni militari; OurAirports:
"No runway information available" per LIDK; airportguide.com e
SkyVector: nessun dato di pista pubblicato). Le coordinate fornite
dall'utente sono state verificate e confermano quelle già presenti nel
dataset (differenza sotto i 30 metri tra le fonti incrociate). Il campo
`pisteDettaglio` per questa struttura resta `null` finché l'utente non
indica la fonte specifica del dato.

**Modifiche al tipo `Aviostruttura`** (`lib/aviostrutture.ts`): nuovo
tipo `PistaDettaglio` (`orientamento`, `lunghezzaM`, `pavimentazione`) e
campo `pisteDettaglio: PistaDettaglio[] | null` (una voce per pista, per
gestire i casi con più di una pista come Gorizia o AVRO Rivoli di
Osoppo), più `fonteDatiPista: string | null` (URL della scheda
qnhfly.com usata, per attribuzione). Categoria `elisuperficie` aggiunta
a `CategoriaAviostruttura`. `AviazionePage.tsx` mostra i dati di pista
per struttura e un filtro "Elisuperfici"; `AviazioneMap.tsx` ha un
nuovo colore per la categoria (`warm`, già verificato per contrasto) e
mostra i dati di pista nel popup.

`npx tsc --noEmit` pulito. **Confermato dall'utente in produzione**
(25/08/2026, dopo redeploy): orientamento/lunghezza/pavimentazione
pista visibili correttamente (verificato dall'utente sull'esempio
Gorizia, 04/22 e 09/27).

## Farmacie — hub `/farmacie` (26/08/2026, esteso lo stesso giorno)

Richiesta dell'utente: una sezione "farmacie" per trovare le farmacie di
turno in FVG, cioè quelle aperte in giornata odierna oltre all'orario
ordinario.

**Fonte**: dataset Socrata ufficiale della Regione FVG "Farmacie di
turno" (`jbxd-m6xe` su `dati.friuliveneziagiulia.it`), lo stesso portale
open-data già usato per Balneazione/Pollini/Ozono/NO2/PM2.5. 417 farmacie
totali, aggiornato dalla Regione ogni giorno alle 01:00. Verificato via
WebFetch (l'host è bloccato per `curl`/fetch diretto dalla allowlist di
rete di questo sandbox, stessa situazione già nota per gli altri host
`dati.friuliveneziagiulia.it` — WebFetch funziona regolarmente anche per
endpoint JSON grezzi, non solo per pagine HTML).

**Struttura del dato**: ogni farmacia ha fino a 17 fasce orarie
(`orari_0_da`/`orari_0_a`/`orari_0_tipo` … `orari_16_*`), di tipo
`"normale"` (orario ordinario) o `"turno"` (apertura straordinaria:
sabato pomeriggio, festivo, notturno...). Una farmacia è "di turno oggi"
se ha almeno una fascia `tipo === "turno"` la cui data di inizio
(`orari_N_da`) è oggi — la finestra dati è autosufficiente per ciascun
giorno: un turno notturno che finisce la mattina dopo compare comunque
nel record di "oggi" con `orari_N_da` che parte esattamente da oggi
00:00 (verificato: interrogando il dataset lo stesso giorno, il minimo
di `orari_0_da` risultava oggi 00:00 e il massimo domani ~09:00 — non
serve incrociare col giorno prima per catturare un turno notturno in
corso).

**Fuso orario**: "oggi" viene calcolato con `Intl.DateTimeFormat` e
`timeZone: "Europe/Rome"` (lo script di ingestione gira su GitHub
Actions in UTC) — stessa cautela già documentata per
`formattaOrarioRichiesta()` in `app/api/treni/[tipo]/[stazione]/route.ts`.
Gli orari nei campi `orari_N_da/a` sono invece trattati come stringa
pura (confronto sui primi 10/16 caratteri), senza passare da `new
Date()`: non è documentato se il dataset esprima l'ora in UTC o già in
locale italiano, e gli orari osservati (es. turno notturno 20:00–08:30)
sono coerenti solo con "ora locale già inclusa nella stringa" — usare
`Date` rischierebbe di applicare un fuso sbagliato una seconda volta.

**Provincia**: ricavata dal campo `idcomune` (codice ISTAT del comune,
senza zero iniziale, es. `"30049"` Lignano → Udine, `"31009"` Grado →
Gorizia) tramite il prefisso a 2 cifre della provincia ISTAT (30 Udine,
31 Gorizia, 32 Trieste, 93 Pordenone) — stesso principio di
`provinciaDaIdBalneazione`, ma formato del codice diverso (qui senza il
prefisso `"IT006"`), quindi una funzione nuova (`provinciaDaIdComuneFarmacia`)
invece di riusare quella esistente.

**UI** (`FarmaciePage.tsx`, `FarmacieMap.tsx`): stesso impianto a due
pannelli (Mappa + Elenco) già usato in Aviazione, con tab per provincia
sopra (stile `BalneazionePanel.tsx`) invece del filtro per categoria.
Ogni farmacia in elenco mostra nome, comune, indirizzo, telefono e
l'orario del turno di oggi (con indicazione "giorno succ." se il turno
finisce dopo mezzanotte). Snapshot Supabase `farmacie`
(`{ data: "YYYY-MM-DD", per_provincia: { ... } }`), stesso pattern di
polling ogni 15 minuti delle altre pagine con dato quasi statico.
Aggiunta voce "Farmacie di turno" al menù ad amburger
(`MenuHamburger.tsx`).

`npx tsc --noEmit` pulito. **Non ancora testato/confermato in
produzione.**

### Divisa in hub + 2 pagine — "Tutte le farmacie" (26/08/2026, stessa giornata)

L'utente ha chiesto di dividere la sezione in due macro-aree, come già
fatto per Sport e Strutture ricettive: una con **tutte** le farmacie
(orari di apertura + contatti) e una solo con le farmacie **di turno**
(comportamento già esistente, invariato).

**Scoperta chiave prima di scrivere codice** (verificato via WebFetch su
righe reali del dataset, non presunto): il dataset `jbxd-m6xe` **non è
una tabella oraria settimanale permanente** — ogni farmacia ha fasce
orarie (`orari_N_da`/`orari_N_a`/`orari_N_tipo`) datate, e la finestra
osservata copre solo **oggi + domani mattina** (stesso limite già
documentato sopra per il calcolo del turno). Una farmacia con orario
"normale" tutti i giorni feriali ha comunque, in un dato momento, solo 2
giorni di fasce nel dataset (oggi e domani) — non un calendario
settimanale completo. Conseguenza diretta: **"tutte le farmacie" mostra
l'orario di OGGI per ciascuna**, non un orario "Lun–Sab" fisso — scelta
esplicita per non inventare un dato che la fonte non fornisce, con
avviso in pagina ("gli orari mostrati sono quelli di oggi ... la fonte
non pubblica un orario settimanale fisso"). Osservato anche che non
tutte le farmacie hanno fasce nella finestra corrente (es. una
succursale con solo nome/indirizzo/telefono e zero `orari_N_*`) — gestito
mostrando "Orario non disponibile" invece di nasconderla dall'elenco.

**Ingestione**: `ingestFarmacie()` (`scripts/ingest-light.mjs`) ora
raccoglie **tutte** le farmacie della snapshot (prima scartava quelle
senza un turno oggi) e per ciascuna tutte le fasce di oggi, **normali E
turno** insieme (`orariOggi`, prima solo `turni` di tipo turno) — un
solo fetch, una sola snapshot Supabase `farmacie`, letta da entrambe le
pagine. Nessuna seconda ingestione necessaria: `/farmacie-di-turno`
filtra client-side le sole farmacie con almeno una fascia
`tipo === "turno"` oggi (`diTurnoOggi()` in `lib/farmacie.ts`, nuovo
file con i tipi condivisi `VoceFarmacia`/`FasciaOraria`/
`SnapshotFarmacie` e l'helper di formattazione `formattaFascia()`).

**UI**: nuovo hub `app/farmacie/page.tsx` (stesso pattern esatto di
`/sport`/`/strutture-ricettive`, 2 card) con voce "Farmacie" nel menù ad
amburger (prima "Farmacie di turno", ora il nome dell'hub). Due nuove
route, `app/farmacie-tutte/page.tsx` e `app/farmacie-di-turno/page.tsx`,
entrambe renderizzano lo stesso `FarmaciePage.tsx` con un prop
`soloTurno: boolean` diverso — un solo componente invece di due quasi
identici (stesso principio già seguito per `StrutturaTipoPage.tsx`).
Aggiunto un campo di ricerca per nome/comune su entrambe le pagine
(prima assente — utile ora che "Tutte le farmacie" mostra ~400 voci per
provincia in alcuni casi, stesso motivo già documentato per
Affittacamere/Bed & Breakfast in Strutture ricettive). Ogni farmacia in
elenco/mappa mostra ora TUTTE le proprie fasce di oggi etichettate
("Orario" per normale, "Turno" per straordinaria) su entrambe le
pagine — la pagina Turno quindi ora mostra anche l'orario ordinario di
oggi accanto al turno, non solo il turno come nella versione precedente
(più informativo, nessuna perdita rispetto a prima).

`npx tsc --noEmit` e `node --check` puliti. **Non ancora
testato/confermato in produzione** — cambia la forma della snapshot
`farmacie` (`turni` → `orariOggi`, ora tutte le farmacie non solo quelle
di turno), servirà un nuovo run dell'ingestione e una verifica visiva su
entrambe le nuove pagine.

### Bug — nessuna farmacia in nessuna pagina (26/08/2026, dopo il primo deploy)

L'utente ha segnalato che entrambe le pagine mostravano zero farmacie in
ogni provincia. **Non era un problema di attesa del refresh giornaliero
della Regione (01:00)**: la causa era un bug in `provinciaDaIdComuneFarmacia()`,
presente fin dall'implementazione originale del modulo (mai stato
notato prima perché la sezione non era mai stata verificata in
produzione). La funzione faceva `String(idcomune).padStart(6, "0")`
prima di leggere i primi 2 caratteri come prefisso provincia — ma
verificato con dati reali (`$select=idcomune&$group=idcomune` sul
dataset) `idcomune` è **sempre lungo esattamente 5 caratteri** (es.
`"32006"` Trieste, `"30129"` Udine, `"31007"` Gorizia, `"93033"`
Pordenone), mai 6: il `padStart` inseriva uno zero spurio in testa
(`"30129"` → `"030129"`), spostando lo slice sui caratteri sbagliati
(`"03"` invece di `"30"`) — nessuna provincia veniva mai riconosciuta,
ogni riga del dataset scartata silenziosamente. **Fix**: rimosso il
`padStart` superfluo, slice diretto sui 5 caratteri originali —
verificato con le 4 città capoluogo che ora restituiscono la provincia
corretta.

`npx tsc --noEmit` e `node --check` puliti.

### Indicatore "Aperta ora" / "Chiusa ora" (26/08/2026, stessa giornata)

L'utente ha chiesto un pallino verde per "Aperta ora" e rosso per
"Chiusa in questo momento", in base all'orario.

**Calcolato lato client**, non nella snapshot Supabase: lo stato
"aperta/chiusa" dipende dall'ora esatta in cui la pagina viene
visitata, non ha senso ricalcolarlo una volta ogni 15 minuti
nell'ingestione (nel peggiore dei casi lo stato sarebbe sbagliato per
quasi 15 minuti dopo l'apertura/chiusura di una fascia). `statoApertura()`
(`lib/farmacie.ts`) confronta l'ora corrente con ciascuna fascia di
`orariOggi` (la farmacia è "aperta" se l'ora corrente cade dentro
almeno una fascia, `da <= adesso < a`) — confronto **per stringa**, non
`Date`, stesso motivo già documentato per gli orari stessi (formato
`"YYYY-MM-DDTHH:MM"`, "ora locale già inclusa" senza fuso esplicito nel
dato sorgente). Un terzo stato, "sconosciuto" (nessuna fascia oggi —
vedi limite della finestra dati sopra), non mostra nessun pallino
invece di azzardare uno stato.

**Fuso orario esplicito anche lato client**: `adessoEuropeRome()`
calcola "adesso" con `Intl.DateTimeFormat`/`timeZone: "Europe/Rome"` nel
browser di chi visita, non l'ora locale del suo dispositivo — un
visitatore da un altro fuso avrebbe altrimenti un confronto sbagliato,
dato che gli orari della fonte sono orario italiano. Aggiornato ogni 30
secondi con un `setInterval`, indipendente dal polling dati esistente
(ogni 15 min).

**UI**: nuovo componente condiviso `StatoApertoBadge.tsx` (pallino +
etichetta testuale, mai il colore da solo — stessa lezione permanente
di Fase 4 Accessibilità, stesso pattern già in uso in
`BalneazionePanel.tsx`/`ViabilitaPanel.tsx`), usato sia nell'elenco
(`FarmaciePage.tsx`, accanto al nome) sia nei popup della mappa
(`FarmacieMap.tsx`, che ora riceve anche `adesso` come prop dal genitore
per restare sincronizzato con l'elenco). Colori riusati dalla palette
esistente (`allerta.verde`/`allerta.rossa`, già verificati per
contrasto in altre sezioni del sito).

`npx tsc --noEmit` pulito.

### Fix — "Chiusa ora" mostrato durante l'orario di apertura (27/08/2026)

L'utente ha segnalato una farmacia con orario 08:30–12:30 mostrata come
"Chiusa ora" alle 10:26, in pieno orario di apertura — screenshot alla
mano, tutte le farmacie in elenco mostravano lo stesso stato "chiuso"
nonostante orari diversi, un pattern più coerente con un problema
sistemico che con quattro farmacie diverse chiuse per coincidenza nello
stesso momento.

**Causa più probabile**: se la snapshot Supabase non è ancora stata
aggiornata per la giornata corrente (es. ingestione in ritardo — proprio
il giorno prima un'esecuzione GitHub Actions era rimasta "queued", vedi
sezione Resilienza di rete sopra), le fasce in `orariOggi` restano datate
ieri mentre `adesso` (calcolato nel browser del visitatore) è già oggi.
Nel confronto per stringa di `statoApertura()`, una data di ieri risulta
**sempre** "prima" di qualunque ora di oggi — quindi il controllo
`adesso < a` risultava sempre falso, e la farmacia veniva marcata
"chiusa" qualunque fosse l'ora reale: un falso negativo silenzioso,
indistinguibile in UI da una farmacia davvero chiusa.

**Fix** (`statoApertura()` in `lib/farmacie.ts`): prima di confrontare
gli orari, la funzione ora tiene solo le fasce datate come "oggi"
secondo lo stesso `adesso` del visitatore (non più fidandosi che
`orariOggi` sia già correttamente filtrato per oggi da parte
dell'ingestione) — se nessuna fascia corrisponde, la snapshot non ha
ancora dati affidabili per la giornata corrente e lo stato torna
"sconosciuto" (nessun pallino) invece di un "chiusa" potenzialmente
falso. Verificato con uno script di test a sé (dati freschi dentro/fuori
finestra, turno notturno a cavallo di mezzanotte, confine esatto di
chiusura, e la riproduzione esatta del bug — snapshot ferma a ieri) prima
di consegnare: tutti i casi si comportano come atteso, incluso quello che
prima falliva.

`npx tsc --noEmit` pulito. Nessun accesso diretto alla snapshot Supabase
in produzione da questa sessione (rete del sandbox non raggiunge
Supabase) — **da confermare con l'utente** che il pallino torni corretto
dopo il prossimo aggiornamento della pagina.

### Fix — etichetta oraria ambigua per i turni che finiscono il giorno dopo (06/09/2026)

L'utente ha segnalato — screenshot alla mano, pagina `/farmacie-tutte`,
provincia di Gorizia — un'apparente incongruenza fra l'orario mostrato e
il badge di stato: due farmacie ("Dr. Di Marino", Fogliano Redipuglia, e
"Comunale 1 - S.Andrea", Gorizia) mostravano `Turno 00:00–08:30 (giorno
succ.)` mentre il badge diceva "Aperta ora" ben oltre le 08:30 — a un
lettore veloce, "00:00–08:30" sembra un turno mattutino già concluso da
ore, e la piccola annotazione finale "(giorno succ.)" è facile da non
notare, creando l'impressione che il sito si stia contraddicendo.

**Verificato sul dato Socrata grezzo prima di ipotizzare un bug** (via
WebFetch, stesso metodo sempre usato in questo progetto): per entrambe le
farmacie segnalate, `orari_0_da` = 6 settembre 2026 00:00:00.000 e
`orari_0_a` = **7 settembre** 2026 08:30:00.000, tipo "turno" — un pattern
confermato reale e ricorrente nel dataset (trovato identico anche su una
terza farmacia non segnalata, "Dott.ssa Mario" a Latisana), non un
artefatto di ingestione: `ingestFarmacie()` legge `orari_N_a` dallo
STESSO indice `N` di `orari_N_da` per costruzione, nessuno scambio
possibile fra fasce diverse. Il 6 settembre 2026 è una domenica: il
pattern è coerente con un turno di reperibilità/notturno esteso che
copre l'intera notte fino al mattino successivo, quando riprendono gli
orari ordinari — **lo stato "Aperta ora" mostrato era quindi corretto**,
non un bug di `statoApertura()`. Il problema era solo di leggibilità del
testo.

**Fix** (`formattaFascia()` in `lib/farmacie.ts`): quando una fascia
comincia oggi e finisce il giorno dopo, l'etichetta ora esplicita
entrambi gli estremi — `Turno da oggi 00:00 a domani 08:30` invece di
`Turno 00:00–08:30 (giorno succ.)` — impossibile da leggere come "finito
stamattina". Le fasce che iniziano e finiscono lo stesso giorno (la
maggioranza) restano invariate nel formato compatto `Turno 08:30–19:00`.
Verificato con uno script a sé (fascia stesso giorno, fascia a cavallo di
mezzanotte con i dati reali di "Dr. Di Marino", fascia senza orario di
fine) e con uno screenshot Chromium headless che riproduce esattamente
lo scenario segnalato dall'utente (le 4 farmacie del suo screenshot, ora
"adesso" fissata alle 11:15 per riprodurre la stessa situazione) — il
badge "Aperta ora" ora si spiega da sé accanto al nuovo testo, senza
ambiguità.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
**Da confermare con l'utente** dopo il redeploy che la nuova etichetta
compaia come previsto sulle stesse due farmacie di Gorizia.

### Fix — la mappa Leaflet copriva il menù ad amburger (27/08/2026, stessa giornata)

Segnalato dall'utente su desktop: aprendo il menù ad amburger sopra la
pagina `/farmacie-tutte`, la mappa lo copriva invece di restarci sotto.

**Causa**: Leaflet imposta `position: relative` su `.leaflet-container`
ma **nessuno z-index esplicito** — senza un valore definito (anche "0"
basta), l'elemento non crea un proprio contesto di stacking CSS, quindi
i suoi pannelli interni (`.leaflet-pane`, e soprattutto i controlli
`.leaflet-top`/`.leaflet-control` come lo zoom, fino a z-index 1000)
"sfuggono" al contenitore e vengono confrontati direttamente con il
resto della pagina — superando lo z-30 del menù.

**Fix** (`app/globals.css`): `.leaflet-container { z-index: 0; }` —
fissare un valore qualsiasi basta a intrappolare i pannelli interni nel
proprio contesto, senza toccare il loro ordine relativo (tile/marker/
popup restano correttamente sovrapposti fra loro). Effetto **globale**:
vale per qualunque mappa Leaflet del sito (Farmacie, Aviazione, e future
sezioni con mappa), non solo la pagina segnalata.

In più, su richiesta esplicita dell'utente: scambiato l'ordine visivo di
Mappa ed Elenco in `FarmaciePage.tsx` (Elenco prima) — su schermi stretti
l'elenco testuale ora compare per primo sotto l'header invece della
mappa.

`npx tsc --noEmit` pulito.

### Filtro per comune (26/08/2026, stessa giornata)

L'utente ha chiesto: dopo aver scelto una provincia in `/farmacie-tutte`,
un secondo livello di tastini con tutti i comuni della provincia, stessa
grafica di quelli provincia — provato prima con Gorizia.

**Implementazione** (`FarmaciePage.tsx`): nuovo stato `comuneSel`
(`string | null`, `null` = "Tutti i comuni"), resettato ad ogni cambio
provincia (`selezionaProvincia()`, sostituisce l'`onClick` diretto sui
tastini provincia) perché l'elenco comuni è specifico della provincia
selezionata. I comuni mostrati (`comuni`, un `useMemo`) sono calcolati
sulla lista già filtrata da `soloTurno` ma PRIMA del filtro
comune/ricerca (`baseProvincia`) — così i tastini e i loro conteggi
restano stabili mentre si digita nella ricerca testuale, stesso
principio già usato per i conteggi dei tastini provincia. Il filtro
finale (`farmacie`) applica in sequenza: provincia (già dato) → comune
selezionato (se presente) → ricerca testuale.

Stessa applicazione automatica a entrambe le pagine (`/farmacie-tutte` e
`/farmacie-di-turno`), essendo lo stesso componente condiviso — non solo
a `/farmacie-tutte` come nella richiesta originale, ma senza costo
aggiuntivo e senza cambiare il comportamento esistente quando non si
seleziona un comune.

`npx tsc --noEmit` pulito.

## Strutture ricettive — 8 registri, hub + 8 pagine (26/08/2026)

Richiesta dell'utente, seguito diretto di una ricognizione dei dataset
disponibili su `dati.friuliveneziagiulia.it`: implementare tutte le
categorie di strutture ricettive trovate, con un hub `/strutture-ricettive`
sul modello di `/sport` (card per tipo) e una pagina dedicata per
ciascun tipo, sullo stesso modello delle pagine sport (`/calcio`,
`/basket`, ecc. sotto l'hub `/sport`).

**8 dataset Socrata**, uno per tipo, tutti con lo **stesso schema
minimale**: `provincia`, `comune`, `denominazione`, `email` (opzionale),
`sito` (opzionale, oggetto `{ url }`). Verificato sulla metadata di 2
degli 8 dataset: **nessun indirizzo, telefono o coordinata** — limite
della fonte stessa, non un'omissione nostra. Conseguenza diretta: **niente
mappa** per questo modulo, a differenza di Aviazione/Farmacie — solo
elenco testuale.

| Tipo | Dataset | Voci | Pagina |
|---|---|---|---|
| Bed & Breakfast | `jzsu-f86x` | 712 | `/bed-and-breakfast` |
| Affittacamere | `6var-2hht` | 822 | `/affittacamere` |
| Campeggi e Villaggi Turistici | `c2n8-qhph` | 37 | `/campeggi` |
| Alloggi Agrituristici | `yg8e-47jy` | 402 | `/agriturismi` |
| Alberghi Diffusi | `69j3-9hcp` | 18 | `/alberghi-diffusi` |
| Strutture Ricettive a carattere Sociale | `csiv-njht` | 113 | `/strutture-sociali` |
| Dry Marina e Marina Resort | `6xk5-2p3e` | 15 | `/marina` |
| Rifugi Alpini Escursionistici | `qnwt-cjvq` | 44 | `/rifugi` |

Conteggi verificati con `$select=count(*)` il 26/08/2026 (2168 voci
totali). Il campo `provincia` è già il nome per esteso in maiuscolo
("UDINE", "GORIZIA", "TRIESTE", "PORDENONE") — a differenza di
Balneazione/Farmacie non serve nessuna decodifica di codice ISTAT, basta
il lowercase.

**Dato di fatto quasi-statico, ma ingerito come un modulo standard**:
la metadata di 2 degli 8 dataset (Bed & Breakfast, Rifugi) riporta
`rowsUpdatedAt` a settembre 2024 — fermi da quasi 2 anni al momento di
questa sessione. Nella sostanza è un registro "quasi statico" come
Aviazione, ma qui **esiste una vera API Socrata** dietro (niente
raccolta manuale via WebFetch pagina per pagina come per webaai.it):
usare il pattern di ingestione standard costa lo stesso zero sforzo in
più e mantiene il modulo aggiornato da solo se la Regione pubblica
nuove voci, invece di restare fermo alla sessione in cui è stato
raccolto — quindi niente file statico `lib/xxx.ts`, ma
`ingestStruttureRicettive()` in `scripts/ingest-light.mjs`.

**Un'unica funzione ingerisce tutti e 8 i tipi in parallelo**
(`Promise.allSettled`, un tipo fallito non blocca gli altri) e scrive
un'**unica snapshot Supabase** `strutture-ricettive`
(`{ aggiornato_al, tipi: { bb: { totale, per_provincia }, ... } }`)
invece di 8 snapshot separate — un solo job in `main()`, una sola riga
di storico per esecuzione.

**UI**: hub `app/strutture-ricettive/page.tsx` con una card per tipo
(icona SVG lineare + nome + descrizione), stesso pattern di
`app/sport/page.tsx`. Ogni tipo ha una pagina dedicata
(`components/StrutturaTipoPage.tsx`, un solo componente riusato dagli 8
file `app/<slug>/page.tsx` con un prop `tipo` diverso — evita 8
componenti quasi identici) con tab per provincia + conteggio (stile
Aviazione/Farmacie) e in più un campo di ricerca testuale per nome/comune
(aggiunto per via del volume — Affittacamere e Bed & Breakfast hanno
centinaia di voci ciascuno, poco navigabili con i soli tab). Ogni voce
mostra nome, comune, e link a sito/email quando disponibili. Voce
"Strutture ricettive" aggiunta al menù ad amburger.

`npx tsc --noEmit` e `node --check` puliti. **Non ancora testato/confermato
in produzione.**

### Arricchimento contatti — OpenStreetMap (26/08/2026, stessa giornata)

L'utente ha chiesto se fosse possibile recuperare indirizzo/telefono/sito
da altre fonti, vincolando esplicitamente la ricerca a **solo dati
aperti**. Fonti valutate e scartate: turismofvg.it (non ha una licenza
open data dichiarata, solo un sito pubblico — ma vedi sotto, l'utente ha
poi chiesto di usarlo comunque), Google Places API (a pagamento),
Camera di Commercio (accesso bulk a pagamento). Resta **OpenStreetMap**
(licenza ODbL).

Overpass API e Nominatim sono entrambi bloccati dalla rete di questo
sandbox (stesso limite di sempre) — l'utente ha eseguito lui stesso una
query Overpass Turbo (nodi/way/relation con `tourism` ∈
{hotel,apartment,guest_house,hostel,camp_site,alpine_hut,wilderness_hut,
chalet,motel} o `leisure=marina` nella regione FVG, ISO3166-2 `IT-36`) e
caricato l'export GeoJSON (1418 elementi). Filtrato ai ~843 con almeno un
campo utile (indirizzo/telefono/sito/email) e salvato **staticamente**
in `scripts/data/osm-strutture-ricettive.json` — non riscaricato ad ogni
esecuzione (nessuna API OSM raggiungibile da qui): se servirà un
aggiornamento, va ripetuta la stessa procedura manuale.

**Abbinamento nome+comune, euristico** (nessun ID condiviso fra i
dataset Regione e OSM): normalizzazione (maiuscolo, accenti rimossi),
rimozione di parole generiche ("DI", "B&B", "HOTEL", "CASA", "VILLA",
"AGRITURISMO"...) e — lezione trovata **con dati reali**, non a tavolino
— anche delle parole del COMUNE stesso. Prima di questa correzione,
quasi ogni B&B di Trieste con "Trieste" nel nome (es. "Trieste Plus",
"Bora di Trieste") veniva abbinato per errore a un unico "B&B Hotel
Trieste" su OSM, il cui unico token dopo la pulizia restava "TRIESTE" —
lungo abbastanza da sembrare distintivo, ma privo di significato perché
è solo il nome della città. Corretto togliendo anche le parole del
comune dai due lati del confronto prima del test. Seconda correzione,
sempre trovata sui dati reali: un solo token in comune non basta se è
corto (es. "MARE", 4 lettere, abbinava "Pino Mare" a un "Hotel Mare" non
correlato) — richiesto un minimo di 6 caratteri per un match a un solo
token.

**Copertura reale misurata** (non stimata) su campioni completi/parziali
via WebFetch, molto diseguale per tipo: Campeggi 15/37 (41%, dataset
piccolo e nomi commerciali distintivi — buona corrispondenza OSM),
Marina 2/15 (13%), Rifugi 2/44 (5% — la maggior parte dei rifugi OSM non
ha proprio un tag comune, isolati in montagna, o usa il nome della
frazione invece del comune amministrativo, es. "Sella Nevea" invece di
"Chiusaforte"), B&B (campione: 128 voci di Trieste) 1/130 (<1% — nomi
Socrata nella forma "NOME di COGNOME proprietario", spesso poco
sovrapponibili a OSM, e molti B&B piccoli non sono mappati affatto).
Attesa bassa anche per Affittacamere/Agriturismi/Sociali, non
campionati nel dettaglio ma con la stessa dinamica di B&B.

**Implementazione**: nuovo campo `contatti: ContattiArricchiti | null`
per voce (`lib/struttureRicettive.ts`), pensato per più di una fonte —
`fonte: "osm" | "turismofvg"` — così l'arricchimento futuro da
turismofvg.it (vedi Idee future, molto più ricco) potrà convivere o
sostituire gradualmente i match OSM senza cambiare lo schema. Mostrato
in `StrutturaTipoPage.tsx` con l'etichetta "(OSM)" per trasparenza — non
è un dato ufficiale della Regione, va segnalato come tale. Ancora
nessuna mappa: le coordinate, quando presenti nell'arricchimento, non
sono usate per una mappa in questa consegna.

`npx tsc --noEmit` e `node --check` puliti. **Non ancora
testato/confermato in produzione** — il file OSM è statico e già
verificato con query di test sui dati reali sopra, ma il merge dentro
`ingestTipoStrutturaRicettiva()` non è mai girato su GitHub Actions.

### Agriturismi — scraping incrementale turismofvg.it (26/08/2026, stessa giornata)

Seguito diretto della nota "Idee future" sopra: turismofvg.it era stato
scartato come fonte open data (nessuna licenza dichiarata) ma l'utente ha
chiesto comunque di usarlo per l'arricchimento contatti — più ricco di
OSM (indirizzo, telefono, email, sito, titolare, CIN quando presente) e
mantenuto dagli operatori stessi, non un estratto di terzi.

**Struttura del sito, verificata su HTML reale fornito dall'utente**
(non solo via WebFetch, che restituisce markdown e non l'HTML grezzo
necessario per scrivere selettori cheerio corretti):

- Correggeva un'ipotesi sbagliata di una fase di ricerca precedente: la
  paginazione dell'elenco (`/{Categoria}/Search?filters.PageIndex=N`)
  **non è AJAX**, è un semplice GET server-rendered.
- Scoperta più importante: la stessa pagina elenco contiene un campo
  nascosto `<input id="mapdata" value="[...]">` con **l'intero indice
  della categoria in JSON** (Id, Name, Url, City, Latitude, Longitude) —
  un solo fetch per l'intero catalogo, niente crawling di pagine.
- La scheda di dettaglio ha i contatti in una sezione
  `<section class="c-poi__auxtexts">` con coppie ripetute
  `<strong>Etichetta</strong><br>Valore<br><br>` (il valore a volte è un
  link, es. la Pec come `mailto:`). Il parser (`estraiCampiAuxTexts` in
  `scripts/ingest-light.mjs`) è generico — legge qualunque etichetta
  trovi invece di presupporne un elenco fisso — verificato con uno
  script cheerio a sé contro l'HTML reale della scheda campione
  ("Famiglia Loner" Di Zucco Marina, Martignacco) prima di scrivere il
  codice di produzione.

**Solo Agriturismi per ora** (`TURISMOFVG_CATEGORIE` in
`scripts/ingest-light.mjs`): è l'unica categoria verificata sulla
struttura HTML reale. Le altre 7 categorie del sito potrebbero avere
URL o etichette diverse — vanno validate con un altro campione reale
prima di aggiungerle, stessa cautela già seguita qui.

**Stesso pattern di cache incrementale già usato per i risultati gara
Sci**: l'indice (mapdata) viene riscaricato ad ogni esecuzione (economico,
1 richiesta), ma le schede di dettaglio vengono scaricate al massimo
`TURISMOFVG_MAX_NUOVE_SCHEDE_PER_ESECUZIONE` (20) per esecuzione e messe
in cache permanente in una nuova snapshot Supabase `turismofvg:agriturismi`
— una scheda già scaricata non viene mai ripetuta. Con ~750 Agriturismi
nell'indice, la copertura completa richiede diverse ore dal primo avvio
(circa 40 esecuzioni da 15 minuti), poi resta aggiornata incrementalmente.
Il match con i dataset Regione resta l'abbinamento euristico nome+comune
già usato per OSM (nessun ID condiviso tra le fonti).

**Precedenza**: quando turismofvg.it ha un match con scheda già scaricata,
i suoi contatti sostituiscono quelli OSM per quella voce (`fonte:
"turismofvg"` invece di `"osm"` in `ContattiArricchiti`, ora esteso con
`titolare`/`cin` — solo da turismofvg.it). Per i restanti 7 tipi di
struttura ricettiva, OSM resta l'unica fonte. UI aggiornata
(`StrutturaTipoPage.tsx`): l'etichetta accanto a indirizzo/telefono ora
mostra "OSM" o "TurismoFVG" a seconda della fonte reale della singola
voce, invece del testo fisso "(OSM)" di prima; titolare e CIN, quando
presenti, mostrati in una riga a parte.

`npx tsc --noEmit` e `node --check` puliti. Parsing HTML verificato con
uno script di test a sé contro l'HTML reale fornito dall'utente (elenco
e scheda di dettaglio) — vedi sopra. **Non ancora testato/confermato in
produzione**: il fetch live da GitHub Actions verso turismofvg.it non è
mai girato (questo sandbox non può verificarlo, la rete di GitHub
Actions è diversa da qui — stesso limite già noto per altre fonti come
FISI/Sci), e la prima esecuzione reale determinerà se la copertura e i
tempi stimati sopra sono corretti.

### Altre 7 categorie — motore booking TFVGB (28/08/2026)

Estende l'arricchimento contatti turismofvg.it (sopra) da "solo
Agriturismi" a tutte le 8 categorie di Strutture Ricettive: B&B,
Affittacamere, Campeggi e Villaggi Turistici, Alberghi Diffusi,
Strutture a carattere Sociale, Dry Marina e Marina Resort, Rifugi.

**Un sottosistema del sito diverso, non lo stesso pattern CMS**:
verificato con HTML reale fornito dall'utente (una pagina elenco filtrata
per categoria e una scheda di dettaglio, "Nadia" — Affittacamere), queste
7 categorie vivono nel motore di prenotazione legacy `turismofvg.it/TFVGB/
...` (piattaforma Ikon/Insiel), non nelle pagine CMS di Agriturismi:
niente campo nascosto `#mapdata` con l'indice intero, niente sezione
`.c-poi__auxtexts`. Due differenze sostanziali:

- **Elenco paginato, non un indice unico**: ~8 strutture a pagina (es.
  Affittacamere = 549 strutture / 69 pagine) tramite
  `/TFVGB/Booking/Paginazione_New?pagina=N&ordine=0&asc=1`.
- **Filtro categoria e paginazione dipendenti da una sessione (cookie)**,
  non dall'URL — verificato empiricamente: una richiesta a
  `Paginazione_New` senza prima aprire una sessione con
  `search_fromurl?deciso=on&Cat=N` (e senza cookie) torna vuota (0
  strutture). Ogni categoria apre quindi una sessione
  (`apriSessioneTfvgb`) e riusa lo stesso cookie per le pagine successive
  — l'unica fonte di questo progetto che deve mantenere uno stato di
  sessione tra richieste, tutte le altre sono stateless.

**Costo per esecuzione tenuto sotto controllo con un cursore per
categoria**: ripaginare TUTTE le pagine di ogni categoria ad ogni
esecuzione (ogni 15 minuti, insieme a tutto il resto che fa lo script
nello stesso timeout di 10 minuti) non è sostenibile. Si avanza quindi di
`TFVGB_MAX_PAGINE_INDICE_PER_ESECUZIONE` (6) pagine nuove a esecuzione per
ciascun Cat=, con il cursore persistito nello snapshot (`paginazione`);
una volta raggiunta l'ultima pagina l'indice è "completo" e le esecuzioni
successive ricontrollano solo la pagina 1 (già gratis con l'apertura
sessione) per accorgersi di nuove strutture o di un numero di pagine
cambiato. Le schede di dettaglio restano capped a
`TFVGB_MAX_NUOVE_SCHEDE_PER_ESECUZIONE` (10) per esecuzione e cachate per
sempre, stesso pattern di Agriturismi/sci/bike. Per Affittacamere (69
pagine), la sola costruzione dell'indice richiede una dozzina di
esecuzioni (~3 ore) prima che tutte le 549 schede risultino note e pronte
per l'arricchimento contatti.

**La pagina elenco serve solo a scoprire id+URL** (link
`/TFVGB/Strutture/{id}/{slug}`) — non è usata per nome/tipologia/
indirizzo: quei selettori non sono riverificati su un campione fresco
della pagina elenco in questa sessione (solo su HTML analizzato in una
sessione precedente). Nome/comune/contatti vengono **sempre dalla scheda
di dettaglio**, la cui struttura è verificata su HTML reale (scheda
"Nadia", Affittacamere, id 218) e testata con uno script cheerio a sé
prima di essere messa in produzione:

- Blocco `<div class="indirizzo">`, righe separate da `<br>`: le righe
  prima del primo campo riconosciuto sono l'indirizzo (via/civico e
  CAP+comune su due righe), poi telefono (prefisso "Tel "), cellulare
  ("Cell. ", usato come ripiego se manca il telefono — stessa convenzione
  di Agriturismi), un link `<a class="link_web">` per il sito, e CIN
  ("CIN ") quando presente.
- Nessun campo "comune" dedicato: ricavato dal CAP+città in fondo
  all'indirizzo, o in mancanza dal parametro `localita` del link
  "Richiesta informazioni" (`/InfoRequest/InfoAlloggi?...&mailTo=...&
  localita=...`), che fornisce anche l'email in modo più affidabile di
  qualunque scraping testuale.
- **Nessuna coordinata**: a differenza di Agriturismi/OSM, le schede
  TFVGB non pubblicano lat/lon nell'HTML base (la tab "Mappa" è caricata
  via script) — le voci arricchite da questa fonte restano senza pin.

**"Campeggi e Villaggi Turistici"** è un solo tipo nel registro Regione
ma due categorie distinte sul motore TFVGB (Cat=6 "Campeggi" e Cat=14
"Villaggi Turistici", confermati dal menu "Dove dormire" incollato
dall'utente) — entrambe interrogate e unite sotto lo stesso tipoSlug
`campeggi`.

**Solo Affittacamere verificato su campione reale** — le altre 6
categorie condividono lo stesso motore booking quindi dovrebbero avere
la stessa struttura di scheda, ma non ancora confermato scheda per
scheda: se una categoria desse sistematicamente 0 contatti nei prossimi
giorni, è il primo posto da controllare.

`npx tsc --noEmit` e `node --check` puliti. Parser (`estraiCampiIndirizzoTfvgb`,
`estraiVociListaTfvgb`, `estraiTotalePagineTfvgb`) verificati con script
di test a sé contro l'HTML reale della scheda Nadia e contro un elenco
rappresentativo. **Non ancora testato in produzione**: il fetch live da
GitHub Actions (sessione/cookie inclusi) non è mai girato — stesso limite
di rete di questo sandbox già noto per turismofvg.it/FISI.

### Fix — "Sito" mostrava un'email (categoria Marina, 28/08/2026)

L'utente ha segnalato (con screenshot di produzione, prima verifica reale
di questa sezione) più voci della categoria Marina che mostravano "Sito →"
seguito da un indirizzo email invece di un URL (es. "Sito →
marina@ppst.it").

**Causa**: la classe `a.link_web` dentro il blocco `<div class="indirizzo">`
(usata per il sito nella scheda Nadia, unico campione verificato finora)
viene riusata dal sito anche per un link "contattaci via email" quando la
struttura non ha un sito vero — l'href in quel caso è un `mailto:`, non un
URL. `estraiCampiIndirizzoTfvgb` salvava l'href così com'era, qualunque
fosse, dentro `campi.sito`.

**Fix**: un href `mailto:` non diventa più `sito` — diventa un'email di
ripiego (`emailDaLinkWeb`), usata solo se il link "Richiesta informazioni"
non ne fornisce una propria. Verificato con 3 casi in uno script di test a
sé (solo mailto senza altri campi — caso Marina Portopiccolo; sito vero
con indirizzo/telefono/CIN — caso Nadia, per non rompere quanto già
funzionava; indirizzo+telefono+sito vero+CIN — caso Marina Lepanto,
riprodotto esattamente dallo screenshot dell'utente).

**Le schede già scaricate con questo difetto non si correggono da sole**
(la cache per-id è permanente, vedi nota architettura): `ingestTfvgbCategoria`
ora invalida una tantum ogni scheda già in cache il cui `sito` salvato
somiglia a un'email — tornano "nuove" e vengono ri-scaricate con la
correzione nei normali limiti per esecuzione, senza bisogno di alcun
intervento manuale su Supabase.

`npx tsc --noEmit` e `node --check` puliti. **Non ancora confermato
dall'utente dopo il fix** — servirà qualche esecuzione perché le schede
invalidate vengano ri-scaricate e la correzione risulti visibile su
`/marina`.

## Piste Ciclabili — nuova sezione `/piste-ciclabili` (27/08/2026)

Dopo Farmacie e Strutture ricettive, l'utente ha chiesto una ricognizione
di cos'altro si può ricavare da `dati.friuliveneziagiulia.it` (Ambiente,
Mobilità, Punti WIFI). Fatta con 3 agenti paralleli (uno per tema, via
WebFetch su righe reali + metadata di 11 dataset) — risultati nella nota
di progetto (`claude/fvgmonitor-stato.md`). L'utente ha scelto di
partire da Piste Ciclabili (dataset `7eat-pecq`), il più aggiornato di
tutti (2 giorni prima della ricognizione).

**Verifica prima di scrivere codice** (via WebFetch su righe/metadata
reali, non presunto):

- **Copertura PARZIALE**: la fonte è "Ciclovie di interesse locale
  fornite in fase di conformazione" — solo i tracciati che i singoli
  Comuni hanno trasmesso alla Regione durante una specifica procedura
  urbanistica, non un censimento completo. Bounding box reale
  (`$select=extent(the_geom)`): lon 12.42–13.49, lat 45.72–46.12 — un'
  area centrale (Udine/Gorizia), non copre Trieste né l'estremo ovest di
  Pordenone né la fascia alpina. **Dichiarato esplicitamente in UI**,
  stesso principio già seguito per Balneazione/Farmacie.
- **486 righe, solo 36 nomi distinti** (`$select=count(distinct nome)`):
  ogni percorso nominato è diviso in più segmenti — l'elenco raggruppa
  per nome (`raggruppaPerNome()` in `lib/pisteCiclabili.ts`), non elenca
  486 righe quasi ripetute.
  `livello` non è utile per filtrare (485/486 = "locale", verificato con
  `$group=livello`) — niente campo comune/provincia in questo dataset,
  quindi niente tab per provincia qui, solo mappa + elenco con ricerca
  per nome.
- `lunghezza` (metri) manca per alcune righe — la somma per percorso può
  quindi essere una sottostima quando accade, segnalato in UI con
  l'etichetta "(parziale)".
- **Geometria**: `the_geom`, GeoJSON `MultiLineString` — coppie
  **[lon, lat]** (standard GeoJSON, verificato su righe reali). Invertito
  in **[lat, lon]** una sola volta in ingestione (`ingestPisteCiclabili()`
  in `scripts/ingest-light.mjs`), non ad ogni render lato client.

**Prima mappa del sito con tracciati/polilinee** invece di semplici
marker puntuali (Farmacie/Aviazione/Terremoti) — `PisteCiclabiliMap.tsx`
usa `<Polyline>` di react-leaflet (già in uso, 4.2.1, nessuna nuova
dipendenza). Un solo colore per tutti i tracciati (nessun campo utile
per differenziarli via colore, a differenza di Aviazione).

**UI**: pagina singola `/piste-ciclabili` (non un hub — Ciclovie 2020 e
Rete viaria, gli altri due dataset Mobilità, non ancora implementati,
vedi nota di progetto), voce "Piste ciclabili" nel menù ad amburger.
Elenco prima della mappa (stessa preferenza già applicata a Farmacie il
giorno prima).

`npx tsc --noEmit` e `node --check` puliti. Parsing geometria (inversione
lon/lat, `MultiLineString` con più linee, riga senza geometria valida) e
raggruppamento per nome (somma lunghezza, flag "parziale") verificati con
script di test a sé contro dati ricostruiti realistici, prima di
consegnare. **Non ancora testato/confermato in produzione** — servirà un
run dell'ingestione (nuova, mai girata su dati reali da GitHub Actions) e
una verifica visiva su `/piste-ciclabili`.

### Comune di partenza/arrivo, provincia e click-per-evidenziare (27/08/2026, stessa giornata)

L'utente ha chiesto tre cose in più: comune di partenza e arrivo di ogni
percorso "quando possibile", la provincia di appartenenza, e la
possibilità di cliccare un nome nell'elenco per vederlo evidenziato sulla
mappa.

**Comune/provincia — via reverse geocoding, non nel dataset originale**:
il dataset Piste Ciclabili non ha alcun campo comune/provincia (vedi
sezione sopra). Aggiunto `arricchisciPisteCiclabiliConGeocoding()` in
`scripts/ingest-light.mjs`: per ciascuno dei 36 percorsi, geocodifica
inversa (Nominatim/OpenStreetMap) sui due punti estremi (primo punto del
primo segmento, ultimo punto dell'ultimo segmento, nell'ordine della
fonte) — provincia dal campo `ISO3166-2-lvl6` quando presente (es.
"IT-UD" → udine, il più affidabile perché un codice, non un nome
libero), comune dal primo campo disponibile tra
`city`/`town`/`village`/`hamlet`/`municipality`. Cache **permanente** per
nome (snapshot `piste-ciclabili-geocoding`), backfill incrementale al
massimo 15 percorsi nuovi per esecuzione con una pausa di 1,1s tra le
richieste (politica d'uso di Nominatim: max ~1 richiesta/secondo, User-
Agent identificativo) — con soli 36 percorsi (72 richieste) il backfill
completo richiede poche esecuzioni.

**Limite dichiarato, non nascosto**: un percorso diviso in più segmenti
(es. "Buttrio_GiroMontecristo", 6 segmenti) non ha un ordine spaziale
garantito nella fonte — "partenza"/"arrivo" sono quindi il primo/ultimo
punto nell'ordine della fonte, non un itinerario continuo verificato.
Segnalato con "(indicativo)" in UI quando un percorso ha più di un
segmento (`partenzaArrivoApprossimati` in `lib/pisteCiclabili.ts`).

**Non verificabile da questa sessione**: Nominatim è bloccato dalla rete
di questo sandbox anche per WebFetch (il suo `robots.txt` vieta
esplicitamente l'endpoint `/reverse`, a differenza degli endpoint JSON di
`dati.friuliveneziagiulia.it` che invece funzionano) — il formato di
risposta usato nel codice è quello documentato e stabile dell'API
pubblica, ma va confermato al primo run reale da GitHub Actions (rete
diversa da questo sandbox, non bloccata). Il codice degrada senza
rompersi se il formato risultasse diverso (comune/provincia restano
`null`, mai un dato inventato) o se Nominatim blocca le richieste dagli
IP dei runner (già capitato con TPL FVG/autobus per un motivo simile,
vedi sezione Autobus) — in quel caso i segmenti e la mappa restano
comunque disponibili, solo senza comune/provincia.

**Click per evidenziare**: nuovo stato `percorsoSelezionato` in
`PisteCiclabiliPage.tsx` — il nome di ogni percorso nell'elenco è ora un
bottone; al click, `PisteCiclabiliMap.tsx` riceve il nome selezionato
(`evidenziato`), calcola i punti estremi di tutte le sue linee e adatta
la vista con `fitBounds` (via `ref` sul `MapContainer` di react-leaflet
4, non più solo `whenCreated` come in versioni precedenti della
libreria), oltre a disegnarlo in un colore diverso (rosso allerta,
tratto più spesso) e attenuare gli altri tracciati. Link "Mostra tutta la
mappa" per tornare alla vista d'insieme.

`npx tsc --noEmit` e `node --check` puliti. Estrazione comune/provincia
dalla risposta Nominatim (con e senza campi presenti, fallback a catena)
e raggruppamento con arricchimento verificati con script di test a sé
contro risposte ricostruite realistiche. **Non ancora testato/confermato
in produzione** per la parte di geocoding (vedi sopra) — il click-per-
evidenziare non dipende da dati esterni ed è verificabile solo
visivamente al prossimo redeploy.

### Fonti turismofvg.it/it/bike — 4 serie con codice (28/08/2026, estese lo stesso giorno)

L'utente ha chiesto se turismofvg.it/it/bike si potesse usare come fonte
aggiuntiva per i percorsi ciclabili. Ricognizione completa del sito prima
di scrivere codice (~130-140 percorsi unici su 4 serie con codice — R
anelli ~70-75, P lineari ~40, C ciclovie a tappe ~18-20, M mountain bike
~3-5 — più 9 categorie "tematiche" che sono ri-etichettature delle stesse
serie R/P, non cataloghi nuovi, e 6 categorie non pertinenti da
escludere), poi scelta dell'utente: iniziare dalla sola serie R (anelli),
mostrata **nella stessa pagina** `/piste-ciclabili` come fonte
indipendente — non unita ai dati Regione (sono cataloghi diversi, senza
corrispondenza 1:1 fra le voci), ma affiancata con etichetta di fonte
chiara. **Estesa lo stesso giorno alle altre 3 serie** (P percorsi
lineari, C ciclovie a tappe, M mountain bike) dopo l'ok esplicito
dell'utente a procedere — vedi caveat sulla verifica più sotto.

**Verificato con HTML reale prima di scrivere lo scraper** (prassi del
progetto, stessa già seguita per gli Agriturismi): richiesto e ricevuto
dall'utente l'HTML vero (non il markdown di WebFetch, insufficiente per
scrivere selettori corretti) sia della pagina elenco
(`/it/bike/percorsi-giornalieri-ad-anello`) sia di una scheda di
dettaglio (`R001`).

**Pagina elenco**: un campo nascosto `<input class="js-ulmap__mapdata">`
contiene un indice JSON completo di tutti i percorsi della serie
(id/titolo con codice/url/coordinate) — WebFetch in una sessione
precedente non l'aveva trovato (mostra solo il markdown reso, non l'HTML
grezzo), da cui la richiesta dell'HTML vero. Le card `<a class="o-card">`
della stessa pagina elencano anche, per ogni percorso, i comuni
attraversati (`.o-card__locality`) — dato ottenuto quindi **senza alcun
geocoding**, a differenza della fonte Regione.

**Scheda di dettaglio**: i dati tecnici (lunghezza, dislivelli, quota
min/max, durata, difficoltà, punto di partenza/arrivo con nome e
coordinate, tracciato completo) sono letti da un blocco
`<script type="application/ld+json">` (schema.org `SportsActivityLocation`)
— molto più affidabile della struttura HTML circostante perché pensato
per essere letto da macchine. L'unico dato letto dall'HTML (non dal
JSON-LD) è l'etichetta italiana di difficoltà (es. "media"), con ripiego
sulla traduzione del valore JSON-LD (inglese, es. "moderate") se il
selettore non trova nulla. Il tracciato completo (`geo.line`, formato
"lat lon lat lon ...", **non frammentato** a differenza della fonte
Regione) e l'id interno Outdooractive (da `@id`, usato per costruire i
link di download GPX/KML/FIT) vengono anch'essi dal JSON-LD.

**Provincia**: nessun campo esplicito nel dataset — derivata dai comuni
attraversati (dalla pagina elenco) con una nuova mappa comune→provincia
completa dei 215 comuni del FVG (`lib/comuniFvg.ts`, duplicata in JS in
`scripts/ingest-light.mjs` per lo stesso vincolo — niente import
TypeScript nello script di ingestione — già documentato per il
geocoding Nominatim sopra), verificata incrociando Wikipedia, ISTAT e i
siti ufficiali dei comuni tramite un agente di ricerca dedicato. Quando
un percorso attraversa comuni di più province (raro), si usa la
provincia più frequente tra quelle riconosciute.

**Ingestione**: `ingestTurismoFvgBikeSerie(serie)` in
`scripts/ingest-light.mjs`, generalizzata da una prima versione specifica
per la sola serie R — stesso pattern già collaudato per gli Agriturismi:
indice scaricato ad ogni esecuzione (economico), schede di dettaglio
scaricate al massimo 8 nuove per esecuzione **per serie** con cache
**permanente** per id (una scheda già scaricata non cambia spesso, non
viene mai ripetuta). 4 job indipendenti in `main()` (uno per serie, via
`TURISMOFVG_BIKE_SERIE`), ciascuno con la propria snapshot Supabase
(`piste-ciclabili-turismofvg-r/p/c/m` — rinominate rispetto alla singola
`piste-ciclabili-turismofvg` della prima versione, nessuna perdita di
dati perché il backfill reale non era ancora partito). Il backfill
completo richiede alcune esecuzioni consecutive per le serie più grandi
(R ~70, P ~40), quasi immediato per le più piccole (C ~18-20, M ~3-5).
Se l'indice di una serie non è disponibile, quella serie riusa l'ultima
snapshot salvata invece di svuotare il proprio riquadro — le altre serie
non ne risentono (job indipendenti).

**Estensione a P/C/M — verifica più leggera della prassi abituale**: a
differenza della serie R (HTML reale incollato dall'utente sia per
l'elenco sia per una scheda), le altre 3 sono state aggiunte solo dopo
aver controllato via WebFetch le rispettive pagine elenco (conteggio
percorsi, codici, presenza di un link di dettaglio) — non l'HTML grezzo
necessario per una verifica selettore-per-selettore. Rischio accettato
esplicitamente dall'utente ("procedere con le altre serie"); il codice
degrada senza rompersi (indice vuoto, snapshot non scritta, warning nei
log, box con "Dati non ancora disponibili") se una pagina risultasse
strutturata diversamente da R. Due scoperte da questa verifica leggera,
già gestite nel codice: (1) i codici non sono tutti "lettera+3 cifre" —
la serie C ha anche forme come "C100"/"CX05"/"C2V1"/"C2V2", quindi
`estraiCodiceRouteTurismoFvgBike()` ora accetta lettera + 2 o più
caratteri alfanumerici; (2) alcune pagine elenco (es. "mountain-bike")
sono categorie **tematiche** che mostrano anche percorsi di altre serie
insieme a quelli della serie nominale (es. la pagina mountain-bike
elenca pure R048/P016/P001 insieme a M001/M003) — filtrati per lettera
iniziale del codice, non per provenienza dalla pagina.

**UI — un riquadro per fonte (28/08/2026, stessa giornata, su richiesta
esplicita dell'utente dopo aver visto la prima versione con due gruppi
dentro un unico Elenco)**: `PisteCiclabiliPage.tsx` carica ora 5
snapshot in parallelo (Regione + le 4 serie) — ciascuna fonte turismofvg
è opzionale singolarmente, la pagina resta utilizzabile con qualunque
sottoinsieme disponibile. 6 riquadri distinti nella griglia: Anelli,
Percorsi lineari, Ciclovie a tappe, Mountain bike (2×2), poi **Regione
FVG a tutta larghezza** (fonte più datata/copertura parziale, mostrata
per ultima come richiesto dall'utente), poi la Mappa a tutta larghezza
in fondo (preferenza "elenco prima della mappa" già stabilita per questo
modulo e per Farmacie). Ricerca unica per nome/codice su tutte le fonti
contemporaneamente. Ogni voce turismofvg mostra codice, difficoltà,
durata, lunghezza, dislivello di salita, comuni attraversati (o "Da X a
Y" quando non è un anello) e un link diretto per scaricare il GPX.
`PisteCiclabiliMap.tsx` generalizzato per accettare tracciati da tutte e
5 le fonti (tipo `TracciatoMappa`, `fonte: "regione"|"r"|"p"|"c"|"m"`,
`chiave` univoca fra fonti per l'evidenziazione al click) — un colore
per fonte, tutti riusati dalla palette esistente già verificata per
contrasto (Regione `cool`, Anelli `warm`, Percorsi lineari `zone.a`,
Ciclovie a tappe `zone.c`/`allerta.gialla`, Mountain bike
`allerta.verde`), evitati apposta i toni rosso/arancio-rosso per non
confondersi con `allerta.rossa` usato per l'evidenziazione al click.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Parsing dell'indice (mapdata + comuni per codice) e della scheda di
dettaglio (JSON-LD) per la serie R verificati con uno script di test a sé
contro frammenti HTML reali (gli stessi ricevuti dall'utente per la
ricognizione) — non ricostruiti a mano. Il nuovo regex del codice e il
filtro per lettera (incluso il caso "pagina tematica mista", simulato con
i dati reali osservati sulla pagina mountain-bike) verificati con uno
script di test a sé sui titoli reali raccolti via WebFetch per le 4
serie. Mappa comune→provincia verificata per conteggio (6 Trieste + 25
Gorizia + 50 Pordenone + 134 Udine = 215, nessun duplicato). **Confermato
dall'utente in produzione che la serie R e la struttura a due fonti
funzionano** (28/08/2026, prima di chiedere l'estensione a P/C/M) — **le
3 nuove serie e la nuova UI a riquadri separati non sono invece ancora
state confermate**: serve un run reale dell'ingestione (4 nuove snapshot
mai scritte finora) e una verifica visiva su `/piste-ciclabili` dopo il
prossimo redeploy.

### Terza fonte — Ciclovie 2020, dato storico (28/08/2026, sessione successiva)

Dopo aver confermato le 5 fonti sopra, l'utente ha scelto di proseguire
la coda Mobilità (vedi "Idee future") con **Ciclovie 2020** (`38yx-qk7a`
su dati.friuliveneziagiulia.it), tra i due dataset rimasti — l'altro,
Rete viaria (76.349 segmenti, 26 campi molto tecnici/GIS), resta
scartato per pesantezza, come già segnalato nella ricognizione del
27/08/2026.

**Verificato su dati reali via WebFetch prima di scrivere codice**
(stesso metodo già usato per "Piste Ciclabili" 7eat-pecq):

- **Dato STORICO, dichiarato esplicitamente**: metadata (`rowsUpdatedAt`)
  ferma al 23/01/2020, oltre 6 anni prima di questa sessione — mostrato
  in UI come layer di contesto ("Ciclovie 2020 · storico"), mai come
  stato attuale della rete.
- **Copertura REGIONALE vera**, a differenza di "Piste Ciclabili" (area
  centrale Udine/Gorizia): bounding box reale verificato
  (`$select=extent(the_geom)`) lon 12.33–13.90/lat 45.58–46.62, l'intero
  FVG compresa Trieste.
- 1174 righe, solo 113 nomi distinti (`$select=count(distinct nome)`) —
  stesso pattern "un percorso è diviso in più segmenti" già visto per
  Piste Ciclabili, qui più marcato (~10 segmenti/nome in media).
- **Il campo nuovo e utile è `stato`** (10 valori osservati via
  `$group=stato`, dal più frequente "realizzato" 641/1174 a "in
  progetto"/"pianificato"/"in costruzione" ecc.) — **uno stesso percorso
  nominato può avere segmenti con stato diverso** (verificato sul dato
  reale: "FVG 6" ha tratti "realizzato" e tratti "percorribile su
  viabilita esistente da migliorare"), quindi niente riduzione a un solo
  stato per percorso: la UI mostra la lunghezza aggregata per stato,
  ordinata dalla più lunga (es. "5,4 km realizzato · 0,6 km in
  progetto").
- `livello` (ambito/regionale/regionale_variante, diverso dall'omonimo
  campo quasi-costante di Piste Ciclabili) mostrato come insieme di
  valori distinti presenti nel percorso.
- `lunghezza` presente per quasi tutte le righe (1173/1174) — a
  differenza di Piste Ciclabili (403/486), la sottostima per lunghezza
  mancante sarà rara qui.
- Campo `progetto` ("si"/"no") **escluso dalla UI**: significato non
  chiaro dalla sola metadata/righe campione, stessa cautela già seguita
  altrove nel progetto per campi ambigui di una fonte non documentata —
  mai un'etichetta inventata.
- Nessun comune/provincia nel dataset — **nessun geocoding aggiunto per
  questa fonte** (scelta esplicita per contenere lo sforzo, trattandosi
  di un layer secondario/di contesto): solo mappa + elenco per nome.
- Nessun bisogno di cache/backfill incrementale: dataset piccolo (1174
  righe) e mai in crescita (fermo dal 2020) — riscaricato per intero ad
  ogni esecuzione, come Piste Ciclabili 7eat-pecq.

**Implementazione**: `ingestCiclovie2020()` in `scripts/ingest-light.mjs`
(nuova snapshot Supabase `piste-ciclabili-2020`), `raggruppaCiclovie2020()`
in `lib/pisteCiclabili.ts` (tipi `SegmentoCiclovia2020`/
`PercorsoCiclovia2020`, con `lunghezzaPerStato: {stato, metri}[]`
ordinato desc — mai un singolo stato scelto arbitrariamente). Sesta fonte
su `/piste-ciclabili`: nuovo riquadro "Ciclovie 2020 · storico" tra
Regione FVG e la Mappa (stesso pattern a riquadro dedicato), nuovo
colore `ink-faint` sulla mappa (nessun colore nuovo inventato — coerente
col trattamento "dato di sfondo/contesto" di questa fonte rispetto alle
altre 5, tutte correnti).

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
L'aggregazione `lunghezzaPerStato`/`livelli` verificata con uno script di
test a sé (5 casi, incluso una riproduzione esatta di "FVG 6" con stati
misti, un percorso senza alcuna lunghezza nota, e un percorso con livelli
multipli sotto lo stesso nome). **Non ancora testato/confermato in
produzione**: la nuova snapshot non è mai stata scritta da un'esecuzione
reale — da verificare che si popoli e che il riquadro compaia
correttamente su `/piste-ciclabili` dopo il prossimo redeploy.

## Fase 4 — Responsive (24/08/2026)

Audit mirato su tutti i componenti (`components/*.tsx`), cercando pattern
che possono rompersi su schermi stretti (telefono) anche se sembrano a
posto su desktop. Due bug reali trovati e corretti, non solo rifiniture
estetiche:

1. **`truncate` dentro un flex item senza `min-w-0` non funziona
   davvero** — bug classico di flexbox: un elemento flex ha di default
   `min-width: auto`, che per un testo con `white-space: nowrap` (quello
   che `truncate` imposta) equivale alla larghezza del testo NON
   troncato. Senza `min-w-0` esplicito, quella larghezza minima vince e
   la riga trabocca invece di accorciarsi con "…". Trovato e corretto in
   `TreniPanel.tsx` e `AutobusPanel.tsx` (righe con nome
   stazione/destinazione lunghi accanto a orario/badge a larghezza
   fissa — esattamente il caso che lo fa scattare). Applicato lo stesso
   trattamento (aggiunto `truncate min-w-0`, prima assente del tutto) a
   `VoliPanel.tsx` e `BalneazionePanel.tsx` per coerenza.
2. **Righe "a 4 riquadri per provincia" senza `flex-wrap`** — pattern
   ripetuto in 8 componenti (`AriaQualitaPanel`, `No2Panel`,
   `OzonoPanel`, `AriaPanel`, `Pm25Panel`, `AllertaZonePanel`,
   `FiumeOverview`, `MarePanel`): 4 riquadri `flex-1` (3 per
   `MarePanel`) in una riga senza `flex-wrap`. Su un telefono stretto lo
   spazio disponibile dentro un pannello (~220-240px dopo i padding) è
   inferiore alla larghezza minima che 4 riquadri con "Pordenone" dentro
   richiedono — senza `flex-wrap` traboccano invece di andare a capo su
   due righe. Aggiunto `flex-wrap` al contenitore e `min-w-[72px]` a
   ogni riquadro in tutti e 8 i file.
3. **Banner allerta (`AlertBannerLive.tsx`, quello attivo in homepage)
   senza `flex-wrap`**: badge livello + link "Dettagli ufficiali →" sono
   entrambi `nowrap` e da soli possono occupare quasi tutta la larghezza
   su un telefono — senza `flex-wrap` il testo del messaggio d'allerta
   (potenzialmente lungo) avrebbe fatto traboccare l'intero banner in
   orizzontale. Corretto lo stesso in `AlertBanner.tsx` (variante
   gemella, non attualmente importata da nessuna pagina, ma tenuta
   coerente).

Verificato che i grid a livello di pagina (`grid grid-cols-1 md:...`) e
le tabelle (classifiche sportive, già dentro `overflow-x-auto`) erano
già corretti — nessuna modifica necessaria lì. `npx tsc --noEmit`
pulito dopo tutte le modifiche. **Nessun browser reale disponibile da
questa sessione per una verifica visiva diretta** (stesso limite delle
sessioni precedenti) — i fix sono basati su un'analisi del CSS/flexbox
risultante, non su uno screenshot; utile una conferma dell'utente su un
telefono vero se possibile, specialmente sul pannello Autobus (quello
con più elementi in riga) e sul banner allerta la prossima volta che è
attivo.

### Fix — riga Meteo per provincia non responsive su iPhone (28/08/2026)

L'utente ha segnalato — con due screenshot reali da un iPhone 16 Pro,
la prima verifica visiva su un telefono vero avuta in tutto questo
progetto per la classe di bug qui sopra — la riga di sintesi per
provincia nel pannello homepage "Meteo · Le 4 province"
(`MeteoOverview` in `components/MeteoPanel.tsx`) che andava a capo in
modo illeggibile, con il link "Dettagli →" schiacciato/tagliato sul
bordo destro dello schermo.

**Causa**: esattamente il bug #1 descritto sopra (flex item con testo a
lunghezza variabile — qui la descrizione del cielo, es. "poco
nuvoloso" — senza `min-w-0`), ma su una riga che l'audit del 24/08/2026
non aveva incluso (copriva `TreniPanel`/`AutobusPanel`/`VoliPanel`/
`BalneazionePanel`, non `MeteoPanel`). Sintomo leggermente diverso
dagli altri casi: qui il testo del cielo non aveva nemmeno `truncate`,
quindi non troncava ma andava a capo, allargando la riga e spingendo
badge temperatura e link "Dettagli →" fuori dallo spazio disponibile.

**Fix**: aggiunto `min-w-0 truncate` alla sola descrizione del cielo
(unico elemento a lunghezza davvero variabile), separato il range di
temperatura min/max in uno `<span>` a sé con `flex-shrink-0
whitespace-nowrap` (non deve mai troncarsi, è il dato più utile della
riga), stessa protezione aggiunta al badge di `TemperaturaBadge.tsx`
(riusato in più pannelli, non solo qui). Il nome provincia non ha più
una larghezza minima fissa su mobile (`flex-shrink-0` invece di
`min-w-[100px]`, quel valore resta solo da `sm:` in su per
l'allineamento fra le 4 righe su schermi più larghi) — non deve mai
troncarsi. La parola "Dettagli" è nascosta sotto `sm:` (resta solo
"→"): l'intera riga è già un link, la parola era un rinforzo visivo
che su un telefono stretto costava più spazio di quanto desse valore —
stessa convenzione già in uso in `AutobusPanel.tsx`/`TreniPanel.tsx`/
`VoliPanel.tsx` per dettagli secondari.

`npx tsc --noEmit` pulito. **Non ancora confermato dall'utente in
produzione** dopo il fix — i due screenshot allegati sono la diagnosi,
non ancora una conferma del fix.

## Fusione pannelli homepage — Bora·Vento+Pioggia e Mare+Fiumi (24/08/2026)

L'utente ha segnalato (con screenshot) molto spazio bianco sotto ai
pannelli "Bora · Vento" e "Pioggia" in homepage, rispetto al pannello
"Notizie locali" accanto a loro nella stessa riga della griglia a 3
colonne. Soluzione: unire coppie di pannelli correlati in un unico
`<Panel>` invece di uno ciascuno, così da riempire lo spazio verticale
extra con contenuto reale invece di lasciarlo vuoto.

- **"Bora · Vento e Pioggia"**: un solo `Panel` in `app/page.tsx`
  contiene `<VentoPanel compatto />`, un separatore (`border-t`), poi
  `<PioggiaPanel compatto />`.
- **"Livelli mare e fiumi"**: un solo `Panel` contiene una piccola
  etichetta "Mare" + `<MarePanel />`, poi una piccola etichetta "Fiumi"
  + `<FiumeOverview />` (queste due non avevano bisogno del prop
  `compatto`: non hanno una riga "Fonte: ..." interna da nascondere,
  bastava un'etichetta perché il titolo del Panel unito non nomina più
  esplicitamente "mare" o "fiumi" singolarmente).

**Pattern nuovo: prop `compatto?: boolean`** (default `false`), aggiunto
a `VentoPanel.tsx` e `PioggiaPanel.tsx`. Quando `true`, nasconde la riga
`<p>Fonte: Protezione Civile FVG (CC BY 4.0)</p>` interna al componente
— altrimenti, stando i due pannelli uno sopra l'altro nello stesso
`Panel`, la stessa fonte sarebbe comparsa due volte di fila. Il default
`false` lascia invariato il comportamento ovunque questi due componenti
sono usati come pannelli a sé stanti: `ProvinciaPage.tsx` (pagina di
dettaglio provincia, `<VentoPanel provincia={slug} />` e
`<PioggiaPanel provincia={slug} />`) e `MeteoPage.tsx` (pagina meteo,
stesso pattern con `provincia={filtro}`). Verificato via grep che
`MarePanel`/`FiumeOverview` sono usati SOLO in homepage, quindi nessun
vincolo di retrocompatibilità per quei due.

Griglia homepage passata da 4 slot separati (Bora·Vento, Pioggia,
Livelli fiumi, Livello mare) a 2 slot uniti — libera spazio nella
griglia a 3 colonne e dovrebbe ridurre il vuoto segnalato. `npx tsc
--noEmit` pulito dopo le modifiche. Come per il resto di Fase 4, nessuna
verifica visiva diretta possibile da questa sessione — utile una
conferma dell'utente dopo il redeploy.

## Fase 4 — Accessibilità (24/08/2026)

Seconda area di Fase 4 (rifinitura), dopo Responsive. Audit mirato via grep
sui pattern più a rischio (colore come unico indicatore, bottoni-tab senza
stato ARIA, mappe/iframe senza etichetta, heading mancanti, contrasto
colore) invece di una revisione generica. Diversi problemi reali trovati e
corretti:

1. **Contrasto colore sotto la soglia WCAG AA (4.5:1 testo normale)**,
   verificato calcolando i rapporti di contrasto reali (non a occhio) per
   tutte le coppie testo/sfondo della palette "Adriatico notturno":
   - `ink-faint` (usato per "Fonte:", orari, etichette secondarie in quasi
     40 componenti) era **3.03:1** contro il sfondo più chiaro (panel-alt)
     — sotto 4.5:1. Schiarito da `#6B8A87` a `#92AAA8` in
     `tailwind.config.ts`: un solo valore, l'intero sito ne beneficia.
   - `warm` (colore ritardi treni/voli, citazione fonte notizie) era
     **3.58:1**. Schiarito da `#BD5B37` a `#CD7554` — usato solo come testo,
     mai come sfondo, quindi nessun impatto altrove (cambia di riflesso
     anche lo sfondo di selezione testo, in meglio).
   - Chip zona D (`ZoneChip.tsx`) con testo scuro su sfondo arancio-bruno:
     **3.58:1**. Testo passato a bianco + sfondo scurito leggermente
     (`#BD5B37` → `#BB5A36`) → 4.54:1.
   - Badge "Allerta rossa" (`AlertBanner.tsx`/`AlertBannerLive.tsx`) con
     testo `ink`: **4.44:1**, appena sotto soglia. Passato a testo bianco →
     5.42:1.
2. **Colore come unico indicatore di stato (WCAG 1.4.1)**: alcuni valori
   erano distinguibili SOLO dal colore, senza testo — invisibile a chi non
   percepisce quel colore (es. daltonismo, schermo in scala di grigi).
   Aggiunto un'etichetta testuale in ogni caso reale trovato: orario dei
   voli in ritardo (`VoliPanel.tsx`, aggiunto "rit."), superamento soglia
   qualità dell'aria (`No2Panel`, `OzonoPanel`, `AriaPanel`, `Pm25Panel`,
   `AriaQualitaPanel`, aggiunto "Oltre soglia"/"Oltre soglia OMS"). Trovati
   anche due puntini colorati puramente decorativi (viabilità, balneazione)
   dove il colore non distingue stati diversi — marcati `aria-hidden` invece
   di modificarli, dato che l'informazione è già nel testo adiacente.
3. **Bottoni-tab senza stato comunicato agli screen reader**: tutti i
   gruppi di bottoni "a scheda" del sito (blocco/filtro autobus, stazione
   treno, provincia/prodotto radar, tab qualità aria/pollini/balneazione,
   competizione sport, filtro webcam/meteo — 12 file, ~15 gruppi) erano
   `<button>` reali ma senza alcun indicatore di selezione per chi non vede
   il colore di sfondo cambiare. Aggiunto `aria-pressed` ovunque.
4. **Heading mancanti**: la homepage e le pagine provincia non avevano
   *nessun* heading (zero `<h1>`, i titoli dei pannelli erano `<span>`) —
   chi naviga per intestazioni con uno screen reader non aveva alcun punto
   di riferimento. Aggiunto un `<h1>` invisibile (`sr-only`, design visivo
   invariato) a `app/page.tsx` e `ProvinciaPage.tsx`; promosso il titolo di
   ogni `Panel` da `<span>` a `<h2>` in `components/Panel.tsx` (Tailwind
   preflight azzera già gli stili di default degli heading, quindi
   l'aspetto non cambia — un'unica modifica in un componente condiviso
   copre automaticamente un'ottantina di pannelli in tutto il sito).
5. **Menu hamburger**: si chiudeva solo cliccando fuori o su una voce, non
   con Esc da tastiera — un utente da tastiera restava bloccato col menu
   aperto. Aggiunto Esc-per-chiudere con ritorno del focus sul bottone,
   `aria-controls`, `aria-label` dinamico ("Apri menu"/"Chiudi menu"), e la
   lista voci ora è un `<nav aria-label="Sezioni extra">` invece di un
   `<div>` anonimo. Aggiunto anche `aria-current="page"` alla voce attiva
   nel menu provincia dell'header.
6. **Skip link mancante**: ogni pagina ripete header + menu + banner
   allerte — senza un modo di saltarli, un utente da tastiera deve
   attraversarli ad ogni pagina. Aggiunto un link "Vai al contenuto
   principale" in `app/layout.tsx`, invisibile finché non riceve il focus,
   che punta a un `id="contenuto-principale"` ora presente su ogni `<main>`
   del sito (11 file).
7. **Mappe Leaflet (Terremoti, Radar meteo) senza etichetta**: aggiunto
   `role="region"` + `aria-label` al contenitore. Per i terremoti esiste
   già un elenco testuale equivalente accanto alla mappa (nessuna perdita
   di informazione); per il radar meteo no — è un'immagine di precipitazione
   continua, senza un vero equivalente testuale possibile: limite noto,
   non risolto, documentato qui.

Verificato che le immagini con `<img>` (webcam, radar) avevano già `alt`
corretto, e che i widget ARPA (iframe) avevano già `title`. Aggiunto anche
un piccolo avviso "(si apre in una nuova scheda)" (invisibile, solo per
screen reader) su tutti i link `target="_blank"` del sito (`Panel.tsx` e
altri 6 componenti), per non spiazzare chi non si aspetta il cambio di
contesto. `npx tsc --noEmit` pulito dopo tutte le modifiche. **Nessuno
strumento di controllo automatico reale (es. axe, Lighthouse) disponibile
da questa sessione** — l'audit è manuale, basato su lettura del codice e
calcolo dei contrasti colore, non su una scansione automatizzata; utile
un controllo con axe/Lighthouse o un vero screen reader quando possibile.

## Tema chiaro/scuro (04/09/2026)

Richiesta dell'utente: poter passare a un tema chiaro **su richiesta**, cioè
un pulsante che l'utente sceglie di premere — non una rilevazione automatica
di `prefers-color-scheme`. Il sito resta scuro ("Adriatico notturno") per
tutti finché non lo si cambia esplicitamente; la scelta viene poi ricordata
(in `localStorage`, solo su quel browser) per le visite successive.

**Come funziona**:

- Tutta la palette in `tailwind.config.ts` non usa più hex letterali ma
  legge variabili CSS (`rgb(var(--color-x) / <alpha-value>)`, l'unico
  formato che Tailwind supporta per un colore "da variabile" che continui a
  funzionare coi modificatori di opacità già in uso nel sito, es. `bg-bg/95`
  in `TopHeader.tsx`, `hover:bg-panel-alt/60` in `PisteCiclabiliPage.tsx`).
  Le variabili sono definite in `app/globals.css`: `:root` (tema scuro,
  default) e `:root[data-theme="light"]` (sovrascrittura chiara).
- `components/ThemeToggle.tsx` (icona sole/luna nell'header, accanto
  all'orologio) imposta/rimuove `data-theme="light"` su `<html>` e salva la
  scelta in `localStorage` (`fvgmonitor-tema`).
- Un piccolo script inline, **primo elemento del `<body>`** in
  `app/layout.tsx`, legge quel valore e applica `data-theme` PRIMA che il
  browser dipinga la pagina — altrimenti si vedrebbe per un istante il tema
  scuro di default anche per chi ha scelto il chiaro (flash of wrong theme).
  Per questo `<html>` ha anche `suppressHydrationWarning`: senza,
  React segnalerebbe un mismatch fra l'HTML renderizzato dal server (mai con
  `data-theme`) e quello trovato nel browser dopo lo script.

**Non tutti i colori cambiano col tema — un punto delicato**: diversi
colori della palette avevano un doppio ruolo, sfondo di badge/pulsanti E
testo libero sulla pagina, con requisiti opposti quando il tema cambia:

- `cool` (teal, sfondo di ogni pulsante/tab "attivo" del sito — es. `bg-cool
  text-on-accent`) resta **fisso** in entrambi i temi: è sempre abbinato a
  un testo scuro anch'esso fisso, `on-accent` (nuovo token, sostituisce il
  vecchio trucco `text-bg`, che sfruttava il fatto che il colore di sfondo
  della pagina fosse sempre scurissimo — non più garantito con un tema
  chiaro). Stessa cosa per `zone.a`/`zone.b`/`zone.c`/`zone.d` e per gli
  `allerta.*` usati come sfondo badge (sempre abbinati a un proprio testo
  bianco o scuro fisso, indipendente dal tema).
- Per l'uso come **testo libero** sulla pagina (es. `text-cool` su un link,
  `text-allerta-rossa` su "Oltre soglia") questi stessi colori NON vanno
  bene fissi: un teal abbastanza chiaro da leggersi su sfondo scuro (rapporto
  di contrasto 6.4:1) crolla a 2.2:1 su sfondo chiaro, ben sotto la soglia
  WCAG AA 4.5:1. Introdotti quindi token "-ink" dedicati che invece CAMBIANO
  col tema — `cool-ink`, `allerta.verde-ink`, `allerta.rossa-ink`,
  `allerta.arancione-ink` — e tutti gli usi come testo libero (`text-cool`
  → `text-cool-ink`, `text-allerta-verde` → `text-allerta-verde-ink`, ecc.,
  ~90 occorrenze in una trentina di file) sono stati aggiornati di
  conseguenza. `warm` (usato solo come testo — ritardi treni/voli — mai come
  sfondo) non aveva questo problema, il suo valore cambia semplicemente col
  tema.
- Ogni valore, per entrambi i temi, è stato verificato numericamente (stesso
  metodo — luminanza relativa WCAG, non "a occhio" — di Fase 4 —
  Accessibilità del 24/08/2026) contro tutti e tre gli sfondi del sito
  (bg/panel/panel-alt). **Effetto collaterale utile**: il calcolo ha
  scoperto che `allerta-rossa` e `allerta-verde` erano già sotto soglia
  anche nel tema scuro esistente quando usati come testo su caratteri
  piccoli (2.94:1 e 3.89:1 contro 4.5:1 richiesti — non notato in Fase 4 —
  Accessibilità perché quell'audit non aveva ricalcolato questi due colori
  "a doppio ruolo" separatamente dal loro uso come sfondo badge) — corretto
  di riflesso introducendo i nuovi token "-ink" anche per il tema scuro.

Le mappe Leaflet (Terremoti, Aviazione, Piste Ciclabili, Farmacie) NON sono
state toccate: usano tile OpenStreetMap standard (non una basemap scura) e
riusano alcuni hex della palette solo come colori fissi di marker/legenda —
scelta indipendente dal tema della pagina, corretto che restino invariati.

`npx tsc --noEmit` pulito. **Nessuna verifica visiva diretta possibile da
questa sessione** (nessun browser reale) — utile una conferma dell'utente
in produzione, in particolare: il pulsante nell'header, l'assenza di flash
al caricamento con il tema chiaro già scelto in precedenza, e uno sguardo
complessivo alle pagine con più colori (Qualità aria, Treni, Balneazione)
dove i nuovi token "-ink" sono più usati.

## Sezione Ambiente + Sole e luna (04/09/2026)

Richiesta dell'utente: raggruppare in homepage, sotto una sezione "Ambiente",
i pannelli Bora/vento e pioggia, Qualità dell'aria, Pollini, Livelli mare e
fiumi, Qualità acque di balneazione — con vento e pioggia da mantenere anche
nella sezione Meteo. Più un nuovo pannello "Sole e luna" (albeggio, alba,
tramonto, crepuscolo, fase lunare) in homepage e in Meteo.

**Riorganizzazione homepage (`app/page.tsx`)**: la griglia unica precedente
è ora divisa in due, con lo stesso pattern già usato in `ViabilitaPage.tsx`
per "Webcam autostradali" (`<h2>` + paragrafo + griglia separata,
`mb-8` fra le due). La prima griglia resta quella "generale" (Meteo,
Allerte, Notizie, Sole e luna, Viabilità, Carburanti, Trieste Airport, TGR,
Eventi); la seconda, sotto l'intestazione "Ambiente", contiene i 5 pannelli
richiesti — spostati qui senza modifiche al loro codice interno (sono
componenti già esistenti, riusati "com'erano"). Bora·Vento e Pioggia compare
**due volte** (Ambiente in homepage + sezione Meteo) perché l'utente li ha
chiesti esplicitamente in entrambe le sezioni.

**`components/MeteoPage.tsx`**: nella vista "Tutta la regione" (che prima
mostrava solo Bollettino + Radar) sono stati aggiunti il pannello
Bora·Vento e Pioggia (stessa versione `compatto` già usata in homepage) e
Sole e luna. Nella vista per singola provincia, Sole e luna è stato
aggiunto come quinto pannello a larghezza piena (`span={2}`) sotto
Vento/Pioggia già esistenti — non varia per provincia (vedi sotto), quindi
non ha senso comparire 4 volte diverse, resta identico qualunque provincia
sia selezionata.

**`components/SoleLunaPanel.tsx`** + **`lib/astro.ts`** (nuovi): a
differenza di ogni altro pannello del sito, qui non c'è ingest/Supabase —
alba, tramonto, crepuscoli e fase lunare sono calcolati nel browser con la
libreria `suncalc` (nuova dipendenza, `^2.0.2`, zero dipendenze proprie,
licenza BSD-2), senza chiamate di rete. Un solo riferimento geografico per
tutta la regione (Udine, ~46.0693°N 13.2346°E, punto centrale del FVG): le
differenze reali fra le 4 province sono di 1-3 minuti, irrilevanti alla
precisione del minuto con cui il pannello mostra gli orari — a differenza
di vento/pioggia/fiumi (misure reali di stazioni specifiche, non geometria
calcolabile), non c'era motivo di introdurre 4 varianti provincia per
provincia.

- **Alba/tramonto/crepuscoli**: "albeggio" e "crepuscolo" sono il
  crepuscolo civile (soglia standard, quella percepita come "inizia/finisce
  a farsi buio"), non il crepuscolo nautico o astronomico (più tecnici, non
  richiesti). Fuso orario **fissato esplicitamente a `Europe/Rome`** nella
  formattazione (a differenza dell'orologio di `TopHeader.tsx`, che mostra
  l'ora di chi guarda): l'alba a Trieste è un fatto della regione, non del
  dispositivo di chi consulta la pagina, e deve restare corretta anche per
  chi apre il sito da un fuso diverso.
- **Fase lunare**: nome italiano (Luna nuova/crescente/primo quarto/gibbosa
  crescente/piena/gibbosa calante/ultimo quarto/calante) derivato dal
  valore `phase` di `suncalc` con una tolleranza di ±0.02 attorno alle
  quattro fasi "puntuali" (vedi commento in `lib/astro.ts`), più
  percentuale di illuminazione. Icona SVG della fase generata dalla stessa
  formula (non un'icona statica scelta a mano) — verificata visivamente
  rendendo le 8 fasi canoniche in Chromium headless prima di scriverla nel
  componente, per essere certi che la falce/gibbosa cresca dal lato giusto
  (convenzione emisfero nord: crescente illuminata a destra).
- **Verifica dei calcoli**: valori confrontati il 04/09/2026 con
  alba-tramonto.org e moongiant.com per Udine, 4 settembre 2026 — alba
  06:31 (calcolato) vs 06:30 (riferimento), tramonto 19:40 vs 19:42,
  crepuscoli entro 30-60 secondi, fase lunare "Ultimo quarto" 49%
  illuminata (calcolato) vs 48% (riferimento). Scarti coerenti con
  coordinate non identiche fra le fonti, non un errore di formula.
- **Verifica visiva**: a differenza delle sessioni precedenti (nessun
  browser disponibile), questa volta è stato possibile avviare `next dev`
  in locale — Google Fonts non è raggiungibile nemmeno in dev (stesso
  limite noto di `next build`), ma il fallback font di Next permette
  comunque alla pagina di compilare e renderizzare — e fare screenshot
  reali con Chromium headless della homepage, di Meteo (vista regione e
  vista Trieste) e del tema chiaro, confermando visivamente il layout
  corretto prima della consegna.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.

### Sorgere e tramontare della Luna (06/09/2026)

L'utente ha chiesto di aggiungere gli orari di sorgere/tramontare della
Luna sotto le fasi lunari, per riempire meglio il pannello "Sole e luna"
(fino a qui limitato ad alba/tramonto/crepuscoli del Sole e fase lunare,
senza orari propri della Luna).

**Insidia di fuso orario scoperta scrivendo la funzione** (nuova voce di
lezione permanente, vedi sezione Architettura in `claude/fvgmonitor-stato.md`):
`suncalc.getMoonTimes()` calcola sempre su una finestra di 24 ore allineata
alla **mezzanotte UTC**, non al giorno civile italiano — passare
direttamente "adesso", o anche una mezzanotte italiana "finta" costruita
con lo stesso trucco già usato altrove nel progetto per il giorno civile,
produce eventi attribuiti al giorno di calendario **sbagliato** proprio
nelle prime 1-2 ore della giornata italiana (l'offset Italia/UTC) — un
sorgere reale delle 00:16 del 6 settembre 2026 risultava attribuito
invece al 5 settembre con l'approccio ingenuo, verificato prima di
scrivere il codice definitivo. **Fix**: `orariLunaOggi()` in `lib/astro.ts`
interroga tre finestre UTC consecutive di `getMoonTimes()` (ieri/oggi/
domani secondo il calendario UTC), raccoglie tutti gli eventi come istanti
reali e tiene solo quelli che cadono davvero dentro la finestra [mezzanotte
Roma di oggi, mezzanotte Roma di domani) — indipendente da quale "giorno
UTC" la libreria li assegna.

**A differenza del Sole (che in FVG sorge e tramonta sempre una volta al
giorno), la Luna no**: sorge circa 50 minuti più tardi ogni giorno, quindi
circa una volta al mese un giorno di calendario resta senza un sorgere (o
senza un tramontare) — verificato su un anno di date per le coordinate del
FVG (~14 giorni su 400 senza sorgere, ~13 senza tramontare, mai entrambi
assenti lo stesso giorno). Non è un errore: mostrato esplicitamente come
"non oggi" in UI (mai un orario inventato o del giorno più vicino), con una
nota testuale che appare solo nei giorni in cui capita, a spiegare il
motivo.

**Verifica**: la funzione reale (non una ricostruzione a parte) testata con
`node --experimental-strip-types` contro l'API ufficiale USNO
(`aa.usno.navy.mil/api/rstt/oneday`) per Udine, 6 e 7 settembre 2026 —
sorgere/tramontare entro 1 minuto dal riferimento per entrambe le date
(00:16/17:12 e 01:33/17:51 calcolati contro 00:17/17:12 e 01:34/17:52
USNO). Verifica visiva con `next dev` + Chromium headless: il pannello
mostra correttamente "Sorge: 00:16" / "Tramonta: 17:12" per il 6 settembre
2026.

**UI** (`components/SoleLunaPanel.tsx`): nuova riga "Sorge"/"Tramonta"
sotto la riga esistente fase lunare/illuminazione, stesso stile
`font-mono text-xs` già usato per "illuminata". Nessuna modifica al resto
del pannello (Sole, verificato in una sessione precedente, invariato).

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.

### Emoji copertura cielo nel pannello Meteo homepage (06/09/2026)

L'utente ha chiesto di usare 4 emoji (☀️⛅🌤️🌦️) accanto alla descrizione
della copertura nuvolosa nel modulo Meteo di homepage (`MeteoOverview` in
`components/MeteoPanel.tsx`, la riga di sintesi per provincia).

**Il campo di partenza è testo libero, non un codice strutturato**: `cielo`
arriva da `CIELO_DESCRIZIONE` del bollettino XML OSMER ARPA FVG
(`ingestMeteo()` in `scripts/ingest-light.mjs`), una stringa italiana
libera, non un enum documentato. **Vocabolario verificato via WebFetch su
più bollettini reali** (30/08, 04/09, 06/09/2026, sia oggi che domani/
dopodomani per tutte e 4 le zone A5/A6/A7/A9 usate dal sito): negli unici
bollettini raggiungibili da questa sessione sono comparsi solo "sereno",
"poco nuvoloso" e "variabile" — un periodo di tempo stabile, non un
campione che copre l'intero vocabolario possibile.

**Funzione `iconaCielo()`** (nuova, in `components/MeteoPanel.tsx`, non
solo i tre valori osservati ma un riconoscimento per parola chiave
contenuta nel testo, case-insensitive — copre anche "nuvoloso"/"molto
nuvoloso"/"coperto"/"nubi sparse", terminologia standard dei bollettini
italiani mai vista nel campione raccolto ma prevedibile in un giorno di
tempo peggiore, per non lasciare il modulo senza icona al primo cielo
coperto mai osservato finora): 4 livelli sulle 4 emoji scelte dall'utente,
dal più sereno al più coperto — ☀️ sereno, 🌤️ poco nuvoloso, ⛅ variabile/
nuvoloso, 🌦️ molto nuvoloso/coperto. Un testo non riconosciuto non mostra
alcuna icona (`undefined`) invece di sceglierne una a caso — verificato
con uno script a sé (13 casi: i 3 valori reali osservati, varianti di
maiuscole/minuscole, i valori "standard" mai visti nel campione, e un
testo del tutto sconosciuto).

**UI**: l'emoji è un `<span aria-hidden="true">` a sé — decorativa, il
testo della descrizione resta la fonte primaria dell'informazione per chi
usa uno screen reader (stessa convenzione già in uso nel resto del sito
per icone accanto a un'etichetta testuale). Struttura flex a due livelli
per non rompere il fix responsive del 28/08/2026 su questa stessa riga
(vedi sopra, "Fix — riga Meteo per provincia non responsive su iPhone"):
l'emoji ha `flex-shrink-0` (mai troncata), solo lo `<span>` di testo dopo
di essa ha `min-w-0 truncate` — stessa lezione flessbox del progetto
applicata di nuovo, qui su un elemento annidato di un livello in più
rispetto a prima.

**Verifica visiva**: Supabase non è raggiungibile da questa sessione
(come sempre), quindi il pannello reale mostra solo "Caricamento
previsioni…" con `next dev`. Verificata la resa dell'icona accanto al
testo con una pagina di prova temporanea (dati finti, stessa identica
struttura JSX della riga reale, eliminata subito dopo lo screenshot,
mai parte della consegna) — icona e testo allineati correttamente, il
troncamento del testo lungo continua a funzionare, nessuna icona mostrata
per il caso "non riconosciuto".

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
**Non ancora vista dall'utente in produzione** — da confermare dopo il
redeploy, in particolare il giorno in cui il bollettino OSMER userà per
la prima volta un valore mai osservato nel campione di questa sessione
("nuvoloso"/"molto nuvoloso"/"coperto"/"nubi sparse").

## Notizie locali per provincia (05/09/2026)

Nuova sezione **"Notizie"** nel menu hamburger (`components/MenuHamburger.tsx`,
voce dopo "Meteo"), rotta `/notizie` (`app/notizie/page.tsx` →
`components/NotizieProvinciaPage.tsx`). **La homepage non è stata toccata**:
resta solo il pannello ANSA regionale (`components/NotiziePanel.tsx`), come
richiesto esplicitamente dall'utente — questa è una sezione aggiuntiva, non
una sostituzione.

**Perché una sezione separata dall'ANSA di homepage**: l'ANSA copre notizie
regionali/nazionali; qui l'obiettivo sono fonti iper-locali, una provincia
alla volta, aggregate senza filtro editoriale oltre a titolo/link/data (mai il
testo dell'articolo — stesso principio già seguito per `ingestNotizie()`,
per rispetto delle licenze "solo uso personale" tipiche degli RSS).

**Architettura** (`scripts/ingest-light.mjs`):

- `FONTI_NOTIZIE_TRIESTE`: array di fonti per Trieste, ciascuna
  `{ fonte, fonte_url, url }` (url = endpoint RSS).
- `PROVINCE_NOTIZIE`: array `{ slug, fonti }`, una voce per provincia attiva —
  per ora solo `trieste`. Aggiungere una provincia = aggiungere una voce qui,
  nessuna modifica strutturale.
- `ingestNotizieFonteRss(fonte)`: scarica e fa il parsing di un singolo feed
  RSS con `fast-xml-parser`, tagga ogni voce con la fonte di provenienza.
- `ingestNotizieFonteRainews(fonte)`: scraping cheerio dedicato per RaiNews
  TGR FVG (nessun feed RSS filtrato per tag disponibile — vedi sotto),
  selezionato quando la fonte ha `tipo: "rainews"`. Estrae titolo, link e
  data da `.launch-item` (`h3.launch-item__header a`,
  `.launch-item__time .time`); `parseDataRainews()` interpreta i due formati
  data italiani non-ISO usati dal sito.
- `ingestNotizieFonteTriestePrima(fonte)`: scraping cheerio dedicato per
  TriestePrima.it (nessun feed RSS individuato — vedi sotto), selezionato
  quando la fonte ha `tipo: "triesteprima"`. Estrae ogni voce da
  `article.c-story` (link e titolo da `a.o-link-text` — l'attributo
  `aria-label` come titolo, più pulito del testo dell'`<h2>` perché non
  duplica la categoria; l'ora da `.c-story__byline span`);
  `parseDataTriestePrima()` interpreta i tre formati orario non-ISO usati dal
  sito.
- `ingestNotizieProvincia(slug, fonti)`: lancia tutte le fonti di una
  provincia in parallelo (`Promise.allSettled`, un errore su una fonte non
  blocca le altre; per ogni fonte sceglie `ingestNotizieFonteRainews`,
  `ingestNotizieFonteTriestePrima` o `ingestNotizieFonteRss` in base a
  `fonte.tipo`), unisce e ordina per data decrescente, taglia a 30 voci,
  scrive lo snapshot `notizie-provincia:${slug}`.
- `lib/notizieProvincia.ts`: tipi condivisi (`NotiziaProvincia`,
  `SnapshotNotizieProvincia`) e `PROVINCE_NOTIZIE_ATTIVE` — lista esplicita
  (oggi `["trieste"]`), non derivata da `PROVINCE_LIST`, perché il rollout è
  volutamente parziale.
- `components/NotizieProvinciaPage.tsx`: pagina con tab per provincia
  (`PROVINCE_LIST`, stesso pattern accessibilità `aria-pressed` già usato
  altrove). Le province non ancora attive mostrano un messaggio "in arrivo"
  invece di un tab disabilitato, così il layout non cambia quando si
  aggiungono. Ogni notizia mostra titolo (link esterno), badge fonte e tempo
  relativo; in fondo un elenco "Fonti:" con link alle homepage delle fonti
  usate.

**Trieste — le 4 fonti richieste dall'utente, stato al 05/09/2026**:

1. **Trieste All News** (`triesteallnews.it`) — ✅ **integrata**. Feed RSS 2.0
   valido su `https://www.triesteallnews.it/feed/`, verificato e in
   ingestione.
2. **RaiNews TGR FVG** (pagina tag Trieste) — ✅ **integrata lo stesso giorno**
   (era bloccata sia dalla rete del sandbox sia dalla policy propria di
   WebFetch). Sbloccata grazie all'utente, che ha fornito dal proprio browser
   l'outerHTML reale della pagina di ricerca per tag "Trieste". Nessun feed
   RSS filtrato per tag esiste (solo `/tgr/fvg/rss/tutti`, non filtrato) —
   integrata via scraping HTML con cheerio (`ingestNotizieFonteRainews()`),
   selettori per classe (`.launch-item`, `h3.launch-item__header a`,
   `.launch-item__time .time`, stabili e semanticamente unici in questa
   pagina). Le date mostrate da RaiNews non sono ISO e usano due formati
   diversi in base all'età della notizia (`"04 settembre 20:40"` senza anno,
   `"03/09/2026"` senza ora) — gestiti da `parseDataRainews()` con un offset
   Italia/UTC approssimato per mese, sufficiente per l'ordinamento. Logica di
   estrazione e di parsing data verificata con uno script cheerio a parte
   contro un campione HTML ricostruito fedelmente sulla struttura osservata
   nell'outerHTML reale (stessi tag, stesse classi, stessi due formati
   data) — **non contro il file originale**, perché quel testo, incollato in
   una sessione precedente, non è sopravvissuto alla compattazione del
   contesto e non è stato salvato su disco in tempo. La prima ingestione
   reale su GitHub Actions resterà quindi la verifica definitiva; se la
   struttura HTTP grezza risultasse diversa da quella osservata nel browser,
   il fallback esistente ("array vuoto, non un errore" per fonte) evita che
   questo comprometta le altre fonti o la pagina.
3. **TriestePrima.it** — ✅ **integrata lo stesso giorno** (nessun feed RSS
   individuato nonostante diversi tentativi di percorsi standard). Sbloccata
   grazie all'utente, che ha fornito dal proprio browser l'outerHTML reale
   della pagina "Ultim'ora Trieste" (`/notizie/tutte/`) — integrata via
   scraping HTML con cheerio (`ingestNotizieFonteTriestePrima()`), selettori
   `article.c-story`, `a.o-link-text` (`href` + `aria-label` per il titolo),
   `.c-story__byline span` per l'ora. Tre formati orario osservati e gestiti
   da `parseDataTriestePrima()`: `"HH:MM"` per le notizie di oggi, `"gio,
   HH:MM"` / `"mer, HH:MM"` ecc. per notizie di giorni precedenti nella
   stessa settimana (giorno abbreviato italiano, calcolato contando
   all'indietro dal giorno corrente in Europe/Rome), e `"00:00"` per le voci
   sindacate `/partner/.../....feed` ("Notizie dalla giunta", comunicati
   della Regione) — incluse come una notizia qualunque, dato che il sito
   stesso le elenca nella stessa pagina "Ultim'ora": nessun filtro
   editoriale applicato, solo aggregazione di ciò che la fonte pubblica
   (se in futuro si preferisse escluderle, è sufficiente un controllo su
   `href.includes("/partner/")` in `ingestNotizieFonteTriestePrima()`).
   Logica di estrazione e di parsing data verificata con uno script cheerio
   a parte contro l'outerHTML reale incollato dall'utente (salvato subito su
   disco, lezione della sessione precedente con RaiNews). **Rischio non
   risolvibile da questa sessione**: un tentativo di WebFetch diretto sulla
   stessa pagina, fatto per capire se un fetch server-side (come quello di
   GitHub Actions) riesce dove WebFetch aveva già fallito in passato, ha
   restituito di nuovo "403 client error" — il sito ha protezioni anti-bot
   evidenti (rete Citynews, ad-tech pesante). Non è quindi garantito che il
   fetch reale su GitHub Actions abbia successo: se fallisse, il fallback
   esistente ("array vuoto, non un errore" per fonte) evita che questo
   comprometta le altre fonti o la pagina, ma la fonte resterebbe
   silenziosamente vuota finché non si trova un modo di aggirare il blocco
   (es. header diversi) — da monitorare al primo run reale.
4. **TriesteCafe.it** — ❌ **confermato nessun feed RSS** (verificata la
   `<head>` della pagina). Non essendoci un feed, servirebbe uno scraper
   dedicato: **per sbloccarla**, l'utente può fornire l'outerHTML della
   homepage o di una pagina categoria/elenco articoli.

Le altre 3 province (Udine, Gorizia, Pordenone) sono **volutamente rimandate**
("proseguiremo in un secondo momento", parola dell'utente) — nessuna fonte
ancora raccolta.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti. Verifica
visiva con `next dev` + Chromium headless: pagina `/notizie` (tab provincia,
stato di caricamento) e voce "Notizie" nel menu hamburger, entrambe
renderizzate correttamente (verifica fatta prima dell'aggiunta di RaiNews,
non ripetuta perché lo scraper aggiunge solo voci alla stessa lista, nessuna
modifica al componente di visualizzazione).

### Fix — titoli con entità HTML numeriche non decodificate (05/09/2026)

L'utente ha segnalato, con uno screenshot di produzione, titoli di Trieste
All News mostrati con codici letterali tipo `&#8216;`/`&#8217;` al posto
delle virgolette/apostrofo tipografici (`'`/`'`) — es. `Riccardi,
&#8216;1,5 milioni...&#8217;` invece di `Riccardi, '1,5 milioni...'`.

**Causa**: `testo()`/`decodeEntitaHtml()` (usate per ripulire i valori
letti da `fast-xml-parser`, che decodifica solo le 5 entità XML standard —
`&amp;` `&lt;` `&gt;` `&quot;` `&apos;` — non le entità HTML) gestivano
solo entità **nominate** (`&agrave;`, `&nbsp;`, ecc., per gli accenti
italiani), non le entità **numeriche** (`&#8216;` decimale, `&#x2019;`
esadecimale) che WordPress (piattaforma di Trieste All News) usa per le
virgolette tipografiche nei titoli RSS. Bug presente fin dall'introduzione
di `ingestNotizieFonteRss()`, mai notato prima perché ANSA (`ingestNotizie()`,
già in produzione, stessa funzione `testo()`) evidentemente non usa quelle
virgolette nei titoli osservati finora.

**Fix**: `decodeEntitaHtml()` ora decodifica anche le entità numeriche
(decimali ed esadecimali) via `String.fromCodePoint()`, prima di applicare
la tabella delle entità nominate — corregge il problema per **qualunque**
fonte che passi da `testo()`, non solo Trieste All News (RaiNews e
TriestePrima.it non erano affette, perché estraggono il testo via cheerio,
che decodifica le entità nativamente durante il parsing HTML).

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti. Verificato con uno script Node a sé contro i tre titoli esatti dello screenshot dell'utente (virgolette curve, apostrofo, trattino medio "–") — tutti decodificati correttamente.

### Fix — RaiNews TGR FVG assente dal flusso, terzo formato data mancante (05/09/2026)

L'utente ha segnalato che le notizie di RaiNews TGR FVG non comparivano
affatto nel flusso di `/notizie` in produzione (solo Trieste All News e
TriestePrima.it visibili). Diagnosi in due passi, entrambi con l'aiuto
dell'utente (questo sandbox non può raggiungere `rainews.it` in alcun
modo, né fetch diretto né WebFetch):

1. **Log dell'esecuzione GitHub Actions** (fornito dall'utente): nessuna
   riga `RaiNews TGR FVG non disponibile (HTTP ...)` — il fetch va a buon
   fine, esclusa quindi la causa "il sito blocca la richiesta" (a
   differenza del rischio, poi confermato via WebFetch, per
   TriestePrima.it).
2. **Outerhtml reale della pagina tag "Trieste"** (fornito di nuovo
   dall'utente, salvato su disco immediatamente questa volta): ha
   rivelato un **terzo formato data**, `"12:38"` — sola ora, senza alcuna
   data — usato per le notizie pubblicate **oggi**. La verifica iniziale
   di questa fonte (vedi sezione "RaiNews TGR FVG sbloccata" sopra) era
   stata fatta contro un campione ricostruito a memoria (l'outerHTML
   originale era andato perso in una compattazione del contesto prima di
   essere salvato), che copriva solo gli altri due formati (`"04
   settembre 20:40"` e `"03/09/2026"`) — mai un caso "oggi, sola ora".

**Causa**: `parseDataRainews()` non riconosceva il formato "sola ora" e
restituiva `null` per qualunque notizia pubblicata il giorno stesso —
scartata subito da `ingestNotizieFonteRainews()` (richiede `data`
valorizzata). Risultato: **tutte** le notizie più recenti di RaiNews
sparivano, lasciando solo quelle di ieri/più vecchie, a loro volta escluse
dal taglio a 30 voci per via delle altre due fonti più prolifiche/aggiornate
— da qui "zero notizie RaiNews visibili", esattamente il sintomo segnalato.

**Fix**: aggiunto il caso `"HH:MM"` a `parseDataRainews()`, stessa identica
gestione già introdotta lo stesso giorno per il formato analogo di
TriestePrima.it (`oggiEuropeRome()` per il giorno corrente in Europe/Rome,
offset `+02:00`/`+01:00` per mese). Verificato con uno script cheerio a
parte contro l'outerHTML reale (questa volta il file originale, non una
ricostruzione) — le 4 voci del campione, incluso il caso "oggi" prima
scartato, ora producono tutte una data valida.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.

### RaiNews — causa reale trovata e fonte riscritta da zero (06/09/2026)

Dopo il redeploy del fix sul formato data, l'utente ha confermato — con
nuovo screenshot e log GitHub Actions — che RaiNews TGR FVG continuava a
non comparire in `/notizie`. Diagnosi in tre passi, tutti con l'aiuto
dell'utente (nessuno di questi accertamenti era possibile da questa
sessione, che non raggiunge in alcun modo `rainews.it`):

1. **Log diagnostico temporaneo** aggiunto in `ingestNotizieProvincia()`
   (conteggio per fonte, non solo il totale aggregato dopo il taglio a
   30): ha mostrato `RaiNews TGR FVG=0`, **senza** alcun avviso di errore
   HTTP — quindi il fetch andava a buon fine, ma zero elementi venivano
   estratti.
2. **Sorgente HTML grezza** della pagina tag "Trieste" (richiesta con
   "Visualizza sorgente pagina"/Ctrl+U, non "Ispeziona" — la differenza è
   cruciale, vedi sotto) fornita dall'utente: ha rivelato che il
   `<main>` della pagina contiene **solo** un tag vuoto
   `<rainews-search domain="..." class="prefetch">`, nessun
   `.launch-item` né `<rainews-card>` popolato. **Causa reale**: la
   pagina che riceve un fetch senza esecuzione JavaScript è un guscio
   completamente vuoto — tutto l'elenco notizie viene costruito **dopo**
   dal JavaScript del sito, che verosimilmente chiama un'API interna e
   inietta il risultato nel DOM. La verifica del 05/09/2026 (basata
   sull'outerHTML copiato da DevTools → Ispeziona) aveva quindi
   verificato, senza saperlo, il DOM **dopo** l'esecuzione di quel
   JavaScript — non quello che riceve realmente un fetch Node su GitHub
   Actions. Nessun fix di parsing/selettori avrebbe mai potuto risolvere
   il problema: la fonte era semplicemente non scrapabile in quel modo.
3. **La chiamata di rete reale** dietro quella pagina, individuata
   dall'utente via DevTools → Rete → filtro Fetch/XHR → "Copia come
   cURL": `POST https://www.rainews.it/atomatic/news-search-service/api/v3/search`,
   un endpoint JSON di ricerca interna del sito con un corpo tipo
   `{"page":0,"pageSize":16,"filters":{"dominio":[...],"tag":["Trieste|Tag-..."]},"mode":"searchPlain"}`.
   Risposta verificata su JSON reale incollato dall'utente (non un
   riassunto): `hits[]` con `title`, `weblink` (relativo), `publication_date`
   già in ISO 8601 con offset esplicito (es. `"2026-09-05T10:38:00+0000"`).

**Riscrittura completa di `ingestNotizieFonteRainews()`**: non più
scraping HTML, ma una chiamata `POST` diretta a quell'endpoint JSON.
Vantaggio non banale rispetto allo scraping: essendo un'API pensata per
essere consumata da codice, non serve più alcun parsing di data
non-ISO — `publication_date` arriva già pronta (solo normalizzato
l'offset `+0000` → `+00:00` per sicurezza di parsing). Rimossi
`parseDataRainews()` e la tabella `MESI_ITA_NOTIZIE`, ormai inutili. La
richiesta non include i cookie di sessione/anti-bot osservati nel cURL
dell'utente (`_scor_uid`, e i due cookie Akamai `ak_bmsc`/`bm_sv`) — sono
probabilmente legati a fingerprinting generico del dominio, non a
un'autenticazione richiesta per questo endpoint specifico; se il fetch
reale da GitHub Actions dovesse comunque fallire per un blocco anti-bot,
lo si vedrà dal log (`RaiNews ... non disponibile (HTTP ...)`) e andrà
rivisto con header aggiuntivi.

Verificato con uno script Node a sé stante contro il JSON reale incollato
dall'utente: 3 notizie valide estratte correttamente (titolo, link
assoluto, data ISO con offset normalizzato), più 3 casi limite
(titolo/link/data mancanti) correttamente scartati.

Il log diagnostico per-fonte introdotto al passo 1 è stato **lasciato**
per un'altra esecuzione, così da confermare a colpo d'occhio che il
nuovo conteggio RaiNews sia maggiore di zero — da rimuovere una volta
arrivata quella conferma.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
**Non ancora confermato in produzione** — la vera verifica sarà il
prossimo log GitHub Actions.

## Notizie locali — Udine (06/09/2026)

Dopo Trieste, l'utente ha chiesto la seconda provincia con 5 fonti indicate esplicitamente: UdineToday.it, UDINE.news (udineoggi.news), Telefriuli.it (categoria "/cronaca/"), PrimaUdine.it (categoria "/category/in-evidenza") e di nuovo RaiNews TGR FVG (pagina tag Udine, URL fornito direttamente dall'utente con il tag già estratto: `Udine|Tag-104004c3-3848-4a0e-b70b-470105b903e9`).

**Verifica delle 5 fonti prima di scrivere codice**, stesso principio di sempre:

1. **UDINE.news** — ✅ feed RSS 2.0 standard verificato via WebFetch su `/feed/`, stesso formato data RFC 2822 già gestito da `ingestNotizieFonteRss()`.
2. **Telefriuli.it** — ✅ l'utente ha indicato solo la categoria "/cronaca/": verificato che esiste un feed dedicato (`/cronaca/feed/`), con contenuto diverso dal feed generale del sito (non solo un alias) — usato quello invece del feed sitewide.
3. **PrimaUdine.it** — ⚠️ l'utente ha indicato la categoria "/category/in-evidenza", ma il sito non pubblica un feed RSS per singola categoria: provati sia `/category/in-evidenza/feed/` (404) sia `?feed=rss2` (torna la pagina HTML, non un feed) — esiste solo un feed per l'intero sito (`/feed/`, verificato via WebFetch). **Usato il feed generale come approssimazione più ampia** della sola "in evidenza" — l'aggregatore mostrerà quindi tutte le notizie del sito, non solo quelle segnalate come in evidenza. Se si preferisce restare filtrati alla sola categoria, serve l'outerHTML reale della pagina categoria (WebFetch non è bloccato qui, ma riassume sempre in markdown e non basta per scrivere selettori cheerio di produzione).
4. **RaiNews TGR FVG** — ✅ stessa API di ricerca già integrata per Trieste il giorno prima (vedi sezione sopra), cambia solo il valore di `tagRainews` — l'utente ha fornito direttamente l'URL con il tag Udine già estratto, nessuna nuova verifica di formato necessaria (stesso endpoint, stessa struttura risposta).
5. **UdineToday.it** — ⚠️ **non verificabile direttamente**: stessa rete Citynews di TriestePrima.it (stesso tema, perfino lo stesso identico percorso URL "/notizie/tutte/"), bloccata sia dal fetch/curl diretto di questo sandbox sia da WebFetch stesso (403 client error) — esattamente come TriestePrima.it prima che l'utente fornisse l'outerHTML reale il 05/09/2026. **Scelta presa**: riusare gli stessi selettori già verificati su TriestePrima.it (`article.c-story`, `a.o-link-text` con `aria-label`, `.c-story__byline span`) generalizzando lo scraper dedicato (rinominato `ingestNotizieFonteCitynews`, con un nuovo campo `baseUrl` per ricostruire correttamente i link relativi per ciascun dominio) invece di lasciare la fonte completamente fuori — una scommessa ragionevole data l'identità di piattaforma, non una verifica vera e propria. **Se il primo run reale desse 0 elementi per UdineToday.it**, servirà l'outerHTML reale della pagina da questo dominio specifico (stesso identico metodo già usato con successo per TriestePrima.it) per confermare o correggere i selettori — nessun rischio per le altre fonti nel frattempo, stesso fallback "array vuoto, non un errore" già in uso per tutto il modulo Notizie.

**Implementazione**: `FONTI_NOTIZIE_UDINE` in `scripts/ingest-light.mjs`, aggiunta a `PROVINCE_NOTIZIE` accanto a Trieste; `PROVINCE_NOTIZIE_ATTIVE` in `lib/notizieProvincia.ts` estesa a `["trieste", "udine"]` — nessuna altra modifica necessaria alla UI (`NotizieProvinciaPage.tsx` era già generica sulle province attive/in arrivo, solo il commento in cima aggiornato). Generalizzazione della funzione ex-`ingestNotizieFonteTriestePrima()` (ora `ingestNotizieFonteCitynews()`, riusata da TriestePrima.it e UdineToday.it) verificata con uno script cheerio a sé stante contro un frammento HTML ricostruito sulla stessa identica struttura già confermata reale per TriestePrima.it, con due `baseUrl` diversi — link relativi ricostruiti correttamente per ciascun dominio, link già assoluti preservati senza doppio prefisso, articolo senza titolo/link scartato senza errori.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti. **Non ancora testato/confermato in produzione**: nessuna delle 5 fonti Udine ha mai girato su un'esecuzione reale — da verificare in particolare che UdineToday.it non risulti sistematicamente a 0 (unico vero rischio, vedi punto 5 sopra) e che la snapshot `notizie-provincia:udine` si popoli e compaia correttamente nella tab "Udine" di `/notizie`.

## Notizie locali — Gorizia (06/09/2026)

L'utente ha indicato 4 fonti: GORIZIA.news (goriziaoggi.news), Il Goriziano (ilgoriziano.it, categoria "/notizie/cronaca/"), La Gazzetta di Gorizia (lagazzettadigorizia.it) e di nuovo RaiNews TGR FVG (URL con il tag Gorizia già estratto dall'utente).

**Verifica prima di scrivere codice**: inizialmente solo 2 delle 4 fonti sono risultate verificabili da questa sessione; una terza è stata sbloccata più tardi lo stesso giorno grazie all'outerHTML fornito dall'utente.

1. **GORIZIA.news** — ✅ feed RSS 2.0 standard verificato via WebFetch su `/feed/`, stessa rete "oggi.news" già usata per UDINE.news.
2. **RaiNews TGR FVG** — ✅ stessa API già integrata per Trieste e Udine, solo `tagRainews` diverso.
3. **Il Goriziano** — ❌→✅ **inizialmente dominio del tutto irraggiungibile da questa sessione**, non solo per fetch/curl diretto ma anche per WebFetch stesso (timeout già sul recupero di `robots.txt`, verificato con un secondo tentativo per escludere un problema transitorio) — un blocco più severo del semplice "403" già visto per la rete Citynews (dove almeno WebFetch riusciva a raggiungere il dominio), più simile al blocco totale già visto per `comitati.fisi.org`/`gare.lnd.it`/`realtime.tplfvg.it`. **Sbloccata lo stesso giorno**: l'utente ha incollato l'outerHTML reale della pagina `/notizie/cronaca/` (salvato subito su disco), permettendo di scrivere uno scraper cheerio dedicato (`ingestNotizieFonteIlGoriziano`) senza bisogno di raggiungere il dominio da qui. Struttura: un articolo "in evidenza" (`article#copertina`, wrappato da un `<a>`) più una griglia di `article.col-12.col-md-4` (con l'`<a>` come figlio) — un solo selettore per il titolo (`header h2, header h3`) copre entrambi i casi. **Nessuna data/ora esplicita utilizzabile** vicino ai titoli in griglia (solo l'articolo in evidenza ne mostra una, e comunque solo il giorno) — usata quindi la data incorporata alla fine dello slug dell'URL (es. `-05-settembre-2026`, anche con giorno senza zero iniziale come `-5-settembre-2026`), con ora fissata a mezzogiorno Europe/Rome per mancanza di un dato più preciso. Verificato con uno script cheerio a sé contro l'outerHTML reale: 10/10 articoli estratti correttamente (titolo, link assoluto senza il doppio slash che il sito genera per l'articolo in evidenza, data), incluso il caso giorno singolo.
4. **La Gazzetta di Gorizia** — ❌→✅ stesso blocco totale de Il Goriziano prima dello sblocco. **Sbloccata anch'essa lo stesso giorno**, con un percorso più semplice: l'utente ha incollato direttamente l'XML grezzo restituito da `/feed/`, rivelando che è un feed RSS 2.0 WordPress standard (stesso formato di UDINE.news/GORIZIA.news, `pubDate` in RFC 2822, nessuno scraping necessario) — gestita da `ingestNotizieFonteRss()` come tutte le altre fonti RSS del progetto, nessun codice dedicato. Verificato con uno script a sé (fast-xml-parser contro l'XML reale, incluse le entità numeriche nel titolo del canale, già gestite da `decodeEntitaHtml()`).

**Tutte e 4 le fonti richieste dall'utente sono ora attive.**

**Implementazione**: `FONTI_NOTIZIE_GORIZIA` in `scripts/ingest-light.mjs` (4/4 fonti indicate), aggiunta a `PROVINCE_NOTIZIE`; `PROVINCE_NOTIZIE_ATTIVE` in `lib/notizieProvincia.ts` estesa a `["trieste", "udine", "gorizia"]`. Gorizia è la prima provincia di questo modulo ad arrivare a copertura completa delle fonti richieste, dopo un rollout parziale iniziale — stesso principio "attivare con le fonti pronte, aggiungere le altre quando sbloccate" già seguito per TriesteCafe.it (Trieste, ancora mancante) e PrimaUdine.it (Udine, approssimata al feed generale).

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti. **Non ancora testato/confermato in produzione**: da verificare che la snapshot `notizie-provincia:gorizia` si popoli con tutte e 4 le fonti (in particolare Il Goriziano, unica verificata solo su un campione HTML fornito dall'utente e non sulla risposta HTTP grezza di GitHub Actions) e compaia correttamente nella tab "Gorizia" di `/notizie`.

## Notizie locali — Pordenone (08/09/2026)

L'utente ha indicato 4 fonti: PordenoneToday.it (`/notizie/tutte/`), PordenoneOggi.it, RaiNews TGR FVG (URL con il tag Pordenone già estratto dall'utente) e Telefriuli (`/tag/pordenone/`, un tag stavolta, non una categoria come per Udine).

**Verifica prima di scrivere codice** — tutte e 4 risultate verificabili al primo giro, nessun blocco totale come capitato inizialmente per Il Goriziano/La Gazzetta di Gorizia:

1. **PordenoneOggi.it** — ✅ feed RSS 2.0 standard verificato via WebFetch su `/feed/` (canale "PORDENONEOGGI.IT") — stessa famiglia di siti "oggi" di UDINE.news/GORIZIA.news nello spirito, ma dominio proprio `.it` invece di `oggi.news`.
2. **RaiNews TGR FVG** — ✅ stessa API di ricerca già integrata per le altre 3 province, solo `tagRainews` diverso.
3. **Telefriuli** — ✅ l'utente ha indicato direttamente il tag "/tag/pordenone/" (per Udine era stata usata la categoria "/cronaca/") — verificato via WebFetch che esiste un feed RSS dedicato anche per il tag (`/tag/pordenone/feed/`, canale "pordenone - Telefriuli"), stessa convenzione URL WordPress (`/tag/<slug>/feed/`) già vista per le categorie. Non è annunciato con un `<link rel="alternate">` nella pagina HTML del tag, ma è comunque raggiungibile direttamente all'URL prevedibile.
4. **PordenoneToday.it** — ⚠️ **non verificabile direttamente**: stessa rete Citynews di TriestePrima.it/UdineToday.it (stesso tema, stesso percorso URL "/notizie/tutte/"), ma qui il blocco è più severo — timeout già sul recupero di `robots.txt` anche per WebFetch, non solo un 403 come per gli altri due domini Citynews del progetto. **Riusato lo stesso scraper generalizzato** `ingestNotizieFonteCitynews` (già verificato su outerHTML reale per TriestePrima.it, mai confermato per UdineToday.it) come scommessa ragionevole data l'identità di piattaforma — se il primo run reale desse 0 elementi, servirà l'outerHTML reale di questo dominio, stesso percorso di sblocco già riuscito 3 volte in questo progetto (TriestePrima.it, RaiNews, Il Goriziano).

**Implementazione**: `FONTI_NOTIZIE_PORDENONE` in `scripts/ingest-light.mjs` (4/4 fonti indicate al primo giro), aggiunta a `PROVINCE_NOTIZIE`; `PROVINCE_NOTIZIE_ATTIVE` in `lib/notizieProvincia.ts` estesa a `["trieste", "udine", "gorizia", "pordenone"]` — nessuna modifica al dispatcher (`ingestNotizieProvincia()`) o alla UI oltre al commento in cima a `NotizieProvinciaPage.tsx`, entrambi già generici sulle province attive. **Con Pordenone il rollout del modulo Notizie per provincia è completo su tutte e 4 le province del FVG.**

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti. **Non ancora testato/confermato in produzione**: nessuna delle 4 fonti Pordenone ha mai girato su un'esecuzione reale — da verificare in particolare che PordenoneToday.it non risulti sistematicamente a 0 (unico vero rischio, vedi punto 4 sopra) e che la snapshot `notizie-provincia:pordenone` si popoli e compaia correttamente nella tab "Pordenone" di `/notizie`.

## Google Analytics (05/09/2026)

L'utente ha chiesto di integrare Google Analytics (GA4), fornendo direttamente lo snippet standard di gtag.js con l'id misurazione `G-BJT393WSQT`.

Invece di incollare i due `<script>` così come forniti, usato il componente `next/script` (`app/layout.tsx`) — pattern raccomandato esplicitamente da Next.js per script di terze parti: `strategy="afterInteractive"` carica gtag.js dopo che la pagina è diventata interattiva, senza bloccare il rendering iniziale come farebbe un `<script>` semplice piazzato nel `<head>`, ma abbastanza presto da tracciare la navigazione fin dalla prima pagina vista. Stesso comportamento funzionale dello snippet originale (`window.dataLayer`, `gtag('js', ...)`, `gtag('config', ...)`), solo caricato nel modo idiomatico per Next.js App Router. Un solo punto (`GA_MEASUREMENT_ID` in cima a `app/layout.tsx`) da cambiare se l'id di misurazione cambiasse in futuro.

Applicato a livello di `RootLayout`, quindi attivo su ogni pagina del sito senza bisogno di ripeterlo altrove.

`npx tsc --noEmit` pulito. Verificato con `next dev`: la homepage risponde 200 e il markup restituito contiene il tag `<script>` verso `googletagmanager.com/gtag/js?id=G-BJT393WSQT` e la chiamata `gtag(...)` — **non verificabile da questa sessione che i dati arrivino davvero al pannello Google Analytics** (il dominio `googletagmanager.com`/`google-analytics.com` non è raggiungibile dalla rete di questo sandbox, e comunque servirebbe accesso al pannello GA dell'utente) — da confermare tu stesso, guardando i "Realtime" report in Google Analytics dopo aver visitato il sito in produzione.

## Manutenzione — il database Supabase aveva superato 1.5GB (06/09/2026)

L'utente ha segnalato che il database Supabase aveva superato 1,5GB dopo
sole due settimane di esecuzioni (progetto avviato il 22/08/2026,
workflow `ingest-light.yml` ogni 15 minuti). Investigato nel codice prima
di proporre qualunque azione — nessun accesso diretto a Supabase da questo
sandbox (rete non raggiunge Supabase, come documentato altrove in questo
file), quindi niente numeri esatti sulle dimensioni reali delle tabelle,
solo l'analisi del codice di ingestione.

**Causa individuata**: la tabella `history` (`supabase/schema.sql`),
pensata fin dall'inizio "per fasi successive, grafici/andamenti" ma **mai
letta da nessuna pagina del sito** (verificato con una ricerca nel
codice). `upsertSnapshot()` in `scripts/ingest-light.mjs` — chiamata da
circa 35 punti diversi, alcuni dentro cicli per provincia/competizione
(es. calcio su 9 competizioni × 2 stagioni, notizie/vento/pioggia/
temperatura/fiumi × 4 province) — vi scriveva incondizionatamente il
payload JSON **intero** ad ogni singola esecuzione, senza deduplicazione
né scadenza, anche per dati che cambiano raramente (orari farmacie, piste
ciclabili, classifiche calcio fuori giornata, viabilità). L'unica
eccezione già esistente era `sci:risultati` (26–27/08/2026, vedi sezione
Sci sopra), che scrive in history solo se qualcosa è davvero cambiato,
proprio per non "aggiungere una riga identica per mesi" — un pattern mai
generalizzato agli altri moduli.

**Deciso con l'utente**:
- **Dati già accumulati**: da cancellare lato Supabase tenendo solo gli
  ultimi 7 giorni (comando SQL fornito all'utente da eseguire nell'SQL
  Editor di Supabase — non eseguibile da questa sessione, nessun accesso
  diretto al database).
- **Andando avanti**: scrittura in `history` sospesa del tutto
  (`STORICO_ATTIVO = false` in `scripts/ingest-light.mjs`, vicino a
  `upsertSnapshot()`) finché non esisterà davvero una funzionalità che la
  legge. La tabella `snapshots` (letta dal sito) non è toccata in alcun
  modo — nessun impatto su nessuna pagina esistente. Un commento esteso
  nel codice spiega perché e cosa fare prima di riattivarla (generalizzare
  il controllo "scrivi solo se cambiato" e/o aggiungere una pulizia
  automatica delle righe vecchie, per non ripetere lo stesso problema).

`node --check scripts/ingest-light.mjs` pulito. **Da fare dall'utente,
fuori da questa sessione**: eseguire l'SQL di pulizia su Supabase (fornito
a parte) e verificare nella dashboard Supabase (Database → Table sizes)
che lo spazio sia stato effettivamente recuperato — non verificabile da
qui.

## Meteo — sezione "Oggi" e rilevamento AGGIORNAMENTO (09/09/2026)

L'utente ha segnalato che `meteo.fvg.it` mostra, sulla scheda "oggi dalle
08" della homepage OSMER, un testo con prefisso "AGGIORNAMENTO: ..." quando
il bollettino della mattina viene rivisto nel corso della giornata — e che
il sito non lo intercettava, chiedendo se si potesse aggiornare in
automatico.

**Diagnosi, verificata riga per riga prima di scrivere codice**: non era
un problema di frequenza di ingestione (già ogni 15 minuti) né di cache —
il bollettino XML che ingeriamo (`dev.meteo.fvg.it/xml/previsioni/PW*.xml`,
usato da `ingestMeteo()`) contiene **solo** le scadenze "DOMANI"/
"DOPODOMANI" più un testo di sintesi generale e una tendenza. Non esiste
nessun campo "OGGI" né alcun testo "AGGIORNAMENTO" in quella fonte — non
sarebbe mai stato possibile intercettarla, qualunque fosse la frequenza di
polling. La scheda "oggi" del sito pubblico è quindi un'altra fonte, non
lo stesso XML.

Verificato con WebFetch che `https://www.meteo.fvg.it/home.php` la
renderizza direttamente nell'HTML della pagina (non via JavaScript/API,
diversamente da RaiNews TGR FVG — vedi sezione Notizie sopra per quel
precedente), e confermato con l'outerHTML reale fornito dall'utente il
09/09/2026 (richiesto esplicitamente prima di scrivere il parser, stessa
disciplina già seguita per tutte le fonti scrapate del progetto).

**Implementazione**: nuova funzione `fetchMeteoOggi()` in
`scripts/ingest-light.mjs`, che scrapa `meteo.fvg.it/home.php` con
`cheerio` — stesso pattern già in uso per Citynews/Il Goriziano/eventi
turismofvg.it. Il blocco "oggi" viene individuato tramite
`img[alt="oggi"]` (non per posizione nel DOM del carosello, che in teoria
potrebbe cambiare), poi si estraggono giorno, emissione, testo libero
(con o senza prefisso "AGGIORNAMENTO:") e temperature min/max per
pianura/costa (stessa granularità delle fasce F3/F4 già usate per domani/
dopodomani — non un dato per singola città). Un dettaglio di markup da
tenere a mente: la colonna con l'immagine/tabella evoluzione ha anch'essa
una classe `small` (`.table-responsive.small`), quindi la ricerca del vero
`.small` con l'orario di emissione va scoperta dentro `.selectable` (la
colonna testuale), non nell'intero blocco `.item` — altrimenti si prende
per errore il testo della tabella oraria. Verificato con un test isolato
contro l'outerHTML reale fornito dall'utente prima di consegnare.

Il risultato viene inserito come prima voce dell'array `scadenze` già
esistente (`giorno: "OGGI"`), con un campo booleano `aggiornamento` in più
(true solo quando il testo comincia per "AGGIORNAMENTO:") — così il
frontend riusa la stessa struttura dati di domani/dopodomani senza una
seconda forma a parte. Se lo scraping HTML fallisse (rete, markup
cambiato), si perde solo la sezione "oggi": il resto del bollettino
(domani/dopodomani, invariato) non viene toccato.

**Frontend** (`components/MeteoPanel.tsx`): `MeteoDettaglio` (pagina di
dettaglio provincia) ora mostra anche la card "Oggi" fra le scadenze, con
un badge "🔄 Aggiornamento" quando presente; `MeteoOverview` (riepilogo
homepage, centrato su "domani" per provincia) mostra in più un box in
evidenza con il testo dell'aggiornamento quando ce n'è uno per la giornata
corrente. In entrambi i punti si mostra ora anche `regione_testo` per ogni
scadenza — campo già calcolato dall'XML da tempo ma mai renderizzato da
nessuna parte, se non per "oggi" sarebbe stata l'unica scadenza con un
testo visibile e le altre no.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Parsing verificato con un test isolato (script scratch, non nel
repository) contro l'outerHTML reale fornito dall'utente, sia sul blocco
"oggi" con AGGIORNAMENTO sia su un blocco normale senza — flag
`aggiornamento` corretto in entrambi i casi. **Non ancora verificato in
produzione**: nessuna esecuzione reale su GitHub Actions ha ancora girato
con questo codice — da confermare che il fetch di `meteo.fvg.it/home.php`
non venga bloccato da anti-bot (non ci sono segnali in tal senso, a
differenza di TriestePrima.it/UdineToday.it/PordenoneToday.it) e che la
card "Oggi"/il box aggiornamento compaiano correttamente sul sito dopo il
prossimo bollettino OSMER rivisto in giornata.

## Meteo — "Pazzi per il meteo Goriziano": Telegram + previsioni temporalesche (09/09/2026)

L'utente segue un canale Telegram di un meteorologo locale
(`https://t.me/pazziperilmeteo`) e ha chiesto due nuovi riquadri nella
vista "Tutta la regione" della pagina Meteo, subito sotto la riga
"Meteo · Le 4 province" / "Radar meteo" (come da screenshot fornito): uno
con gli aggiornamenti dal canale Telegram, uno con gli articoli
"Previsioni temporalesche" dal sito WordPress collegato
(`pazziperilmeteo.fvg.it`).

**Due fonti indipendenti, due nuove funzioni in `scripts/ingest-light.mjs`**:

- `ingestPazziTelegram()` — scrapa `https://t.me/s/pazziperilmeteo`,
  l'anteprima pubblica del canale (nessun login richiesto, stesso host che
  serve anche l'embed ufficiale dei canali Telegram). Ogni messaggio è un
  `div.tgme_widget_message[data-post]`; il testo sta in
  `.tgme_widget_message_text` (con i `<br>` convertiti in `\n` prima di
  estrarre, altrimenti cheerio le incolla), l'orario nell'attributo
  `datetime` di `<time>`. I messaggi solo-foto/video senza didascalia
  vengono scartati (nessun testo da mostrare). Salvato come
  `meteo:pazzi-telegram` → `{ fonte, fonte_url, messaggi: [{id, testo,
  data, link}] }`, massimo 8 messaggi.

  **Deviazione iniziale, poi sanata lo stesso giorno**: i selettori sopra
  erano stati scritti senza outerHTML reale fornito dall'utente (a
  differenza di tutte le altre fonti scrapate del sito) — WebFetch,
  interrogato esplicitamente, non era stato in grado di restituire
  classi/markup reali (solo una parafrasi del contenuto renderizzato), solo
  la struttura pubblica nota e stabile del widget `/s/` di Telegram.
  **L'utente ha fornito l'outerHTML reale della pagina lo stesso giorno**
  (vedi sezione dedicata sotto): i selettori sono risultati corretti così
  come scritti, nessuna modifica necessaria.

- `ingestPazziPrevisioni()` — legge il feed RSS
  `pazziperilmeteo.fvg.it/category/previsioni-temporalesche/feed/` (URL
  **senza anno**, verificato restituire lo stesso contenuto della variante
  con anno nel path — stessa scelta già fatta per `CALCIO_STAGIONI`, evita
  manutenzione annuale). Per ogni voce: titolo, link, data (`pubDate`,
  RFC 2822, direttamente parsabile), autore (`dc:creator`), ed estratto
  ripulito con la nuova funzione `pulisciEstrattoWordpress()` — rimuove il
  paragrafo automatico "L'articolo ... proviene da ..." che WordPress
  aggiunge in coda a ogni estratto RSS, poi ogni altro tag HTML residuo.
  Salvato come `meteo:pazzi-previsioni` → `{ fonte, fonte_url, items:
  [{titolo, link, data, autore, estratto}] }`, massime 5 voci.

  **Nota copyright**: il sito ha un avviso esplicito "Copyright © Pazzi
  per il meteo Goriziano" in fondo pagina. Per questo si usa solo
  `<description>` (l'estratto già troncato automaticamente da WordPress,
  terminante in "[...]"), mai `<content:encoded>` (l'articolo completo) —
  stessa cautela già applicata al modulo Notizie (titolo+link+data, mai il
  testo integrale).

**Frontend**: due nuovi componenti, `components/PazziTelegramPanel.tsx` e
`components/PazziPrevisioniPanel.tsx`, ricalcati esattamente sul pattern
già in uso in `NotiziePanel.tsx` (fetch dallo snapshot Supabase via
`useSelect().single()`, refresh ogni 5 minuti, stato
loading/ready/error, timestamp relativo "X min/h/g fa"). Aggiunti in
`components/MeteoPage.tsx` come due nuovi `Panel` nella vista "Tutta la
regione", posizionati subito dopo "Meteo · Le 4 province"/"Radar meteo" e
prima di "Bora · Vento e Pioggia"/"Sole e luna" — stessa posizione
richiesta dall'utente nello screenshot.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Logica di parsing (pulizia estratto WordPress, parsing RSS completo con
`fast-xml-parser`, parsing markup Telegram) verificata con un test
isolato (script scratch, non nel repository): estratto pulito
correttamente su un caso reale (entità HTML decodificate, paragrafo
boilerplate rimosso, marcatore "[...]" nativo di WordPress preservato),
RSS parsato correttamente su due voci di esempio, e markup Telegram
ricostruito (non ancora outerHTML reale a questo punto della sessione —
sanato subito dopo, vedi sotto) che estrae correttamente 2 messaggi su 3
scartando quello solo-foto. **Verificato anche visivamente** con
`next dev` + Chromium headless: screenshot della pagina `/meteo` conferma
che i due nuovi riquadri compaiono nella posizione corretta (riga 2, sotto
Meteo·4 province/Radar meteo) e non causano errori React — nessun dato
reale disponibile da questa sessione (rete Supabase non raggiungibile da
questo sandbox verso l'esterno per le chiamate di rendering client-side,
stesso limite noto già incontrato per altri pannelli), quindi entrambi
mostrano lo stato "Caricamento…" nello screenshot, atteso. **Non ancora
confermato in produzione**: nessuna esecuzione reale su GitHub Actions ha
ancora girato con questo codice.

### Follow-up, stessa giornata: link "Leggi su PMG" + verifica Telegram su outerHTML reale

Subito dopo la consegna sopra, l'utente ha chiesto due cose: (1) sotto
ogni previsione temporalesca, accanto all'autore, un link "Leggi la
previsione completa su PMG →" verso l'articolo originale sul sito; (2) ha
fornito l'outerHTML reale della pagina `https://t.me/s/pazziperilmeteo`
(l'intera anteprima del canale, oltre 15 messaggi), sbloccando la
verifica che era rimasta come deviazione dichiarata nella consegna
precedente.

**Link "PMG"** (`components/PazziPrevisioniPanel.tsx`): la riga
autore/data di ogni voce, prima un semplice `<div>` senza interattività
propria (il link al sito era solo sul titolo), è ora un flex
`justify-between` con autore+data a sinistra e il nuovo link a destra —
stesso URL già usato per il titolo (`v.link`, l'articolo specifico, non
solo la home del sito), con la stessa convenzione di accessibilità già in
uso ovunque nel sito per `target="_blank"` (span `sr-only` "(si apre in
una nuova scheda)"). "PMG" è l'abbreviazione del nome del sito/pagina
("Pazzi per il Meteo Goriziano"), come chiesto dall'utente.

**Verifica Telegram su outerHTML reale — nessun fix necessario**:
salvato subito su disco l'HTML fornito (stessa lezione operativa
consolidata da RaiNews/TriestePrima.it/Il Goriziano), poi rieseguita la
stessa identica logica di `ingestPazziTelegram()` (copiata in uno script
di test, non riscritta a mano) contro un estratto rappresentativo di
quell'HTML — un messaggio solo-foto senza testo (`data-post`
"pazziperilmeteo/6490"), un messaggio di solo testo con più `<br>`, un
messaggio con foto+testo insieme, e l'ultimo messaggio della pagina
(privo dell'attributo `data-view`, presente su tutti gli altri — un
dettaglio del markup reale che uno script scritto "a tavolino" difficilmente
avrebbe previsto). **I selettori scritti nella consegna precedente sono
risultati corretti così come erano** — nessuna riga di codice modificata
in `ingestPazziTelegram()`, solo il commento in cima alla sezione
aggiornato per riflettere che ora sono verificati contro l'outerHTML
reale, non più una scommessa sulla stabilità del widget pubblico
Telegram. Confermato anche il comportamento sui casi limite osservati nel
markup reale (messaggi solo-foto scartati correttamente, ordine
cronologico corretto).

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Layout del nuovo link verificato con `next dev` + Chromium headless
(pagina di prova temporanea con dati finti, stessa JSX del componente
reale, eliminata subito dopo lo screenshot insieme alla cache `.next` che
la conteneva — mai parte della consegna). **Non ancora confermato
dall'utente in produzione** per entrambe le modifiche.

### Fix reale — fallimento intermittente in produzione per un intoppo di rete (05/10/2026)

L'utente ha incollato un log reale di ingestion in cui entrambi i moduli
("meteo-pazzi-telegram" e "meteo-pazzi-previsioni") sono falliti con
`TypeError: fetch failed` — non nel recupero dei dati dalla fonte
esterna (andato a buon fine, come per gli altri ~45 moduli nella stessa
esecuzione), ma dentro `upsertSnapshot()`, al momento di scrivere il
risultato su Supabase.

**Causa**: il commento in cima a `scripts/ingest-light.mjs` dice che il
retry di rete (`fetchConRetry`, 3 tentativi con pausa crescente) è
"usato per tutte le chiamate di rete dello script" — non era vero.
`fetchConRetry` copre solo le richieste verso le fonti esterne;
`upsertSnapshot()`, usata da OGNI modulo per scrivere su Supabase,
chiamava il client del database una sola volta e si arrendeva al primo
errore di rete transitorio. Era l'unico punto di rete del progetto
senza alcuna tolleranza ai guasti — e per puro caso è toccato proprio a
questi due moduli (appena aggiunti, prima esecuzione reale) incontrare
quell'intoppo passeggero, non un problema nei dati che leggono.

**Fix**: estratta la logica di retry in `upsertConRetry()`, stesso
schema di `fetchConRetry` (3 tentativi, pausa crescente), e
`upsertSnapshot()` ora la usa per la scrittura su `snapshots`. L'upsert
è idempotente (stessa `id`), quindi ripetere la stessa scrittura in
caso di errore è sempre sicuro — nessun rischio di duplicati.
Beneficia automaticamente ogni modulo del progetto, non solo questi
due, visto che tutti passano per la stessa funzione.

**Verificato**: `node --check scripts/ingest-light.mjs` pulito. Non
possibile riprodurre l'errore di rete originale (era un intoppo
transitorio lato GitHub Actions/Supabase, non riproducibile a comando);
il fix rende il prossimo intoppo dello stesso tipo non fatale, senza
cambiare alcun comportamento quando la rete funziona normalmente.
**Da confermare dall'utente**: che la prossima esecuzione reale non
mostri più questi due moduli tra quelli falliti (né, auspicabilmente,
qualunque altro modulo che incontri lo stesso tipo di intoppo).

## Economia — prima sezione, disoccupazione trimestrale FVG (10/09/2026)

L'utente ha chiesto cosa si potrebbe implementare sul fronte economia,
riprendendo un punto lasciato in sospeso da un sondaggio precedente sulla
categoria "Economia e Finanze" del portale open data regionale
(`dati.friuliveneziagiulia.it`), risultata poco utile: quasi interamente
bilanci comunali/enti (`Rendiconto Entrate/Spese`) via BDAP, aggiornati
una volta l'anno, più un paio di dataset storici mai più aggiornati dal
2018.

**Approfondimento su tre alternative indicate dall'utente**: ISTAT,
Unioncamere/Infocamere ("Movimprese"), Camere di Commercio locali
(Venezia Giulia e Pordenone-Udine). Solo ISTAT ha prodotto una pista
concreta: una vera **API REST SDMX ufficiale**
(`esploradati.istat.it/SDMXWS/rest`, ~450 dataflow interrogabili).
Unioncamere ha un catalogo open data (DCAT/RDF) ma senza un dataset FVG
individuato in questo giro (navigabile solo via interfaccia web, non
leggibile bene da WebFetch — stesso problema già visto con le pagine
`/browse` del portale regionale). Le due Camere di Commercio locali sono
risultate solo pagine di rimando alle stesse fonti già valutate (ISTAT,
SISTAN, Unioncamere, Banca d'Italia, Eurostat), senza dataset propri.

**Verifica tecnica dell'API ISTAT** (stessa disciplina già usata per gli
altri moduli: mai scrivere il parsing da un riassunto, serve l'XML reale):
individuato il dataflow `IT1:151_914` "Tasso di disoccupazione" (DSD
`DCCV_TAXDISOCCU1`), dimensioni scoperte via l'endpoint
`/datastructure` (`FREQ.REF_AREA.DATA_TYPE.SEX.AGE.EDU_LEV_HIGHEST.CITIZENSHIP.DURATION_UNEMPLOYMENT`),
poi fatto riprodurre verbatim dal WebFetch l'XML SDMX-ML "GenericData"
di una query reale e salvato su disco, e solo a quel punto scritto/testato
il parsing con `fast-xml-parser` (stessa config di produzione) contro
quel campione — vedi commento esteso sopra `ingestEconomiaDisoccupazione()`
in `scripts/ingest-light.mjs` per i dettagli (incluso un dettaglio non
ovvio: in questo dataflow il Friuli Venezia Giulia è codificato `ITD4`,
non il più comune codice NUTS2 `ITH4`).

**Query di produzione**: serie "headline" (sesso totale, età 15-74,
tutti i livelli di istruzione/cittadinanza/durata), ultimi ~3 anni di
storico salvati nello snapshot invece del solo ultimo valore — cadenza
reale trimestrale con circa un trimestre di ritardo (ultimo dato
verificato il 10/09/2026: 1° trimestre 2026, 4,19%), troppo lenta perché
un singolo numero isolato sia leggibile senza confronto con i trimestri
precedenti.

**Frontend**: nuova sezione indipendente `/economia` (aggiunta al menu
hamburger, `MenuHamburger.tsx`) — a differenza delle altre sezioni
indipendenti del sito (dati ricchi, aggiornati spesso), qui c'è un solo
indicatore per ora: `EconomiaDisoccupazionePanel.tsx` mostra il valore
più recente, la variazione rispetto al trimestre precedente (colorata,
stessi token semantici `allerta-verde-ink`/`allerta-rossa-ink` già usati
per gli alert) e un mini-storico a barre degli ultimi 8 trimestri.
`EconomiaPage.tsx` segue lo stesso schema di Terremoti/Aviazione
(`TopHeader`/`Panel`/`Footer`), pensata per crescere con altri indicatori
(prezzi al consumo, PIL) se verranno verificati con la stessa disciplina
— **PIL e prezzi al consumo regionali ISTAT non sono ancora stati
verificati**: i dataflow trovati (`93_500` PIL, `167_744` NIC) sembrano
dataset "a edizione" che ISTAT sostituisce periodicamente con un nuovo
ID (dati fermi rispettivamente a fine 2023 e dicembre 2025 in questo
giro) — richiederebbe altro lavoro di ricognizione per trovare
l'edizione corrente, non fatto in questa consegna.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Layout verificato con `next dev` + Chromium headless (pagina di prova
temporanea con dati finti basati sui valori reali verificati, eliminata
subito dopo lo screenshot insieme alla cache `.next`), sia tema scuro
che chiaro. **Non ancora confermato dall'utente in produzione** — il
primo run reale da GitHub Actions (fetch dell'API ISTAT dal runner, mai
testato da lì) resta da verificare dopo il redeploy.

## Commercio — nuova sezione, Supermercati (10/09/2026)

L'utente ha chiesto una nuova sezione di menù "Commercio", con
"Supermercati" come prima categoria (altre attività commerciali in
futuro), organizzata "per provincia e poi per comuni" come le Farmacie
— e ha fornito direttamente 4 file JSON (uno per provincia: GO/PN/UD/TS,
306 punti vendita in totale alla prima consegna, poi 343 dopo
l'aggiornamento di Udine dell'11/09/2026, vedi sotto) compilati e
verificati a mano (Google Maps, siti ufficiali delle insegne).

**Natura del dato — diversa da quasi tutto il resto del sito**: non è
un dataset Socrata regionale né uno scraping, quindi non passa da
`ingestFarmacie()`/Supabase come Farmacie o Strutture ricettive. È un
dataset STATICO fornito dall'utente, importato direttamente nel bundle
(stesso pattern di `lib/aviostrutture.ts`): i 4 JSON vivono in
`lib/data/supermercati-<provincia>.json`, `lib/supermercati.ts` li
importa con `resolveJsonModule` (già attivo in `tsconfig.json`) e li
normalizza in un unico tipo `VoceSupermercato`. Aggiornamento solo
quando l'utente fornirà un nuovo file — nessun job in
`scripts/ingest-light.mjs`.

**Limiti del dato ricevuto, documentati non nascosti**: la prima
versione del file Udine (107 voci) aveva TUTTE `latitudine`/
`longitudine` null (l'utente stesso la descriveva come "prima
ricognizione strutturata" nel campo `scope` del JSON). L'11/09/2026
l'utente ha fornito la lista completa di Udine ("Ecco la lista completa
della provincia di Udine, aggiorna") — vedi sezione dedicata più sotto
per i dettagli dell'aggiornamento. Restano invece invariate, sulle
altre province, alcune voci sparse con `orari_non_verificati: true`
(Gorizia 6, Pordenone 31) — mostrato con una piccola nota "(orario non
confermato)" accanto all'orario invece di ometterlo o darlo per buono
senza avviso.

**Orari settimanali ricorrenti, non puntuali come le Farmacie**: il
dato è `{lunedi: [{apre,chiude}], ..., domenica: [...]}` (0, 1 o 2
fasce per giorno — alcuni punti vendita hanno pausa pranzo), non
date ISO di UN giorno specifico come le Farmacie. `statoAperturaSupermercato()`
in `lib/supermercati.ts` ricalcola quindi da zero (non riusa
`statoApertura()` delle Farmacie, la logica è diversa): giorno della
settimana derivato da `adessoEuropeRome()` (stessa funzione delle
Farmacie, riusata — fuso Europe/Rome esplicito), confronto stringhe
"HH:MM". Un giorno con array vuoto è "chiuso oggi" (non "sconosciuto"
come nelle Farmacie — lì significava "nessun dato per oggi ancora
ingerito", qui invece è un dato statico sempre completo). Gestiti anche
`apertura_24h` (sempre aperta) e `temporaneamente_chiuso` (mostrato
come badge dedicato "Chiuso temporaneamente" al posto del pallino
aperta/chiusa) — nessuno dei punti vendita ha `apertura_24h: true` nel
dato ricevuto, ma il campo è gestito per il futuro.

**Frontend**: hub `/commercio` (`CommercioPage.tsx`, stesso schema a
card di `/sport`) con una sola card "Supermercati" per ora, pronta a
crescere. Pagina `/supermercati` (`SupermercatiPage.tsx`) ricalca
`FarmaciePage.tsx` — tab provincia → tab comune → ricerca → elenco/mappa
— con l'aggiunta di un filtro per categoria (Supermercato/Ipermercato/
Discount, stesso schema dei filtri di `AviazionePage.tsx`). Mappa
(`SupermercatiMap.tsx`) copiata da `FarmacieMap.tsx`, stesso trattamento
dei marker mancanti. Voce "Commercio" aggiunta a `MenuHamburger.tsx`.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti
(quest'ultimo invariato — nessun ingest aggiunto). Layout verificato
con `next dev` + Chromium headless su Trieste (con coordinate, mappa
con marker) e Udine (senza coordinate, mappa vuota ma nessun errore),
tema scuro. **Non ancora confermato dall'utente in produzione.**

### Aggiornamento dato Udine (11/09/2026)

Il giorno dopo la consegna, l'utente ha fornito un nuovo file Udine più
completo ("Ecco la lista completa della provincia di Udine, aggiorna"),
sostituendo `lib/data/supermercati-udine.json`. Verificato con uno
script Python sul file reale prima di toccare codice o documentazione
(stessa disciplina usata per la consegna iniziale):

- Voci: 107 → **144** (Supermercato 93, Discount 44, Ipermercato 7),
  56 comuni (era 50).
- `scope` nel JSON non è più "prima ricognizione strutturata... catene
  ufficiali Despar, Lidl, Eurospin e ALDI" ma allineato alle altre 3
  province: "supermercati, ipermercati e discount della provincia di
  Udine; esclusi minimarket e botteghe".
- Coordinate: da TUTTE null a **129 su 144 valorizzate** — solo 15
  voci restano null (UD-005, UD-017, UD-023, UD-030, UD-039, UD-044,
  UD-049, UD-061, UD-064, UD-067, UD-068, UD-121, UD-127, UD-132,
  UD-133), ciascuna con `note_verifica` che segnala esplicitamente
  "Coordinate non risolte automaticamente." — non un'omissione, un
  limite dichiarato. La mappa di Udine ora mostra marker (verificato:
  129 elementi `.leaflet-interactive` renderizzati, esattamente 144-15).
- `orari_non_verificati: true` resta su **141 voci su 144** (quasi
  tutte, invariato rispetto al file precedente) — la nota "(orario non
  confermato)" in UI resta quindi necessaria.
- Nessuna voce `temporaneamente_chiuso` in questo file (il punto
  vendita di Trieste già segnalato come tale non è cambiato).

Nessuna modifica di schema, quindi nessuna modifica a
`lib/supermercati.ts`/`SupermercatiMap.tsx`/`SupermercatiPage.tsx` oltre
al commento di documentazione in testa a `lib/supermercati.ts`. `npx
tsc --noEmit` pulito, verifica visiva con `next dev` + Chromium
headless sul tab Udine di `/supermercati`. **Non ancora confermato
dall'utente in produzione.**

### Correzione dato Udine — voci ALDI (11/09/2026)

Stesso giorno, l'utente ha fornito un secondo file Udine ("il database
aggiornato e corretto"), con `schema_version` alzato a "1.1" e un nuovo
blocco `audit.record_esclusi` che documenta esplicitamente le rimozioni
(novità di formato rispetto al file precedente). Verificato anch'esso
con uno script Python di confronto record-per-record contro il file
sostituito, prima di toccare codice:

- Voci: 144 → **143** (Supermercato 93, Discount 43, Ipermercato 7).
- **5 voci ALDI rimosse** (UD-101 Tavagnacco, UD-102 Codroipo, UD-103
  Cervignano, UD-104 Cividale, UD-107 San Daniele): nessuna scheda
  puntuale o evidenza corrente trovata nelle fonti ufficiali ALDI,
  provenivano da un elenco manuale con indirizzo generico. Motivo
  riportato testualmente in `audit.record_esclusi` per ciascuna.
- **4 voci ALDI aggiunte**, verificate su fonte ufficiale diversa
  (pagine di lavoro `carriera.aldi.it`, che riportano indirizzo puntuale
  del punto vendita): UD-145 Bagnaria Arsa, UD-146 Martignacco, UD-147
  Reana del Rojale, UD-148 Udine Tricesimo. Nessuna delle 4 ha
  coordinate (non geocodificate) né orari settimanali pubblicati nella
  fonte usata — stesso trattamento delle altre voci senza coordinate:
  compaiono nell'elenco testuale, non sulla mappa.
- **3 voci ALDI esistenti corrette** (UD-100, UD-105, UD-106): indirizzo
  aggiornato sulla stessa fonte `carriera.aldi.it` più puntuale della
  pagina generica "punti vendita e orari" usata in precedenza. Le
  coordinate di queste 3, valorizzate nel file precedente, sono state
  azzerate a `null` nel nuovo file — la fonte più precisa sull'indirizzo
  non è (ancora) stata ri-geocodificata. Effetto pratico: questi 3
  punti vendita erano su mappa prima, ora non lo sono più (restano
  nell'elenco testuale). Non un errore di importazione da parte
  nostra: il file fornito ha propriamente `latitudine`/`longitudine`
  nulle per questi 3 id.
- Voci senza coordinate: 15 → **22** su 143 (le 15 precedenti, invariate,
  più le 3 corrette e le 4 nuove appena descritte).
- `orari_non_verificati: true`: **141 su 143** (sostanzialmente
  invariato).

I 3 campi nuovi del JSON (`esistenza_verificata`, `fonte_anagrafica_specifica`,
`stato_verifica`) non sono letti da `normalizza()` in `lib/supermercati.ts`
e ignorarli non causa errori (il file viene importato con un cast di
tipo, non validato campo per campo).

**Bug trovato in verifica visiva (non solo di dato)**: le 7 voci ALDI
toccate da questa correzione (le 3 corrette UD-100/105/106 e le 4 nuove
UD-145/146/147/148) hanno `orari` con **tutti e 7 i giorni a `null`**,
non `[]` — la fonte non pubblica affatto l'orario, non "chiuso ogni
giorno". Il codice esistente non prevedeva questo caso: `/supermercati`
(tab Udine) andava in crash con `TypeError: Cannot read properties of
null (reading 'length')` dentro `formattaFasceGiorno()`, che assumeva
sempre un array. Fix in `lib/supermercati.ts`:
  - `OrariSettimana`: ogni giorno è ora `FasciaOrariaSettimanale[] | null`
    (`null` = orario sconosciuto dalla fonte, `[]` = chiuso quel giorno,
    distinzione che prima non esisteva nel tipo).
  - `formattaFasceGiorno()` gestisce `null` restituendo "Orario non
    disponibile" invece di leggere `.length` su `null`.
  - `statoAperturaSupermercato()` restituisce `"sconosciuto"` (terzo
    stato già esistente in `StatoApertura`, condiviso con le farmacie)
    quando il giorno corrente è `null`, invece di trattarlo come
    "chiusa" — `StatoApertoBadge` già nasconde il pallino per questo
    stato, nessuna modifica UI necessaria.
  - `SupermercatiPage.tsx`/`SupermercatiMap.tsx` non toccati: chiamano
    già `formattaFasceGiorno(v.orari[giorno])` e `statoAperturaSupermercato(v, adesso)`,
    la correzione basta nella libreria condivisa.

`npx tsc --noEmit` pulito dopo il fix. Verificato con `next dev` +
Chromium headless: tab Udine di `/supermercati` non va più in errore
(prima crashava, screenshot dell'errore catturato durante la verifica),
elenco mostra "UDINE (143)", ALDI Bagnaria Arsa mostra "Orario non
disponibile" senza badge di stato, mappa con marker per le voci con
coordinate. **Non ancora confermato dall'utente in produzione.**

### Terza sostituzione dato Udine — verifica completa (13/09/2026)

Due giorni dopo, l'utente ha fornito un terzo file Udine ("i
supermercati della provincia di Udine, verificati"), questa volta con
una revisione molto più ampia delle due precedenti: 123 delle 143 voci
comuni ai due file risultano modificate. Stessa disciplina di verifica
delle volte precedenti — script Python di confronto record-per-record
prima di toccare qualunque file, poi controllo strutturale completo
(range di coordinate plausibile per il FVG, coerenza delle chiavi
`orari`, tipi booleani, id duplicati) prima di sostituire il JSON.

- Voci: 143 → **145** (Supermercato 92, Discount 46, Ipermercato 7).
- **1 voce rimossa**: UD-139 "Al Platano" — l'`audit.record_esclusi` del
  nuovo file la motiva così: "Attività verificata come pizzeria/bar, non
  come supermercato; record classificato erroneamente nella base
  originaria." Non un problema di indirizzo o esistenza, ma di
  categoria: non era un supermercato.
- **3 voci nuove**: ALDI Manzano, Eurospin San Giorgio di Nogaro,
  Eurospin San Giovanni al Natisone — tutte con coordinate e orario
  settimanale completo fin da subito.
- **Coordinate: da 22 voci null a ZERO** — tutte e 145 le voci hanno ora
  `latitudine`/`longitudine` valorizzate (comprese le 7 voci ALDI
  toccate dalla correzione dell'11/09, incluse le 3 che in quella
  versione le avevano perse). Tutte le coordinate ricadono in un range
  plausibile per il FVG (45.3–46.7 lat, 12.2–14.0 lon), controllato
  programmaticamente.
- **`orari_non_verificati: true`: da 141/143 a 19/145** — verifica
  sistematica degli orari settimanali per la quasi totalità dei punti
  vendita. Nessuna voce ha più `orari` con un giorno a `null` (il caso
  gestito dal fix di codice della sessione precedente, per ora inerte
  su questo file — il codice resta comunque pronto a gestirlo se
  ricomparisse in futuro o in un'altra provincia).
- **Decine di correzioni testuali** (insegna, nome, indirizzo, comune)
  su voci esistenti — es. UD-057 da "Interspar Udine Montalcini" a
  "Eurospar Udine Montalcini" (insegna errata), UD-001 da "Eurospar
  Aprilia Marittima" a "Despar Aprilia Marittima" (insegna errata),
  UD-142 indirizzo da "Via Spilimbergo, 46 - Passons" a "Via
  Spilimbergo ss 464" più nome comune standardizzato. Nessuna di queste
  modifiche richiede cambi di codice: sono valori di campi già letti
  da `normalizza()`.

Nessuna modifica di schema o di codice necessaria in questa sessione
(il fix per `orari` con giorni `null`, introdotto l'11/09/2026, resta
in `lib/supermercati.ts` e continua a coprire anche questo file, anche
se qui non serve). Solo sostituzione di
`lib/data/supermercati-udine.json` e aggiornamento del commento di
documentazione in testa a `lib/supermercati.ts` con lo storico
completo delle 3 sostituzioni. `npx tsc --noEmit` pulito. Verifica
visiva con `next dev` + Chromium headless: tab Udine di `/supermercati`
mostra "UDINE (145)" senza errori, le 3 voci nuove compaiono
nell'elenco, mappa più densa di marker (zero voci escluse per
coordinate mancanti). **Non ancora confermato dall'utente in
produzione.**

## Sanità — nuova voce di menù, Veterinari & Emergenze (11/09/2026)

L'utente ha chiesto una ristrutturazione del menù ad amburger: la voce
"Farmacie" (esistente dal 26/08/2026) diventa una card dentro una nuova
voce "Sanità", insieme a tre sezioni nuove — "Cliniche & centri medici",
"Veterinari & Emergenze", "Dentisti & Odontoiatri". Solo Veterinari ha
ricevuto dati reali in questa consegna (un file JSON per la provincia di
Trieste, 28 voci), Cliniche e Dentisti restano strutturalmente pronte ma
vuote ("in arrivo") in attesa di un dataset futuro.

**Menù**: `MenuHamburger.tsx`, voce "Farmacie" → "Sanità" (`/sanita`,
stessa posizione nell'elenco). L'hub `/farmacie` esistente resta
identico (nessuna modifica alle pagine `/farmacie-tutte`/
`/farmacie-di-turno`), solo raggiunto ora da `/sanita` invece che
direttamente dal menù — aggiunto un breadcrumb "← Sanità" in cima alla
pagina, stesso pattern già in uso per "← Commercio" su `/supermercati`.

**Hub `/sanita`** (`SanitaPage.tsx`): 4 card, stesso schema di
`CommercioPage.tsx`/`SportHubPage` — Farmacie (esistente), Cliniche &
centri medici (placeholder), Veterinari & Emergenze (nuovo, dati reali),
Dentisti & Odontoiatri (placeholder). I due placeholder condividono un
componente `SanitaInArrivoPage.tsx` (titolo passato come prop) invece di
due pagine quasi identiche — stesso principio già usato altrove nel
progetto per evitare duplicazione (es. `StrutturaTipoPage.tsx` per le 8
categorie di Strutture ricettive).

**Veterinari — stesso pattern di dato STATICO fornito dall'utente già
usato per Commercio/Supermercati** (`lib/veterinari.ts`): nessun
`ingestX()`/Supabase, un JSON per provincia (`lib/data/veterinari-
<provincia>.json`) importato via `resolveJsonModule`. Solo Trieste per
ora — `PROVINCE_VETERINARI_ATTIVE` elenca esplicitamente le province con
dati reali (stesso principio già usato per `PROVINCE_NOTIZIE_ATTIVE`),
le altre 3 mostrano un tab con etichetta "in arrivo" invece di un dato
inventato o un tab nascosto.

**Differenza importante rispetto a Supermercati — orari non sempre
completi**: 13 delle 28 voci hanno OGNI giorno dell'orario a `null` (non
un array vuoto) — significa "orario mai raccolto", non "chiuso quel
giorno". Trattato come terzo stato "sconosciuto" (nessun pallino
aperta/chiusa), stesso concetto già in uso per le Farmacie quando manca
il dato di oggi — qui la causa è diversa (dato statico mai raccolto, non
un'ingestione in ritardo) ma il trattamento UI è lo stesso: mai un
"chiusa" inventato quando in realtà non si sa.

**Il cuore della richiesta ("mettere in risalto le emergenze")**: ogni
voce ha un campo `gestione_emergenze`, un enum a 9 valori dichiarato dal
JSON stesso (`emergency_values`), dalla situazione peggiore ("non
dichiarata", 17 voci su 28 — la maggioranza) alla migliore ("pronto
soccorso 24h", 1 voce). `LIVELLO_EMERGENZA` in `lib/veterinari.ts`
assegna un rango (1 = più pronta) e uno stile a ciascun valore;
`vociEmergenza()` filtra le 6 voci con una vera capacità dichiarata
(pronto soccorso 24h/diurno, guardia medica veterinaria, reperibilità
telefonica, urgenze in orario, pronto intervento da confermare — 8 voci
nel campione Trieste) escludendo esplicitamente "non dichiarata"/
"nessuna dichiarata" (nessuna capacità) e "sanità pubblica veterinaria"
(servizio istituzionale su appuntamento, non un pronto soccorso).

**UI**: `VeterinariPage.tsx` mostra un riquadro "Emergenze" con bordo
rosso SEMPRE in cima alla pagina (sotto i tab provincia, sopra tab
comune/ricerca) — filtrato solo per provincia, non per comune/ricerca:
chi ha un'urgenza reale non deve prima azzerare un filtro per trovarlo.
Ogni voce nel riquadro mostra badge del livello (colori riusati dalla
palette allerte esistente — rosso per il 24h, arancione per diurno/
guardia medica, bordo per i livelli meno certi), il telefono emergenze
(o quello ordinario come ripiego) come link `tel:` grande e in evidenza,
l'eventuale nota "dichiarazione non verificata" quando
`emergenze_verificate` è `false` (22 voci su 28). Sotto, lo stesso
schema elenco/mappa di Supermercati (tab comune, ricerca, `Panel`
Elenco+Mappa) con un badge più piccolo dello stesso livello su ogni voce.
`VeterinariMap.tsx` (`lib/veterinari.ts` riusa `giornoSettimana()`/
`adessoEuropeRome()` già esportate da `lib/supermercati.ts`, nessuna
duplicazione) colora i marker in rosso per le strutture con capacità di
emergenza dichiarata, in teal per le altre — stesso principio "in
risalto" anche sulla mappa, non solo nell'elenco testuale.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti
(quest'ultimo invariato, nessun ingest aggiunto). Verifica visiva con
`next dev` + Chromium headless: hub `/sanita` (4 card), `/veterinari`
(riquadro Emergenze con le 8 voci nell'ordine atteso dal rango, tab
comune con i 3 comuni presenti — Trieste 26, Muggia 1, Duino-Aurisina
1 — mappa con 28 marker, tutte le voci hanno coordinate), `/cliniche`
(placeholder "in arrivo"), menù ad amburger con "Sanità" al posto di
"Farmacie". **Non ancora confermato dall'utente in produzione.**

### Estensione a Gorizia (13/09/2026)

L'utente ha fornito un JSON Veterinari per la provincia di Gorizia (16
voci), chiedendo di "compilare la pagina dedicata". Poiché
`VeterinariPage.tsx`/`VeterinariMap.tsx` erano già scritti in modo
generico per provincia (nessun riferimento hardcoded a Trieste),
l'estensione ha richiesto solo modifiche a `lib/veterinari.ts`: nuovo
import, una riga nell'oggetto `VETERINARI_PER_PROVINCIA`, "gorizia"
aggiunta a `PROVINCE_VETERINARI_ATTIVE`. Nessuna modifica ai componenti.

Verificato con script Python (stessa disciplina delle sessioni
Supermercati) prima di collegare il file, scoprendo 2 fragilità di
schema non presenti nel file Trieste:

- **`gestione_emergenze` con un vocabolario diverso**: il file Gorizia
  dichiara un proprio `emergency_values` con solo 6 valori (contro i 9
  di Trieste), incluso `urgenze_su_chiamata_da_confermare` — assente dal
  tipo `GestioneEmergenza` esistente. Usato da 2 voci (Ambulatorio
  Veterinario Boscato, Studio Veterinario Valenti). Prima del fix, la
  vecchia riga `gestioneEmergenze: r.gestione_emergenze as
  GestioneEmergenza` avrebbe prodotto un valore fuori dall'unione a
  runtime, e `LIVELLO_EMERGENZA[valore]` sarebbe risultato `undefined`
  — crash alla prima lettura di `.rango`/`.classeBadge` in
  `VeterinariPage.tsx`. **Fix**: nuova funzione
  `normalizzaGestioneEmergenza()` con una mappa esplicita
  stringa-grezza → valore canonico, che mappa il sinonimo di Gorizia su
  `pronto_intervento_da_confermare` (stesso significato: urgenza gestita
  solo su chiamata, da confermare telefonicamente) e fa ricadere
  qualunque valore non riconosciuto su `non_dichiarata` invece di
  propagarlo. Verificato visivamente: le 2 voci mostrano il badge
  "Pronto intervento (da confermare)" nel riquadro Emergenze, ordinate
  correttamente per rango.
- **2 voci senza le chiavi `latitudine`/`longitudine`** (Studio Associato
  Coz Daniele e Legisa Nadia, Ambulatorio Veterinario Rusin) — non
  valorizzate a `null`, proprio assenti dal JSON. `VeterinariMap.tsx`
  filtra i marker con `v.lat !== null && v.lon !== null`: senza
  correzione, `undefined !== null` è `true`, quindi queste 2 voci
  sarebbero passate il filtro e Leaflet avrebbe ricevuto `center:
  [undefined, undefined]` — stessa classe di crash già vista con
  `orari` nulli su Supermercati Udine (11/09/2026), stavolta su un
  campo diverso. **Fix**: `normalizza()` ora usa `r.latitudine ?? null`/
  `r.longitudine ?? null` invece di un passthrough diretto. Stessa
  coercizione applicata per coerenza anche a
  `emergenze_su_appuntamento`/`emergenze_solo_clienti` (2 voci diverse
  le omettono, Dott.ssa Ilaria Argentini escluse — questi 2 campi non
  sono ancora letti da alcun componente UI, quindi non causavano un
  crash, ma la correzione evita che lo facciano in futuro).

`npx tsc --noEmit` pulito dopo il fix. Verifica visiva con `next dev` +
Chromium headless: `/veterinari` tab "GORIZIA (16)" senza errori in
console, riquadro Emergenze con le 7 voci attese (1 pronto soccorso
24h, 4 reperibilità telefonica, 2 pronto intervento da confermare),
Ambulatorio Veterinario Boscato (uno dei 5 casi con `orari` interamente
`null`) mostra "Oggi: Orario non pubblicato · su appuntamento" senza
badge di stato apertura, le 2 voci senza coordinate compaiono
nell'elenco testuale ma non generano errori di mappa. **Non ancora
confermato dall'utente in produzione.**

### Correzione dato Gorizia (13/09/2026, stesso giorno)

L'utente ha fornito un secondo file Gorizia ("il database Gorizia
aggiornato") poche ore dopo il primo. Ancora 16 voci, ma non le stesse:
stessa disciplina di verifica delle altre sessioni — confronto
record-per-record per id, poi controllo strutturale completo — prima
di sostituire `lib/data/veterinari-gorizia.json`.

- **1 voce rimossa**: GO-VET-010 (Dott.ssa Barbara Borsetta) — motivata
  in un nuovo blocco `audit.record_esclusi` (`schema_version` alzato a
  "1.1", stesso pattern già visto sui file Supermercati Udine): "La
  professionista risulta oggi operativa in Via Cavour 94, Mortegliano
  (UD), fuori provincia." Non un errore di dato, un cambio di sede reale
  fuori dal perimetro geografico di questa pagina.
- **1 voce aggiunta**: GO-VET-017, Ambulatorio Veterinario Dott.ssa
  Alberta Bigot (Cormons) — orario non pubblicato (`orari` con tutti i
  giorni a `null`, già gestito dal codice esistente).
- **1 voce con identità corretta**: GO-VET-009, da "Studio Veterinario
  Del Medico, Borgia e Nano" a "Ambulatorio Veterinario Isontino" —
  stesso indirizzo (Via Bugatto, solo scritto per esteso), fonte ora la
  pagina ufficiale del Gruppo Animalia invece di una directory di
  settore; telefono, orari e gestione emergenze aggiornati di
  conseguenza (`gestione_emergenze` passa da "reperibilità telefonica"
  a "non dichiarata" sulla fonte più autorevole).
- **3 voci con orari/contatti meglio verificati**: GO-VET-006 (sito
  ufficiale aggiunto, `orari_verificati` da `false` a `true`),
  GO-VET-008 Boscato (orari da tutti `null` a parzialmente compilati),
  GO-VET-014 Puntin (telefono aggiunto, orari da tutti `null` a
  compilati, nota che segnala un conflitto sull'orario di chiusura del
  sabato tra due fonti, non risolto e dichiarato esplicitamente).
- Le altre 12 voci hanno ricevuto solo i 2 nuovi campi di metadato
  `esistenza_verificata`/`stato_verifica` (non letti dal codice, come
  già i campi analoghi introdotti sui file Supermercati).

**Nessuna nuova fragilità di schema**: gli stessi 2 casi di
lat/lon assenti (GO-VET-005, GO-VET-011) e lo stesso vocabolario
`gestione_emergenze` (incluso il sinonimo `urgenze_su_chiamata_da_confermare`)
restano identici alla versione precedente — già coperti dal fix della
sessione precedente, verificato con lo stesso script Python prima di
toccare il file. Nessuna modifica a `lib/veterinari.ts` oltre
all'aggiornamento del commento di documentazione in testa con lo
storico delle 2 versioni del file Gorizia.

`npx tsc --noEmit` pulito. Verifica visiva con `next dev` + Chromium
headless: `/veterinari` tab "GORIZIA (16)" senza errori in console,
"Ambulatorio Veterinario Isontino" e "Alberta Bigot" presenti in
elenco, "Barbara Borsetta" non più presente. **Non ancora confermato
dall'utente in produzione.**

### Estensione a Pordenone (13/09/2026, stesso giorno)

L'utente ha fornito un JSON Veterinari per la provincia di Pordenone
("Aggiungi i veterinari della provincia di Pordenone, risolveremo i
vari conflitti più avanti") — terza provincia dopo Trieste e Gorizia,
33 voci. Stesso pattern di estensione già usato per Gorizia: nuovo
`lib/data/veterinari-pordenone.json`, un nuovo import in
`lib/veterinari.ts`, una riga in `VETERINARI_PER_PROVINCIA` e
l'aggiunta di `"pordenone"` a `PROVINCE_VETERINARI_ATTIVE` — nessuna
modifica a `VeterinariPage.tsx`/`VeterinariMap.tsx`, già scritti in
modo generico rispetto alla provincia.

**Verifica prima di scrivere codice** (stessa disciplina Python già
seguita per Gorizia): 33 id univoci, nessun duplicato; 2 voci
(PN-VET-014, PN-VET-027) omettono `latitudine`/`longitudine` come già
visto a Gorizia — già gestito dalla coercizione `?? null` esistente in
`normalizza()`, nessuna modifica necessaria; 2 voci escluse in un
blocco `audit.record_esclusi` (stesso formato Udine/Gorizia): "ASFO -
Ambulatorio territoriale di Spilimbergo" (chiuso dal 01/01/2026,
prestazioni trasferite ad Aviano/Azzano Decimo/San Quirino) e
"Veterinary Treatment Facility - Base USAF Aviano" (struttura militare
ad accesso riservato, non un servizio pubblico) — entrambe
correttamente assenti dal file consegnato dall'utente, verificato con
uno script di confronto invece di limitarsi a fidarsi del blocco audit.

**Il vero punto di attenzione — vocabolario `gestione_emergenze`**: il
file Pordenone non dichiara affatto un proprio `emergency_values` (a
differenza di Trieste e Gorizia) e introduce 4 valori mai visti prima:
`urgenze_su_chiamata` (3 voci) e `reperibilita_fuori_orario` (3 voci),
tutte con un `orari_emergenze` che descrive una reperibilità telefonica
dedicata reale — mappate su `reperibilita_telefonica`;
`reperibilita_da_confermare` e `pronto_soccorso_h24_da_confermare` (1
voce ciascuno) mappate su `pronto_intervento_da_confermare`. Quest'ultimo
caso (PN-VET-025, Ambulatorio Veterinario Cortina Sonia) meritava un
controllo puntuale prima di decidere: nonostante il nome del valore
suggerisca un pronto soccorso H24, il record ha `emergenze_verificate:
false`, nessun `orari_emergenze` valorizzato e una nota che raccomanda
conferma telefonica — non fa quindi un'affermazione realmente più forte
del generico "da confermare", per cui non è stato introdotto un decimo
valore canonico solo per questo caso. Stessa scelta di fondo già presa
per il sinonimo di Gorizia: mappatura su un valore esistente in
`MAPPA_GESTIONE_EMERGENZA` invece di ampliare l'enum, coerente con la
richiesta esplicita dell'utente di rimandare la riconciliazione
completa del vocabolario ("risolveremo i vari conflitti più avanti").
Nessun record produce un valore non mappato: verificato con uno script
Python che confronta l'insieme dei valori usati nel file con le chiavi
di `MAPPA_GESTIONE_EMERGENZA` prima di consegnare, così da escludere in
anticipo un crash su `LIVELLO_EMERGENZA[valore].rango`.

Un campo nuovo, `apertura_24h`, compare nel file ma non viene letto: è
booleano `true` solo per PN-VET-001 (Clinica Veterinaria Serenissima),
che ha già `gestione_emergenze: "pronto_soccorso_24h"` — puro doppione
dell'informazione già rappresentata dall'enum, non introduce nulla di
nuovo. Altri campi di metadato mai visti prima
(`fonte_orari_controllo`, `livello_verifica_orari`, `stato_verifica`,
`esistenza_verificata`, `data_verifica`, `fonte_principale`,
`fonte_emergenze`, `fonte_orari`) non sono letti da alcun componente UI,
stessa scelta già fatta per campi analoghi introdotti sui file Gorizia.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Verifica visiva con `next dev` + Chromium headless: `/veterinari` tab
"PORDENONE (33)" senza errori in console né in pagina, riquadro
"Emergenze — Pordenone" con le etichette corrette per tutti i valori
(incluso "Pronto soccorso 24h" per la Clinica Serenissima e
"Reperibilità telefonica"/"Pronto intervento (da confermare)" per i 4
valori nuovi), "ASFO" e "Veterinary Treatment Facility" assenti
dall'elenco, le 2 voci senza coordinate non mandano in crash la mappa.
**Non ancora confermato dall'utente in produzione.**

### Correzione dato Pordenone, stesso giorno (13/09/2026)

L'utente ha fornito un secondo file Pordenone ("la provincia di
Pordenone completa e verificata") poche ore dopo il primo. Stessa
disciplina di verifica delle altre sessioni — confronto record-per-record
per id, poi controllo strutturale completo — prima di sostituire
`lib/data/veterinari-pordenone.json`: da 33 a 30 voci, tutte già
presenti (nessun id nuovo).

- **3 voci rimosse**, tutte motivate in `audit.record_esclusi`:
  Ambulatorio Veterinario Scomparcini Dott. Paolo (chiuso per
  pensionamento, dichiarato da più directory concordi), Ambulatorio
  Veterinario Califano Caterina (attività non confermata: una fonte la
  segnala chiusa, altre pubblicano orari fra loro incompatibili,
  l'iscrizione FNOVI della professionista non basta da sola a
  confermare che la sede sia ancora operativa) e Ambulatorio
  Veterinario Locatello Dott. Claudio (stesso problema: fonti in
  conflitto sugli orari, nessuna fonte ufficiale risolutiva).
- **2 voci con fonte orari migliorata** (Puiatti, Ros): solo i campi di
  metadato di provenienza (`fonte_orari`, `fonte_orari_controllo`,
  `note`, `stato_verifica`) aggiornati da "orari conflittuali" a "due
  fonti secondarie concordanti" — nessun orario/telefono/gestione
  emergenze effettivamente cambiato.

**Nessuna nuova fragilità di schema**: stesso key-union, stesso insieme
di valori `gestione_emergenze` (tutti già coperti da
`MAPPA_GESTIONE_EMERGENZA`), le stesse 2 voci senza lat/lon (PN-VET-014,
PN-VET-027) — nessuna modifica a `lib/veterinari.ts` oltre
all'aggiornamento del commento di documentazione in testa con lo
storico delle 2 versioni del file Pordenone.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Verifica visiva con `next dev` + Chromium headless: tab "PORDENONE
(30)" senza errori in console né in pagina, "Scomparcini"/"Califano"/
"Locatello" non più presenti in elenco, "Clinica Veterinaria
Serenissima" ancora presente con l'etichetta emergenze corretta.
**Non ancora confermato dall'utente in produzione.**

### Estensione a Udine (15/09/2026) — rollout completo, tutte e 4 le province

L'utente ha fornito il "database completo" dei veterinari per la
provincia di Udine — quarta e ultima provincia, 40 voci. Con questa
consegna `PROVINCE_VETERINARI_ATTIVE` include finalmente tutte e 4 le
province FVG. Stesso pattern di estensione già usato per Gorizia e
Pordenone: nuovo `lib/data/veterinari-udine.json`, import + riga in
`VETERINARI_PER_PROVINCIA` + `"udine"` aggiunta a
`PROVINCE_VETERINARI_ATTIVE` in `lib/veterinari.ts`.

**3 nuovi valori `gestione_emergenze`**, tutti mappati su valori
canonici esistenti in `MAPPA_GESTIONE_EMERGENZA`: "urgenze_durante_apertura"
è lo stesso concetto già canonico "Urgenze in orario di apertura"
(Trieste), solo un nome diverso nel file — sinonimo diretto.
"emergenze_07_23" (Animal Care S.r.l., emergenze dichiarate 07:00-23:00,
esplicitamente non H24) e "reperibilita_emergenze_h24" (AniCura Clinica
Veterinaria Gaspardis, reperibilità telefonica H24 verificata ma senza
presenza fisica continuativa del veterinario, a differenza di un vero
pronto soccorso) sono entrambe reperibilità telefoniche reali e
verificate, non un pronto soccorso fisico — mappate su "Reperibilità
telefonica" invece di aggiungere due nuovi valori canonici per una
differenza di grado (le ore esatte, incluso il caso H24) e non di
natura del servizio: il dettaglio resta comunque leggibile nel testo
libero mostrato sotto l'etichetta in pagina, quindi nessuna
informazione va persa.

**Scoperta più interessante di questa consegna — `audit.record_esclusi`
qui non significa sempre "struttura rimossa"**: delle 5 voci in audit,
3 sono esclusioni totali verificate assenti dall'elenco (Studio
Veterinario Silvana Lazzarin; 4 Talpes - Gemona e Tolmezzo, un pet
shop/toelettatura non una struttura sanitaria; Ca' Zampa Udine, chiusa
definitivamente). Le altre 2 voci ("Rita Duratti" e "Peresson, Isler,
Roppa, Crosere e Londero") sono invece **presenti** nell'elenco con
scheda completa (rispettivamente 1 e 5 strutture, per un totale di 6
voci) — l'audit in questi 2 casi documenta solo che la loro
dichiarazione di reperibilità/pronto soccorso non è stata considerata
abbastanza attendibile (fonti secondarie discordanti, nessuna conferma
ufficiale), non che l'attività sia stata rimossa: tutte e 6 le schede
hanno infatti `gestione_emergenze: "non_dichiarata"`, coerente con
l'esclusione della sola dichiarazione, non della struttura. Scoperto
confrontando ogni nome dell'audit contro l'intero elenco `records`
prima di assumere un'esclusione totale come nelle province precedenti
— nessuna modifica di codice necessaria, il campo `gestione_emergenze`
del JSON è già la fonte di verità, ma vale la pena tenerne conto per i
prossimi file.

3 voci (i servizi istituzionali ASUFC di sanità animale — Udine,
Palmanova, Gemona) hanno `orari` con ogni giorno a `null` — già
gestito dal codice esistente. Nessuna voce priva di lat/lon in questo
file, a differenza delle altre 3 province.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Verifica visiva con `next dev` + Chromium headless: tab "UDINE (40)"
senza errori in console né in pagina, "Lazzarin"/"4 Talpes"/"Ca' Zampa"
assenti dall'elenco, "Rita Duratti" presente (senza etichetta
emergenza), "AniCura Clinica Veterinaria Gaspardis" presente nel
riquadro Emergenze con l'etichetta "Reperibilità telefonica". **Non
ancora confermato dall'utente in produzione.**

## Sanità — Pronto Soccorso in tempo reale (16/09/2026)

L'utente ha chiesto una nuova pagina Sanità → Pronto Soccorso con,
per ogni sede (Cattinara, Burlo, Monfalcone, Gorizia, Udine, Palmanova,
Latisana, Tolmezzo, San Daniele, Pordenone, San Vito, ecc.): pazienti
in attesa, pazienti in trattamento, stato aggiornamento, indirizzo,
telefono, mappa e navigazione, definendola "probabilmente una delle
pagine con maggiore utilità reale del portale".

**Fonte**: il sistema ufficiale regionale esiste (`servizionline.sanita.fvg.it/psonline/`)
ma è una SPA JavaScript — l'HTML iniziale non contiene alcun dato,
irraggiungibile via WebFetch o dal sandbox (`ERR_TUNNEL_CONNECTION_FAILED`,
stesso blocco già visto per altre fonti live). Sbloccato dall'utente
stesso, che ha catturato via DevTools → Rete del proprio browser la
richiesta reale dietro la pagina: `GET https://servizionline.sanita.fvg.it/tempiAttesaService/tempiAttesaPs?datetime=<epoch_ms>`
— pubblica, senza autenticazione, `datetime` è solo un cache-buster.
Un secondo URL fornito dall'utente (`.../psonline/tempiAttesaStruttura/codice/tutti`)
risponde solo `"OK"` via GET (verosimilmente POST-only) e non è stato
usato: il primo endpoint contiene già tutto il necessario.

**Struttura del payload**: gerarchia `aziende → prontoSoccorsi →
dipartimenti`, appiattita in un unico array `dipartimenti` in
ingestione (il raggruppamento per azienda sanitaria non è utile
all'utente; la provincia — filtro già usato in tutto il sito — è
derivata dal campo `comune` con una tabella statica di 13 comuni noti).
17 sedi totali nella risposta reale. Ogni dipartimento ha `codiciColore`
(Rosso/Arancione/Azzurro/Verde/Bianco, ciascuno con pazienti in
attesa/in trattamento e tempo di attesa medio "HH:MM") — i colori
mostrati in pagina sono gli `rgb` esatti restituiti dalla fonte, non
un'approssimazione con i colori "allerta" già in uso altrove nel sito
(che ne ha solo 3-4, non 5).

**Telefono**: il campo `telefono` della fonte è sempre `null` (gap noto,
non un errore) — richiesto esplicitamente dall'utente come informazione
della pagina. Ricercati manualmente i numeri ufficiali (solo fonti
`asugi`/`asufc`/`asfo`/`burlo.sanita.fvg.it`, mai directory non
ufficiali), trovati 16 su 17; per l'unico mancante (punto di primo
soccorso stagionale di Grado) la pagina mostra "Telefono non
disponibile" invece di un numero indovinato o un campo vuoto senza
spiegazione.

**Mappa**: un solo colore marker fisso (nessun tentativo di
sintetizzare "quanto è affollato" in un colore/livello — il dettaglio
per codice triage resta nel popup, coerente col principio del progetto
di non interpretare il dato oltre quanto dichiarato dalla fonte), raggio
che varia leggermente col totale pazienti solo come indizio visivo.

**Implementazione**: `lib/prontosoccorso.ts` (tipi, mappa
comune→provincia, tabella statica telefoni, helper di formattazione),
`ingestProntoSoccorso()` aggiunta a `scripts/ingest-light.mjs`
(snapshot Supabase `pronto-soccorso`), `ProntoSoccorsoMap.tsx`,
`ProntoSoccorsoPage.tsx` (filtro provincia che parte da "Tutte le sedi",
ricerca per nome/comune, elenco con riquadro colori per triage +
mappa), pagina `/pronto-soccorso`, nuova voce in cima all'hub Sanità
(prima di Farmacie, per la rilevanza che le ha attribuito l'utente).

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Verificata a parte (script Node standalone contro un campione reale
salvato, senza toccare Supabase) la logica di trasformazione: 17
dipartimenti, 0 id duplicati, 0 sedi senza provincia derivabile, 1 sola
sede senza telefono (Grado, come atteso), tutti i valori `mediaAttesa`
nel formato `HH:MM`, nessuna discrepanza tra somma per colore e totale
dipartimento. Verifica visiva con `next dev` + Chromium headless:
`/sanita` e `/pronto-soccorso` rispondono 200, la card "Pronto Soccorso"
compare nell'hub, nessun errore in pagina/console (solo i fallimenti di
rete attesi verso Supabase e le tile OpenStreetMap, bloccate da questo
sandbox). **A differenza delle altre fonti live del sito, l'intera
pipeline (ingestione reale + pagina con dati reali) non ha mai potuto
essere eseguita da questa sessione contro l'endpoint vero: nessun run
GitHub Actions l'ha ancora toccata, e Supabase non è raggiungibile da
qui per vedere la pagina con dati veri.** Da confermare con priorità dopo
il primo deploy: che `ingestProntoSoccorso()` giri senza errori nel log
GitHub Actions e che la pagina mostri dati coerenti con quanto visibile
sul sito ufficiale. **Non ancora confermato dall'utente in produzione.**

## Viabilità — Confini (16/09/2026)

L'utente ha caricato un secondo pacchetto di partenza generato con
ChatGPT (`FVG_Monitor_Confini_v3.zip`), per `Viabilità → Confini`:
schema SQLite in 3 stadi (fonti grezze → normalizzatore eventi →
aggregatore per valico), CSV anagrafico di 15 valichi/direttrici (11
Italia-Slovenia, 4 Italia-Austria) e tre script Python
(`update_border_sources.py`, `normalize_traffic.py`,
`aggregate_crossings.py`).

**Verificato prima di implementare — e ridimensionato di conseguenza**:
a differenza di Neve & Impianti, qui NESSUNA delle fonti quantitative
indicate nel pacchetto si è rivelata utilizzabile da questa sessione:
Promet.si (Slovenia, la fonte migliore secondo il pacchetto stesso) è
una SPA JavaScript lato pubblico e il suo endpoint B2B richiede un
token che non è stato fornito (il pacchetto lo dichiara esso stesso);
ASFINAG (Austria) ha risposto 403 a questa sessione; ANAS (Italia,
strade statali) ha risposto 429/robots bloccato. Nessun endpoint CCISS
concreto era indicato nel pacchetto. Gli script Python forniti NON sono
stati eseguiti né portati in JavaScript — dipendono tutti da fonti non
verificabili da qui, stessa disciplina già applicata al pacchetto Neve
& Impianti.

**Un'eccezione reale**: per i 2 valichi autostradali (Tarvisio
Autostrada/A23 verso l'Austria, Sant'Andrea/Vrtojba sulla A34 verso la
Slovenia) il sito ingerisce già un feed reale (InfoViaggiando/
Autostrade Alto Adriatico, `ingestViabilita()`, esistente da prima di
questa sessione) — questi 2 valichi mostrano quindi eventi reali,
filtrati per codice autostrada, riusando l'ingestione esistente senza
aggiungerne una nuova.

**Scope di questa consegna**: solo l'anagrafica dei 15 valichi (comune,
strada, tipologia, note) più gli eventi reali già disponibili per i 2
valichi autostradali. Per gli altri 13, un'indicazione onesta che
nessuna fonte live è verificabile da qui, invece di un dato inventato
o silenziosamente assente. Nessuna tabella traffico/contatori/webcam/
stato controlli di frontiera — il pacchetto stesso avvisa di tenere lo
stato controlli separato dal traffico e di non dedurlo da una coda; qui
non c'è nemmeno una coda misurata per la maggior parte dei valichi,
quindi a maggior ragione nessuna implementazione.

**Implementazione**: `lib/confini.ts` (anagrafica statica dei 15
valichi, con il commento esteso che spiega la verifica fatta),
`components/ConfiniSection.tsx` (griglia di card, legge lo snapshot
`viabilita:autostrade` già esistente e filtra per i 2 codici
autostrada), sezione "Confini" aggiunta in fondo a `ViabilitaPage.tsx`.
Nessuna modifica a `scripts/ingest-light.mjs` — nessuna nuova
ingestione, nessun nuovo rischio di rete introdotto.

`npx tsc --noEmit` pulito. Verifica visiva con `next dev` + Chromium
headless: `/viabilita` risponde 200, tutti e 15 i valichi compaiono
(incl. i nomi ai due estremi della lista, Fernetti e Monte Croce
Carnico), nessun errore in pagina/console. **Non ancora confermato
dall'utente in produzione.**

## Viabilità — Confini, sblocco Promet.si (16/09/2026)

Subito dopo la consegna precedente l'utente ha chiesto di "sbloccare le
fonti mancanti". Promet.si è risultato irraggiungibile via WebFetch/curl
diretto da questa sessione (stesso limite di rete già visto altrove), ma
la sua pagina pubblica funziona normalmente in un browser reale — stessa
situazione già affrontata per Pronto Soccorso in una sessione precedente.
L'utente ha quindi catturato dal proprio browser (Chrome DevTools) un
file HAR completo della pagina "potovalni časi" di Promet.si e lo ha
caricato in sessione.

**Reverse engineering (senza alcuna libreria protobuf/MVT aggiunta)**: la
mappa di Promet.si carica "vector tile" (formato Mapbox Vector Tile,
un wrapper protobuf) da vari endpoint. Un endpoint POST (`/dc/agg`)
richiede un cookie `DARS_WAF` (probabile protezione anti-bot) ed è
comunque risultato irrilevante: copre solo 10 direttrici nazionali fisse
centrate su Lubiana, nessuna delle nostre. Analizzando sistematicamente
gli altri endpoint visti nell'HAR è stato trovato quello utile: GET
`coreTileVector{1,2,3}/tiles/prometsi_sl_SI/google4mb/{z}/{x}/{y}` — la
tile z=7 x=68 y=45 contiene un livello `mejniprehodi` (anagrafica valichi
sloveni) e due livelli `dogodki_clustered`/`dogodki_nonclustered` con
eventi di traffico reali (`Cesta`, `IsZastoj`, `QueueLength`,
`DelaySeconds`, `IsRoadClosed`, `isMejniPrehod`, `Title`/`Description`).
Il formato protobuf/MVT è stato decodificato a mano da zero (varint,
zigzag, campi length-delimited) e verificato contro i dati reali
catturati prima di scrivere qualunque codice per il sito — stessa
disciplina di sempre. Un bug reale è stato trovato in questa fase: i
campi logicamente booleani/numerici (`IsZastoj`, `QueueLength`, ecc.)
sono codificati come STRINGHE letterali (`"True"`/`"False"`, `"0"`), non
come booleani/interi nativi — un `Boolean("False")` ingenuo in
JavaScript avrebbe dato `true` per qualunque evento. Corretto con un
parsing esplicito, verificato di nuovo contro i dati reali dopo la
correzione.

**Autenticazione**: tutte le 52 richieste GET a `coreTileVector*`
nell'HAR (stesse 4 tile ripetute più volte, polling periodico del
browser) usano solo `User-Agent` + `Referer`, nessun cookie, e ricevono
sempre HTTP 200 — a differenza di `/dc/agg`. **Non è stato possibile
testare la richiesta direttamente da questa sandbox** (promet.si non
raggiungibile da qui): la conferma che funzioni davvero arriverà solo
dai log della prossima esecuzione GitHub Actions.

**Copertura**: solo 4 dei nostri 11 valichi Italia-Slovenia sono coperti
dalla tile catturata — Fernetti (A3), Rabuiese/Škofije (H5),
Sant'Andrea/Vrtojba (H4), Pesek/Kozina (G1-7, dedotto dall'anagrafica ma
mai osservato in un evento reale nel campione, da riverificare). Le
altre due tile "vuote" catturate nello stesso HAR (68/44, 69/44) non
contenevano nessun valico nostro; la quarta (69/45) copre l'area
Slovenia-Croazia, irrilevante. Gli altri 7 valichi verso la Slovenia
(Basovizza, Lazzaretto, Casa Rossa, Stupizza, Uccea, Predil, Fusine) non
sono coperti — servirebbe una nuova cattura HAR con la mappa centrata più
a nord (Tarvisio/Bovec/Nova Gorica). I 4 valichi Italia-Austria restano
interamente scoperti (serve ASFINAG o ANAS, non ancora sbloccati).

**Implementazione**: `ingestConfiniPrometsi()` in
`scripts/ingest-light.mjs` (decoder MVT/protobuf minimale scritto a
mano, fetch della tile 7/68/45, estrazione eventi per i 4 valichi,
snapshot `confini-prometsi`, stesso pattern "mantieni l'ultimo dato
valido e marca stale" già usato per Neve & Impianti in caso di
fallimento). `lib/confini.ts`: nuovo campo `codiceStradaPromet` per
valico, valorizzato solo per i 4 confermati; commento in cima
aggiornato. `components/ConfiniSection.tsx`: ogni card mostra ora, dove
disponibile, una sezione "Lato italiano" (invariata) e una sezione "Lato
sloveno" separata (nuova) — sono fonti e lati diversi, non lo stesso
dato, quindi non uniti in un'unica lista.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Decoder JS riverificato contro gli stessi dati reali già usati per il
decoder Python di analisi (output identico). Verifica visiva con
`next dev` + Chromium headless: `/viabilita` risponde 200, tutte le
card mostrano le nuove sezioni "Lato italiano"/"Lato sloveno" dove
previsto, nessun errore in pagina/console (i "Caricamento…" visti nel
test sono attesi: Supabase non è raggiungibile da questa sandbox, non
un errore del codice). **Non ancora confermato dall'utente in
produzione — in particolare, non ancora confermato che il fetch della
tile Promet.si funzioni davvero da GitHub Actions.**

## Turismo — Neve & Impianti (16/09/2026)

L'utente ha fornito un pacchetto di partenza (`FVG_Monitor_Neve_Impianti_v2.zip`)
generato con ChatGPT: schema SQLite, CSV anagrafica dei 7 poli sciistici,
un JSON "import-friendly", uno script Python `update_ski_data.py` e note
sulle route TurismoFVG verificate (`FONTI_E_ROUTE.md`), con l'architettura
suggerita `cron → update_ski_data.py → JSON → API → frontend` e la
richiesta esplicita: se la fonte non risponde, non cancellare mai
l'ultimo dato valido, mantenerlo marcato `stale: true`.

**Verificato con WebFetch prima di usare il pacchetto così com'era**
(disciplina di questo progetto: mai fidarsi di una fonte/architettura
proposta da un altro strumento senza controllo diretto): le route
`https://www.turismofvg.it/montagna/infoneve?day=today&hub=<hub>&type=<n>`
sono reali e pubbliche — confermata la striscia riepilogativa descritta
nel pacchetto ("Tarvisio meteo 19,7°C neve in pista --- Orari impianti
aperti 0/10 piste aperte 0% tappeti aperti 0/3 Strutture 0/5 Fondo
0/7", stessa forma per tutti e 7 i poli), oltre al dettaglio piste/
impianti per singolo polo (nomi, lunghezze, dislivelli, quote di
partenza/arrivo, portata oraria).

**Due bug reali trovati nello script Python fornito e NON usati per
questo motivo** (riscritta la logica da zero in JavaScript dentro
`scripts/ingest-light.mjs`, stesso stile del resto del progetto —
vedi il commento esteso lì per il dettaglio):

1. Lo script cercava la prima occorrenza del nome del polo in tutto il
   testo della pagina — ma quel nome compare anche nel menù di
   navigazione, PRIMA della striscia dati vera. Risultato verificato
   eseguendo la funzione reale contro il testo reale della pagina:
   **ogni singolo polo restituiva sempre gli identici valori di "Forni
   di Sopra"** (il primo della lista), senza alcun errore visibile —
   avrebbe pubblicato lo stesso identico stato per tutti e 7 i
   comprensori. Corretto ancorando la ricerca a `"<nome> meteo"`
   (stringa che compare solo nel blocco dati reale).
2. Anche con l'ancora corretta, delimitare il blocco a un numero fisso
   di caratteri lasciava trapelare campi del polo successivo quando un
   campo mancava nel proprio blocco (es. nessun orario pubblicato →
   temperatura/orario finivano per leggere quelli del polo successivo,
   verificato su Sauris/Sella Nevea). Corretto delimitando ogni blocco
   fino alla prossima occorrenza di `" meteo"` invece che a un numero
   fisso di caratteri.

**Corretto anche un piccolo errore nei dati anagrafici statici**:
Sappada/Forni Avoltri era indicato con 9 impianti nel pacchetto, ma la
striscia live della fonte mostra un totale di 8 (`impianti aperti
0/8`, verificato più volte) — corretto a 8 in `lib/neveImpianti.ts`.

**Architettura**: NON adottata la pipeline Python/SQLite/JSON-file
suggerita dal pacchetto — portata invece nella stessa pipeline già in
uso per tutte le altre sezioni live del sito (Node, `scripts/ingest-light.mjs`
su GitHub Actions ogni 15 minuti, snapshot Supabase), per coerenza
architetturale e per non introdurre un secondo sistema di
hosting/scheduling. Il comportamento "non cancellare mai l'ultimo dato
valido, marcare `stale: true`" richiesto dall'utente **è stato
implementato correttamente**: `ingestNeveImpianti()` legge prima lo
snapshot precedente e fa un fetch indipendente per ciascun polo — un
polo il cui fetch fallisce mantiene i propri ultimi valori validi
(marcati `stale`), gli altri 6 poli continuano ad aggiornarsi
normalmente nella stessa esecuzione.

**Cosa NON è stato implementato in questa prima consegna** (per
restare a ciò che è stato verificato con dati reali, stessa disciplina
di sempre): il dettaglio per singolo impianto/pista (tabelle `lifts`/
`pistes` dello schema SQLite del pacchetto) — la pagina mostra solo il
livello "scheda per comprensorio" (stesso livello dell'esempio
`Zoncolan · Neve 85–140 cm · 9/11 impianti · 18/23 piste · 3°C` del
pacchetto, con UNA differenza: la fonte dà "piste aperte" solo in
percentuale, non come conteggio X/Y — mostrato quindi come percentuale,
non inventato un conteggio assente dalla fonte). Nessuna mappa: i 7
poli sono destinazioni note, non indirizzi da geolocalizzare — pagina
ufficiale + webcam per ciascuno, stesso principio già seguito per le
Strutture ricettive.

**Implementazione**: `lib/neveImpianti.ts` (anagrafica statica dei 7
poli + tipi dati live + helper di formattazione), `ingestNeveImpianti()`
in `scripts/ingest-light.mjs` (nuovo job in `main()`, snapshot Supabase
`neve-impianti`, un fetch indipendente per polo con retry), pagina
`NeveImpiantiPage.tsx` (una card per polo: stato, temperatura, neve,
impianti/tappeti/strutture/fondo aperti, orari, link pagina ufficiale
e webcam, indicazione dato obsoleto se `stale`), route
`/neve-impianti`, nuova card "Neve & Impianti" nell'hub Turismo
(messa per prima).

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Estrazione dati verificata contro il testo reale della pagina (salvato
da una chiamata WebFetch reale) con uno script Node a sé — confermato
che ciascuno dei 7 poli restituisce i propri valori corretti, non più
quelli del polo sbagliato. Verifica visiva con `next dev` + Chromium
headless: `/turismo` e `/neve-impianti` rispondono 200, la card "Neve &
Impianti" compare nell'hub, nessun errore in pagina/console. **Come per
Pronto Soccorso, l'ingestione reale non ha mai girato contro Supabase
da questa sessione** (nessun run GitHub Actions l'ha ancora toccata) —
e siamo fuori stagione (16/09/2026): tutti i valori live mostreranno
0/impianti chiusi finché la stagione non riapre, comportamento atteso
e non un bug. **Non ancora confermato dall'utente in produzione.**

## Fix — Isontina, comuni multi-zona persi silenziosamente (18/09/2026)

**Segnalato dall'utente** con un pacchetto "correzione multizona" generato
con ChatGPT (`FVG_Monitor_Rifiuti_Isontina_v4_multizone.zip`) — stessa
architettura a schema Supabase/script separato già vista per i pacchetti
precedenti (Isontina v3, GEA v1) e **mai adottata**, stesso principio di
sempre: il progetto resta su `ingest-light.mjs` + `snapshots`. Lo spunto
tecnico sulla regex, però, era fondato — verificato in modo indipendente
con WebFetch reale su più comuni prima di scrivere qualunque fix, non
preso per buono dal pacchetto (che tra l'altro sbagliava lui stesso: dà
per certe solo 3 zone per Monfalcone — Nord/Ovest/Sud — mentre la verifica
reale ne mostra 4, inclusa Est).

**Bug reale confermato**: `rifiutiParseIndirizzi()` estraeva l'area da
ogni opzione dell'`<select name="indirizzo">` con la regex
`/Area\s+([A-Za-z0-9]+)\s*$/i` — una sola parola dopo "Area". Funzionava
per i comuni con codice a lettera (Gorizia "...Area B", Ronchi dei
Legionari "...Area C", Cormons "...Area D" — tutti verificati via
WebFetch, nessun problema) ma falliva in silenzio (nessun errore, solo
`area: null` per ogni indirizzo) sui comuni dove l'etichetta ripete il
nome del comune prima della zona: **Monfalcone** ("...Area Monfalcone
Nord/Est/Sud/Ovest", 4 zone) e **Grado** ("...Area Grado Fossalon
Boscat"/"...Area Grado Cavarera", 2 zone) — entrambi confermati con
WebFetch reale sulla pagina comunale. Con `area: null` ovunque, il
raggruppamento in `rifiutiFetchComune()` collassava tutti gli indirizzi
sotto la stessa chiave e teneva solo il PRIMO indirizzo trovato in tutto
il comune come rappresentante — Monfalcone e Grado mostravano quindi una
sola area invece delle 4/2 reali, senza che nulla nei log segnalasse il
problema.

**Fix**: la regex ora cattura tutto il resto dell'etichetta dopo "Area"
(non solo una parola), e una nuova `rifiutiNormalizzaAreaLabel()` toglie
l'eventuale ripetizione del nome del comune davanti alla zona (per
restare coerenti con lo stile "Nord"/"Sud" già usato per Tolmezzo/
AET2000 invece di mostrare "Area Monfalcone Nord" in un selettore che ha
già "Monfalcone" scelto come comune) — le zone diventano quindi "Nord",
"Est", "Sud", "Ovest" per Monfalcone e "Fossalon Boscat", "Cavarera" per
Grado. Stesso trattamento applicato a `rifiutiParseAreaDaIntestazione()`
(usata solo per i comuni a area unica, meno a rischio ma corretta per
coerenza). I codici a lettera corti (1-3 caratteri) restano in
maiuscolo come prima.

**Verifica**: `npx tsc --noEmit` + `node --check` puliti. Test offline
dedicato (funzioni estratte via script, eseguite con cheerio contro
fixture HTML costruite dalle etichette reali riportate da WebFetch per
Gorizia/Ronchi dei Legionari/Cormons/Monfalcone/Grado/Sagrado) — 8
asserzioni, tutte passate, incluse quelle che confermano che il
raggruppamento ora produce 4 aree per Monfalcone e 2 per Grado invece di
1. **Non ricontrollati con HTML reale gli altri ~22 comuni** di questo
modulo (solo un campione di 6 è stato verificato in questa sessione via
WebFetch) — se emergessero altri comuni con lo stesso pattern "Area
NomeComune Zona", il fix li gestisce già correttamente dato che è
generico, non serve altro intervento. **Duino Aurisina**, controllato di
passaggio, non usa affatto un calendario porta a porta con indirizzi ma
"cassonetti di prossimità" (bidoni di zona, non porta a porta) — fuori
dal problema di questa sessione, nessuna modifica fatta, solo annotato
qui per chi riprenderà il modulo in futuro. **Non confermato in
produzione**: nessun run GitHub Actions reale ha ancora toccato questo
fix.

## Ambiente → Servizi → Rifiuti, terzo gestore GEA (18/09/2026, stesso giorno)

Continuazione, nella stessa giornata, del lavoro Rifiuti descritto nelle
due sezioni sotto: l'utente ha caricato 3 PDF reali (calendari 2026 di
GEA, gestore della provincia di Pordenone) richiesti in una sessione
precedente — Calendario Aviano (24 pagine), Calendario Pordenone
(28 pagine, il più complesso: 6 zone) e Calendario Ecocentro Mobile
(8 zone a rotazione per rifiuti pericolosi, servizio diverso dal porta a
porta, non incorporato in questa v1).

**Fonte fondamentalmente diversa dagli altri due gestori**: GEA pubblica
il calendario come PDF annuale con badge grafici colorati/con lettera,
non come HTML rifetchabile ad ogni run — non è realisticamente possibile
scrivere un parser che "legge" il PDF ogni volta come per Isontina/AET2000.
Prima di scrivere qualunque codice, la scelta tra tre opzioni (regola
settimanale approssimata / dati esatti giorno per giorno / solo Aviano
per ora) è stata posta esplicitamente all'utente, che ha scelto **"Dati
esatti giorno per giorno"** — trascrizione letterale del PDF reale,
accettando il costo di ri-trascrizione manuale ad ogni nuovo calendario
annuale.

**Metodo di trascrizione**: dato il volume (12-13 mesi × fino a 6 zone
per Pordenone) e la posta in gioco, la trascrizione pagina-per-pagina è
stata delegata a sub-agent dedicati (uno per Aviano, due per Pordenone
gennaio-giugno/luglio-gennaio 2027), ciascuno con la mappatura esatta
badge/lettera → tipo di rifiuto, le regole di esclusione (codice "SR"
sfalci e ramaglie, a adesione volontaria; icona blu "a onda" per il
cartone delle attività commerciali, servizio separato), le regole per i
marcatori di eccezione del PDF (cerchio rosso con "!" = raccolta
modificata, il giorno disegnato è quello effettivo; cerchio rosso
crociato = raccolta annullata, nessun giorno sostitutivo inventato), lo
schema JSON di output, e l'istruzione esplicita di segnalare con una
nota i giorni letti con incertezza invece di indovinare in silenzio.
**Verifica incrociata**: prima di assemblare i dati, ho controllato
personalmente un'immagine reale del calendario (gennaio 2026 di
Pordenone) contro l'output dei sub-agent giorno per giorno — tutte le
letture (incluse le eccezioni con marcatore "!" e la cancellazione
completa del 1° gennaio, festivo) corrispondono. Le note di incertezza
raccolte dai sub-agent sono elencate per intero nel commento sopra
`RIFIUTI_COMUNI_GEA` in `scripts/ingest-light.mjs` — nessuna scartata.

**Dato incorporato come statico** (non un fetch ad ogni run): stesso
principio già usato per `lib/aviostrutture.ts` ("dati quasi statici"),
ma qui `rifiutiIngestGea()` resta dentro `ingestRifiuti()` e restituisce
l'array direttamente, così lo snapshot "rifiuti" resta un'unica
scrittura condivisa fra i tre gestori. Periodo coperto: Aviano
gennaio-dicembre 2026 (12 mesi, tutto il PDF); Pordenone gennaio
2026-gennaio 2027 (13 mesi — il PDF include un tredicesimo mese "bonus",
utile per non restare scoperti a inizio 2027 in attesa del prossimo
calendario). **Da ri-trascrivere a mano quando GEA pubblica il PDF
dell'anno successivo** — nessun meccanismo automatico.

**Tipi di rifiuto**: Aviano usa tutti e 5 i tipi (icone su badge:
umido/organic, carta/paper, plastica/plastic_metals, secco/residual,
vetro/glass — porta a porta anche per il vetro, come A&T 2000). Pordenone
usa solo 3 lettere nel calendario porta a porta (S→residual, C→paper,
P→plastic_metals): umido e vetro lì sono raccolta stradale a tessera
magnetica, non nel calendario, quindi i comuni di Pordenone non hanno mai
i tipi "organic"/"glass" — `campane_vetro` resta `[]` per entrambi (per
Pordenone perché le posizioni dei cassonetti a tessera non sono note,
fuori scope; per Aviano perché il vetro è già porta a porta).

**Scope ridotto rispetto a GEA nel suo complesso**: coerente con la
disciplina già seguita per A&T 2000, la v1 include SOLO i due comuni di
cui si è vista la fonte reale (Aviano e Pordenone) — GEA serve una
ventina di comuni della provincia in totale, gli altri restano fuori
finché non arriva il loro PDF reale. `PROVINCE_RIFIUTI_ATTIVE` include
ora anche `"pordenone"`. Pordenone stesso (il comune) ha 6 zone (Blu,
Gialla, Rossa, Marrone, Verde Nord, Verde Sud) — stesso selettore "Area"
già usato per Tolmezzo Nord/Sud, nessuna modifica UI necessaria.

**Verificato**: `npx tsc --noEmit` e `node --check scripts/ingest-light.mjs`
puliti; verifica visiva con Playwright + risposta Supabase mockata (dati
GEA reali incorporati, stub minimi per Isontina/AET2000) — tab Pordenone
con Aviano (2 zone) e Pordenone (6 zone, inclusa l'alternanza quindicinale
del secco su Verde Nord/Sud visibile nelle prossime raccolte), nessuna
regressione su Udine/Gorizia. **Non confermato dall'utente in produzione**:
nessun run GitHub Actions reale ha ancora toccato questo codice (è dato
statico, quindi non c'è comunque nulla da "fetchare" — ma lo snapshot va
comunque rigenerato da un run reale per arrivare in produzione).

## Ambiente → Servizi → Rifiuti, secondo gestore A&T 2000 (18/09/2026, stesso giorno)

Continuazione, nella stessa giornata, del lavoro Rifiuti descritto nella
sezione sotto: l'utente ha incollato direttamente in chat l'HTML reale
(view-source) richiesto in precedenza — la pagina modalita-di-raccolta/
di San Daniele del Friuli (comune a area unica), la pagina
modalita-di-raccolta/ di Tolmezzo (che mostra la vera struttura a due
calendari separati, Zona Nord e Zona Sud, sulla stessa pagina) e due
copie quasi identiche di una pagina centro-di-raccolta/ di Tolmezzo.

**Parser scritto e verificato offline** (stesso metodo già usato per
Isontina: funzioni estratte dal file reale via script, eseguite con
cheerio contro fixture HTML costruite dall'incolla dell'utente, asserzioni
sui risultati attesi — non solo lette a occhio):
- `table.calendar-table` con celle `td.text-center` → `div.giorno`
  (quelle con classe aggiuntiva `not_current_month`, giorni del mese
  prima/dopo mostrati per riempire la griglia, vengono scartate per non
  costruire date inesistenti tipo "31 settembre") → zero o più bottoni
  dentro `.raccolto`, ciascuno con `<img alt="umido|plastica|vetro|
  secco|carta">` — l'attributo `alt` basta da solo per il tipo di
  rifiuto (5 valori fissi verificati nell'HTML reale), senza dover
  leggere colori o testo. Ogni bottone ha anche un modal con un secondo
  `<img>` dello stesso `alt`: il selettore scende fino a `.raccolto
  button .rifiuto.icon img` apposta per non contarlo due volte;
- l'intestazione `<h3>` di ogni blocco calendario (sempre il fratello
  immediatamente precedente della sua `table.calendar-table`) contiene
  "Mese AAAA" e, quando il comune ha più calendari sulla stessa pagina
  (finora solo Tolmezzo), un prefisso "NomeComune - Zona X |". **Invece
  di hardcodare "Tolmezzo" e Nord/Sud**, il parser estrae ogni
  `table.calendar-table` della pagina come blocco a sé e legge "Zona X"
  dalla sua intestazione quando presente (null altrimenti) — funziona
  automaticamente anche per un futuro comune con 3+ zone, senza
  modifiche al codice;
- navigazione mese `?month=X&year=Y` sulla stessa URL, dedotta dallo
  script inline della pagina stessa (`fetch(url + "?month="+...)`) — non
  da una richiesta di rete reale (questa sandbox non raggiunge
  aet2000.it, stesso limite già noto), quindi non confermata al 100% ma
  con lo stesso fallback stale/cache di Isontina se si rivelasse
  sbagliata su GitHub Actions;
- pagina centro-di-raccolta/: indirizzo da `.row.indirizzo p.blockquote`;
  orari da due elenchi `<ul class="opening-list">` (Invernale/Estivo,
  individuati da `.period-title`), con le date di validità di ciascuna
  stagione lette da `#opening-notes li` e anteposte al relativo elenco
  orari; materiali accettati dall'accordion "Rifiuti conferibili" (due
  `<ul>`: generali e, quando presente un secondo elenco dopo "Solo
  utenze domestiche:", riservati alle utenze domestiche, marcati con un
  suffisso). A differenza di Isontina, AET2000 non ha una sezione
  "Campane del vetro" separata: il vetro è raccolto porta a porta come
  gli altri tipi (compare quindi nel calendario), quindi
  `campane_vetro` resta vuoto per questo gestore.

Codice aggiunto in `scripts/ingest-light.mjs`: `RIFIUTI_COMUNI_AET2000`,
`rifiutiAet2000ParseIntestazione/ParseCalendario/ParseMateriali/
ParseCentro`, `rifiutiAet2000FetchComune`, `rifiutiIngestAet2000` (stesso
pattern non-scrivente di `rifiutiIngestIsontina`) — `ingestRifiuti()`
ora unisce `comuniIsontina` e `comuniAet2000` prima dell'unica
`upsertSnapshot("rifiuti", ...)`.

**Nuovo tipo di rifiuto**: `lib/rifiuti.ts` aveva `TipoRifiuto` limitato
a `paper | organic | plastic_metals | residual` (il vetro di Isontina
è sempre andato nelle "campane", mai nel calendario). AET2000 lo
raccoglie invece porta a porta, quindi è stato aggiunto `"glass"` al
tipo, a `ETICHETTA_TIPO` ("Vetro") e a `COLORE_TIPO` (verde `#3E9B6F`,
scelto perché non era già usato dagli altri 4 colori e richiama il
colore convenzionale della raccolta vetro in Italia).

**Cosa NON è stato fatto, deliberatamente**: la v1 include SOLO 2 comuni
(San Daniele del Friuli e Tolmezzo) su un totale di **~80 comuni**
serviti da AET2000 secondo la ricognizione WebFetch della sessione
precedente. Il motivo: l'utente ha fornito HTML reale delle pagine di
questi 2 comuni (più una pagina centro-di-raccolta), ma **non** della
pagina indice `https://aet2000.it/comuni/` che elenca tutti gli slug —
quella pagina è stata vista solo via WebFetch, che in questo stesso
progetto si è già dimostrato inaffidabile su liste (vedi GEA più sotto:
"26 comuni" nel riassunto contro 24 nell'elenco puntato dello stesso
risultato). Gli slug di San Daniele del Friuli e Tolmezzo usati qui sono
stati dedotti per kebab-case standard del nome (coerente con l'URL
pattern `/comuni/{slug}/...` visto nel pacchetto e con gli altri gestori
di questo progetto), non confermati da un link/canonical nell'HTML
ricevuto — rischio ritenuto basso per questi due nomi "semplici", a
differenza di Tarcento (slug descrittivo lungo, secondo WebFetch) e San
Dorligo della Valle - Dolina (tre trattini, provincia di Trieste,
secondo WebFetch), lasciati fuori dalla v1 apposta. Per estendere la
copertura serve o l'HTML reale della pagina indice (tutti gli slug in
un colpo) o altro HTML comune per comune.

`lib/rifiuti.ts`: `PROVINCE_RIFIUTI_ATTIVE` ora include `"udine"` (prima
solo `["gorizia", "trieste"]`) — la tab Udine passa da "in arrivo" a
popolata, ma con solo 2 comuni su ~80, non l'intera provincia.

**Verifica**: `npx tsc --noEmit` e `node --check scripts/ingest-light.mjs`
puliti. Parser testato offline (vedi sopra) contro le fixture reali per
tutti e 3 i casi (area unica, Nord/Sud, centro di raccolta) con
asserzioni sui giorni/tipi attesi (es. 4 settembre → umido+secco,
verificato leggendo anche l'HTML grezzo riga per riga, non solo l'output
del parser). Verifica visiva con `next dev` + Chromium headless e
risposte Supabase REST intercettate (`page.route`) con dati misti
Isontina+AET2000: confermate le tab Udine (San Daniele con badge
"Vetro" nel colore nuovo, Tolmezzo con selettore Area Nord/Sud che
mostra dati indipendenti per zona), Gorizia (nessuna regressione sui
dati Isontina esistenti) e Pordenone (ancora "in arrivo", nessun comune
per quella provincia). **Non ancora confermato**: un'esecuzione reale
contro aet2000.it (questa sandbox non lo raggiunge, stesso limite già
noto per gli altri gestori di questo progetto) — solo un'esecuzione reale
su GitHub Actions potrà confermare che `?month=`/`?year=` e gli slug
dedotti funzionano davvero.

## Ambiente → Servizi → Rifiuti divisi per provincia, ricognizione AET2000 (18/09/2026)

L'utente ha chiesto di continuare la sezione Rifiuti dividendola per
provincia ("Continuiamo con la sezione rifiuti, che andrà divisa per
provincia"), allegando un secondo pacchetto generato con ChatGPT
(`FVG_Monitor_Rifiuti_AET2000_v1.zip`) per un secondo gestore, **A&T
2000**, che serve la maggior parte dei comuni della provincia di Udine
(più San Dorligo della Valle - Dolina, in provincia di Trieste). Stessa
architettura del pacchetto non adottata (script `sync_aet2000.ts`
separato con proprio Supabase client): resta un solo
`ingest-light.mjs` + tabella `snapshots`.

**Ricognizione aet2000.it (WebFetch, non ancora HTML reale)**: l'indice
`https://aet2000.it/comuni/` espone realmente 80 comuni con slug
propri — alcuni slug reali differiscono da quelli assunti dal
pacchetto. In particolare: Tarcento è
`tarcento-comune-non-servito-solo-gestione-del-centro-di-raccolta`
(comune non servito per il calendario porta a porta, solo gestione del
centro di raccolta — coerente con `center_only` nel pacchetto, ma con
slug diverso), e San Dorligo della Valle è
`san-dorligo-della-valle---dolina` (tre trattini) mentre il pacchetto
usa `san-dorligo-della-valle-dolina` (un trattino) nella sua logica di
assegnazione provincia (`m.slug==="san-dorligo-della-valle-dolina"?
"TS":"UD"`) — un confronto esatto su quello slug avrebbe classificato
San Dorligo nella provincia sbagliata. Le pagine
`modalita-di-raccolta/` di AET2000 sembrano esporre più testo visibile
di quelle di Isontina (giorno→tipo di rifiuto in testo, non solo
pallini colorati) — ma **Tolmezzo** ha almeno due calendari separati
(Nord/Sud), una struttura diversa dal sistema "Area" di Isontina, non
ancora capita nel dettaglio. Come già per Isontina, WebFetch non basta
per scrivere selettori cheerio di produzione: **è stato chiesto
all'utente l'HTML reale** (view-source) di una pagina
`modalita-di-raccolta/` di un comune senza zone multiple, della pagina
di Tolmezzo (per il markup Nord/Sud) e di una pagina
`centro-di-raccolta/`, prima di scrivere qualunque parser AET2000 —
**nessun codice di parsing AET2000 è stato scritto in questa sessione**,
in attesa di quell'HTML.

**Riorganizzazione per provincia (fatta ora, indipendente dall'HTML
AET2000 mancante)**: preparato il terreno per più gestori senza
aspettare AET2000, dato che riguarda solo dati Isontina già verificati:
- Snapshot rinominato da `rifiuti:isontina` a **`rifiuti`** (la vecchia
  riga in Supabase resta semplicemente inutilizzata, nessuna
  migrazione necessaria — stessa tabella generica `snapshots`).
- Ogni comune di `RIFIUTI_COMUNI` in `scripts/ingest-light.mjs` ha ora
  `provincia` (convenzione slug minuscolo del progetto — la stessa di
  `PROVINCE_NOTIZIE`/`PROVINCE_STRUTTURE_RICETTIVE` — non i codici a 2
  lettere "TS"/"GO" assunti dai due pacchetti ChatGPT) e `gestore`:
  `duino-aurisina`, `monrupino`, `sgonico-zgonik` → `"trieste"`, gli
  altri 25 → `"gorizia"`, tutti `gestore: "Isontina Ambiente"`.
- `ingestRifiuti()` è stata scomposta: `rifiutiIngestIsontina(...)`
  recupera solo i comuni Isontina (stessa logica di prima, invariata)
  senza scrivere lo snapshot; `ingestRifiuti()` la richiama, unisce
  l'array risultante (in futuro anche quello di AET2000) e fa **una
  sola** `upsertSnapshot("rifiuti", ...)` — evita che due scritture
  concorrenti sullo stesso snapshot condiviso si sovrascrivano a
  vicenda quando arriverà un secondo gestore. Punto di innesto già
  pronto (commento `TODO: rifiutiIngestAet2000(...)` sopra
  `ingestRifiuti()`).
- `lib/rifiuti.ts`: `ComuneRifiuti` ha ora `provincia`/`gestore`; nuovo
  `PROVINCE_RIFIUTI_ATTIVE = ["gorizia", "trieste"]` (stesso pattern di
  rollout parziale di `PROVINCE_NOTIZIE_ATTIVE`) e due helper,
  `comuniPerProvincia()` e `provinceConDati()`.
- `components/RifiutiPage.tsx`: aggiunte tab provincia (tutte e 4,
  stesso stile di `NotizieProvinciaPage.tsx` — bottoni, non un
  `<select>`), quelle senza dati mostrano "in arrivo" invece di restare
  disabilitate; il dropdown comune ora è filtrato per provincia
  selezionata; aggiunta un'etichetta "Gestore: …" accanto al dropdown
  (prima era un sottotitolo fisso "fonte: Isontina Ambiente", ora
  sbagliato con più gestori); testo del footer generalizzato (non cita
  più isontinambiente.it esplicitamente).

**Verifica**: `npx tsc --noEmit` e `node --check scripts/ingest-light.mjs`
puliti. Le funzioni di parsing HTML esistenti (Isontina) non sono state
toccate — solo il passaggio a valle di due campi già presenti
nell'oggetto comune (`provincia`, `gestore`), quindi non è stato
rieseguito il test harness offline (nessuna logica di parsing nuova da
verificare). **Non ancora fatto**: parsing AET2000 (bloccato in attesa
dell'HTML reale richiesto all'utente), verifica visiva con
`next dev` + Chromium headless delle nuove tab provincia su `/rifiuti`.

## Ambiente → Servizi → Raccolta differenziata (17/09/2026)

L'utente ha chiesto una nuova sezione "Servizi" dentro Ambiente, con la
raccolta differenziata dei rifiuti come primo servizio, allegando un
pacchetto generato con ChatGPT (`FVG_Monitor_Rifiuti_Isontina_v3.zip`):
uno script di sync separato (`sync_isontina_ambiente.ts`, da eseguire
con `npx tsx`), un proprio schema Supabase relazionale
(`waste_municipalities`/`waste_address_options`/
`waste_collection_occurrences` + vista `waste_next_collections`), e un
set di "regole standard Area A-E" pensate come fallback diagnostico
quando l'HTML non si riesce a leggere. **Questa architettura non è
stata adottata**, stesso principio già seguito per Eventi: il progetto
usa un solo `ingest-light.mjs` + tabella `snapshots`, non una
pipeline/schema a parte. Le "regole standard Area A-E" del pacchetto,
inoltre, citano come fonte dei PDF calendario del **2022**
(`isontina_area_rules_2026.json` → `meta.sources`, URL con
"A4_2022_STAMPA_..." nonostante il nome del file suggerisca il 2026) —
per prudenza NON sono state usate come fallback: se il parser HTML non
trova nulla per un giorno, il modulo lo lascia semplicemente vuoto
invece di inventare un pattern basato su PDF di 4 anni prima.

**Verifica con HTML reale**: come già successo con gare.lnd.it e
turismofvg.it in questo progetto, WebFetch su una pagina calendario di
isontinambiente.it vede la griglia del mese ma non l'associazione
giorno→tipo di rifiuto (è in `<div class="dot COLORE">` senza testo,
persa dalla conversione in markdown). Prima di scegliere fra "solo
comune" e "comune + ricerca per via" (come nel pacchetto originale) è
stata usata AskUserQuestion — **l'utente ha scelto "solo comune"**.
L'utente ha poi fornito l'HTML reale di due pagine: Gorizia (comune con
**più aree** al suo interno — un `<select name="indirizzo">` con
centinaia di vie, ciascuna etichettata "VIA X , Gorizia Area B") e
Sagrado (comune ad **area unica** — nessun `<select>`, il calendario
compare direttamente). Da questi due esempi reali sono stati scoperti:
tabella `table.calendar` con celle `td` che contengono solo il numero
del giorno più zero o più `<div class="dot COLORE"></div>` (uno per
tipo di rifiuto raccolto quel giorno); legenda in `.legend > div` per
costruire la mappa colore→tipo dinamicamente; intestazione
`<h3>Settembre 2026</h3>` per validare che la pagina risposta
corrisponda davvero al mese/anno richiesti; blocco "Conferimenti
ingombranti e verde" (tabella Indirizzo/Apertura/materiali) e "Campane
del vetro" (lista). Il parser è stato testato offline contro l'HTML
reale di Gorizia (funzioni estratte ed eseguite con l'HTML reale come
input, non solo lette) prima di essere consegnato — confermati
corretti giorno per giorno i 5 giorni di calendario di settembre 2026
controllati a mano, l'area (B), gli indirizzi (6, incluso un caso senza
suffisso "Area" gestito correttamente come `area: null`), il centro di
raccolta e le campane del vetro. Durante questo test sono stati trovati
e corretti due bug reali prima della consegna: un riferimento a una
funzione `clean()` mai definita nel file (avrebbe fatto fallire il
modulo al primo giorno di produzione) e uno split ingenuo sulla virgola
per l'elenco materiali che spezzava voci con una virgola interna fra
parentesi (es. "Verde (ramaglie, potature, sfalci)" diventava 3 voci
separate).

**Livello di dettaglio (scelto dall'utente)**: "solo comune", niente
ricerca per via/indirizzo. Il dato reale mostra però che un comune può
avere più aree al suo interno (Gorizia ne ha 6, A-F, a seconda della
via) — per restare corretti senza costruire una ricerca fra centinaia
di indirizzi, quando un comune ha più aree il modulo le tiene TUTTE
(un indirizzo rappresentante per area) e il frontend mostra un piccolo
selettore "Area A/B/C..." solo per quei comuni, non una ricerca.

**Frequenza**: a differenza del resto del sito (ogni 15 minuti), questo
modulo esegue il fetch reale una sola volta al giorno (finestra
03:00-03:14 Europe/Rome) — i calendari di raccolta non cambiano quasi
mai, e con 28 comuni × fino a 2 richieste per area ogni esecuzione
sarebbe stata pesante sia per isontinambiente.it sia per il budget di
tempo condiviso di GitHub Actions (10 minuti per l'intero script, ~40
moduli). Un avvio manuale (workflow_dispatch) bypassa la finestra
oraria per verificare subito dopo il deploy.

**Implementazione**: `ingestRifiuti()` in `scripts/ingest-light.mjs`
(nuova sezione, ~250 righe): scoperta indirizzi/aree, parser calendario
via i `<div class="dot">`, parser centro di raccolta e campane vetro,
fallback su un piccolo limitatore di concorrenza fatto in casa (nessuna
libreria nuova, poche decine di richieste una volta al giorno) e su
cache dell'esecuzione precedente per singolo comune in caso di errore
di rete (marcato `stale: true`, mostrato con un avviso in pagina).
Nuovo snapshot `rifiuti:isontina` con forma `{ comuni: [{ slug, nome,
aree: [{ area, giorni: [{ data, tipi }] }], centro_raccolta, 
campane_vetro, stale? }], aggiornato_al }`. Nuova pagina dedicata
`/rifiuti` (`components/RifiutiPage.tsx` + `app/rifiuti/page.tsx`):
selettore comune (dropdown, 28 comuni), selettore area (bottoni, solo
se il comune ne ha più di una), prossime raccolte con puntini colorati
come sul calendario ufficiale, centro di raccolta e campane del vetro.
Nuovo hub `/servizi` (`components/ServiziPage.tsx` + `app/servizi/
page.tsx`), stesso pattern di TurismoPage.tsx — per ora una sola voce
(Raccolta differenziata), pensato per accoglierne altre in futuro senza
riorganizzare di nuovo il menù. Aggiunta una card "Servizi" in
`components/AmbientePage.tsx`. Nuovo file condiviso `lib/rifiuti.ts`
con i tipi TypeScript e gli helper di formattazione/colore.

**Verifica**: `npx tsc --noEmit` e `node --check scripts/ingest-light.mjs`
puliti. Il parser del calendario, oltre al test automatico offline
descritto sopra, è stato controllato riga per riga a mano contro
l'HTML reale di entrambi i comuni forniti dall'utente (i pattern
settimanali osservati per le Aree B e C coincidono con quelli descritti
nel pacchetto originale, buon segno anche se quelle regole non sono
usate come fonte). Verifica visiva con `next dev` + Chromium headless:
`/ambiente`, `/servizi` e `/rifiuti` rispondono senza errori in
pagina/console (a parte i normali `ERR_TUNNEL_CONNECTION_FAILED` verso
Supabase, limite di rete noto di questa sandbox). **Non verificato**:
il comportamento delle altre 26 pagine comune (solo Gorizia e Sagrado
sono state controllate con HTML reale — il parser assume che tutte
condividano lo stesso template, ragionevole ma non confermato da questa
sandbox, isontinambiente.it non è raggiungibile con una richiesta
diretta da qui) e se il fetch reale contro tutti i 28 comuni rientri
comodamente nel budget di tempo di un'esecuzione GitHub Actions.
**Non ancora confermato dall'utente in produzione** — da controllare al
primo giro reale delle 03:00 (o con un avvio manuale) i log per
eventuali comuni falliti.

## Turismo → Eventi, pagina dedicata `/eventi` (17/09/2026)

L'utente ha chiesto una pagina dedicata solo agli eventi dentro Turismo,
allegando un pacchetto generato con ChatGPT (`FVG_Monitor_Eventi_v2.zip`):
uno script TypeScript separato (`sync_turismofvg_events.ts`, da eseguire
con `npx tsx`), un nuovo schema Supabase relazionale (tabelle
`event_sources`/`event_categories`/`event_locations`/`events`/
`event_occurrences`/`event_ingestion_runs` + viste), e una route cron
Vercel dedicata. **Questa architettura non è stata adottata**: è
incompatibile con il pattern del progetto (un solo `ingest-light.mjs`
eseguito ogni 15 minuti da GitHub Actions, snapshot singoli su una
tabella `snapshots`), e per come era scritta avrebbe aperto centinaia di
pagine-dettaglio evento ad ogni ciclo, rischiando di sovraccaricare
turismofvg.it e sforare il budget di tempo di GitHub Actions. Prima di
scegliere, è stata posta esplicitamente all'utente la domanda se
preferire "solo elenco" (nessun fetch delle pagine dettaglio) o "elenco +
arricchimento" (fetch dettaglio limitato, come già fatto per
Agriturismi/FISI/Tennis) — **l'utente ha scelto "solo elenco"**.

**Verifica del sito reale**: come già successo più volte in questo
progetto (Agriturismi, piste ciclabili, Sci, Tennis, gare.lnd.it),
WebFetch su `https://www.turismofvg.it/eventi` restituisce solo testo
visibile (titoli, "8 eventi"/"449 eventi trovati", pulsante "carica
altri eventi") ma non i nomi esatti di classi/attributi HTML necessari
per scrivere i selettori cheerio corretti — la conversione HTML→markdown
di WebFetch elimina anche i tag `<script>`. È stato quindi chiesto
direttamente all'utente l'HTML reale della pagina (`view-source`), che
ha fornito per intero. Da questo HTML reale sono emerse due varianti di
card evento (`a.c-eventsResults__item`, classe `big` per la prima card
di ogni pagina, `small` per tutte le altre) con strutture interne
diverse per data/categoria/orario/luogo, e il fatto che **nessuna card
dell'elenco mostra una data di fine evento** (solo 4 eventi editoriali
in evidenza in cima alla pagina la mostrano, fuori dal flusso normale
delle card).

**Design scelto — finestra esplicita di 14 giorni**: non essendo chiaro
quale sia l'ordinamento/filtro di default della paginazione base di
`/eventi`, e non essendo possibile determinare la data di fine di un
evento multi-giorno dalle card, l'ingestione richiede sempre
esplicitamente `start`/`end` (parametri GET dichiarati nel form di
filtro reale della pagina) per una finestra nota di 14 giorni (oggi →
oggi+13, fuso Europe/Rome), poi risolve ogni card ricevuta (che riporta
solo giorno+mese abbreviato) contro una tabella di lookup precalcolata
per quella finestra. Le card che non corrispondono a nessuna data attesa
vengono scartate (con avviso in log), invece di essere indovinate.
**Importante**: non è stato possibile verificare dal sandbox che il
filtro `start`/`end` funzioni davvero lato server come dichiarato dal
form (turismofvg.it non è raggiungibile via fetch diretto da questa
sessione) — sarà confermato (o smentito) dal primo run reale su GitHub
Actions, da controllare guardando il conteggio "card scartate" nei log
(deve restare a 0 o vicino a 0 se l'assunzione è corretta).

**Implementazione**: `ingestEventi()` in `scripts/ingest-light.mjs`
riscritta da zero (sostituisce il vecchio scraper mono-pagina). Nuove
funzioni: `eventiCostruisciFinestra`, `eventiFetchFinestra` (paginazione
con tetto di sicurezza `EVENTI_MAX_PAGINE_PER_FINESTRA = 12`, ~96 card),
`eventiEstraiCard` (selettori per entrambe le varianti big/small),
`eventiProssimoWeekend`. Lo snapshot `eventi:turismofvg` cambia forma —
**breaking change**: non più `{ eventi: [...], aggiornato_al }` ma `{
oggi, domani, weekend, prossimi, finestra: {da, a}, aggiornato_al }`,
con ogni evento arricchito di `orario`, `categoria`, `immagine` (oltre a
`titolo`, `luogo`, `giorno`, `mese`, `link`, più il nuovo `dataIso`).

**Frontend**: `components/EventiPanel.tsx` (pannello homepage)
aggiornato per la nuova forma (`dati.prossimi.slice(0, 5)` invece di
`dati.eventi.slice(0, 5)`, campo `data_testo` rimosso) — altrimenti si
sarebbe rotto silenziosamente al primo giro reale. Nuova pagina dedicata
`/eventi` (`components/EventiPage.tsx` + `app/eventi/page.tsx`), stesso
pattern di `/neve-impianti` e `/calcio`: tab Oggi/Domani/Weekend/
Prossimi 14 giorni (bottoni, stesso stile di `CalcioPage.tsx`), filtro
categoria lato client, card con immagine (fallback grigio se l'immagine
non carica, stesso pattern di `WebcamCard.tsx`). Nuovo file condiviso
`lib/eventi.ts` con i tipi TypeScript e gli helper di formattazione data.
Aggiunta una quarta card "Eventi" in `components/TurismoPage.tsx`.

**Verifica**: `npx tsc --noEmit` e `node --check scripts/ingest-light.mjs`
puliti. Verifica visiva con `next dev` + Chromium headless: `/`,
`/turismo` e `/eventi` rispondono senza errori in pagina, tutti e 4 i
tab di `/eventi` sono cliccabili senza errori. Gli unici errori console
osservati sono `ERR_TUNNEL_CONNECTION_FAILED` verso Supabase, limite di
rete noto di questa sandbox (stesso comportamento di ogni altra pagina
testata qui), non un problema del codice. **Non è stato possibile
verificare i dati reali** (Supabase non raggiungibile da qui, e
soprattutto **l'assunzione sul filtro start/end non è mai stata testata
con una richiesta live**). **Non ancora confermato dall'utente in
produzione.**

## Calcio — Terza Categoria, 4 nuovi gironi (17/09/2026)

L'utente ha chiesto di aggiungere la Terza Categoria alla sezione
Calcio, fornendo direttamente 4 link a gare.lnd.it: girone D
(campionato 32), girone A (campionato 33), girone B e girone C
(entrambi campionato 36). I primi due usano la stessa forma URL già in
uso per tutte le altre competizioni (`https://gare.lnd.it/?campionato=
...&cr=07&girone=...&stagione=...`); gli ultimi due sono stati
incollati dall'utente con un percorso diverso,
`https://gare.lnd.it/competizione/friuli-venezia-giulia?campionato=36&
girone=...&stagione=...`, senza `cr=07` esplicito.

**Non è stato possibile verificare direttamente da questa sessione se
le due forme di URL siano equivalenti**: gare.lnd.it non è raggiungibile
via curl da questa sandbox (bloccato dal proxy, stesso limite già visto
per altri domini in questo progetto) e WebFetch, pur raggiungendo le 4
pagine con successo (titolo "Gare LND", token CSRF presente — quindi
pagine reali, non errori), non può leggerne i dati: gare.lnd.it è
un'app Inertia.js che incorpora l'intero stato in un tag
`<script data-page="app" type="application/json">`, tagliato via dalla
conversione HTML→markdown di WebFetch prima che il modello possa
vederlo (stesso limite già documentato nel codice per questo sito).
Per prudenza, invece di riscrivere gli ultimi due link nella forma
"classica" e rischiare di rompere qualcosa che l'utente aveva già
verificato funzionare nel proprio browser, il codice ora supporta un
`urlBase` opzionale per competizione e per queste due usa **esattamente**
l'URL fornito dall'utente.

**Implementazione**: 4 nuove voci in `COMPETIZIONI_CALCIO`
(`scripts/ingest-light.mjs`) — `terza-categoria-d`, `terza-categoria-a`,
`terza-categoria-b`, `terza-categoria-c` — che riusano interamente
`ingestCalcioCompetizione()` già esistente (stessa logica di estrazione
già in produzione per le altre 9 competizioni, nessun nuovo codice di
parsing). Nuova funzione `urlCalcio()` per gestire le due forme di URL.
Aggiunti gli stessi 4 slug come bottoni in `COMPETIZIONI`
(`components/CalcioPage.tsx`), con le etichette "3ª Cat. — Girone
D/A/B/C". Come per tutte le altre competizioni, `ingestCalcio()` prova
automaticamente sia la stagione corrente (2026) sia quella precedente
(2025) per ciascuna delle 4 nuove voci — se la Terza Categoria non
esisteva sotto lo stesso codice campionato nella stagione 2025/26, quel
singolo tentativo fallisce silenziosamente (avviso in log, nessun dato
scritto) senza bloccare le altre 8 richieste della stessa esecuzione,
comportamento già esistente e invariato.

**Verifica**: `npx tsc --noEmit` e `node --check scripts/ingest-light.mjs`
puliti. Verifica visiva con `next dev` + Chromium headless: `/calcio`
risponde 200, tutti e 13 i bottoni competizione compaiono (i 9 esistenti
più i 4 nuovi), click su "3ª Cat. — Girone D" non causa errori in
pagina/console. **Non è stato possibile verificare che i dati mostrati
siano quelli corretti** (Supabase non raggiungibile da questa sandbox,
quindi nessun dato reale caricato durante il test — comportamento
identico a tutte le altre pagine quando testate da qui) **né che il
fetch delle 2 competizioni con `urlBase` funzioni davvero in
produzione** (stesso limite di rete spiegato sopra). **Non ancora
confermato dall'utente in produzione.**

## Riorganizzazione del menù: Ambiente, Turismo, FVG in immagini, Sport nelle Notizie (11/09/2026)

L'utente ha chiesto una seconda riorganizzazione del menù ad amburger
nella stessa sessione di Sanità/Veterinari (vedi sezione sopra), stesso
principio: raggruppare sotto un hub voci che prima erano a sé, senza
toccare il contenuto delle pagine di destinazione (solo un breadcrumb
"← <Hub>" aggiunto in cima a ciascuna).

**Quattro richieste, tutte implementate in questa consegna:**

1. **Notizie → scheda "Sport"**: accanto ai 4 tab provincia di
   `NotizieProvinciaPage.tsx` è comparso un 5° tab "Sport", non una
   provincia (nuovo tipo `SchedaNotizie = ProvinciaSlug | "sport"`, non
   aggiunto a `ProvinciaSlug`/`PROVINCE_LIST` per non falsare i posti del
   codice che assumono 4 province). Nessuna fonte ancora scelta per le
   notizie sportive — solo un messaggio "in arrivo", stesso principio
   già usato per le province non ancora attive in `PROVINCE_NOTIZIE_ATTIVE`.

2. **Hub `/turismo`** (`TurismoPage.tsx`, stesso schema a card di
   `CommercioPage.tsx`/`SanitaPage.tsx`): raggruppa "Strutture ricettive"
   e "Piste ciclabili", entrambe esistenti e invariate nel contenuto,
   prima voci a sé nel menù.

3. **Hub `/ambiente`** (`AmbientePage.tsx`): raggruppa "Terremoti"
   (esistente, invariato) e la nuova pagina "Dati ambientali"
   (`/dati-ambientali`, `DatiAmbientaliPage.tsx`) — gli stessi dati già
   presenti nella sezione "Ambiente" della homepage (Vento, Pioggia,
   Qualità aria, Pollini, Mare, Fiumi, Balneazione), ma con un tab
   provincia per vederne uno alla volta invece della vista aggregata.
   **La sezione Ambiente della homepage resta identica** (nessuna
   card/pannello rimosso o modificato lì) — è stato l'esplicito vincolo
   posto dall'utente ("i dati già disponibili in homepage, che
   rimarranno anche in homepage").

   Per farlo senza duplicare i pannelli, `AriaQualitaPanel.tsx`,
   `PolliniPanel.tsx`, `BalneazionePanel.tsx` e `MarePanel.tsx` hanno
   ricevuto un prop opzionale `provincia?: ProvinciaSlug` (stesso
   pattern già in uso in `VentoPanel.tsx`/`PioggiaPanel.tsx`/
   `FiumePanel.tsx`, questi ultimi due invariati): omesso, il
   comportamento resta esattamente quello di sempre (griglia di 4
   province per l'aria, tab interno per Pollini/Balneazione, 3 riquadri
   località per il Mare — così come chiamati in homepage); passato,
   mostra un solo valore per quella provincia (Pollini/Balneazione
   nascondono anche i propri tab interni). Il Mare non è nativamente per
   provincia ma per 3 località costiere puntuali — mappa esplicita
   `LOCALITA_PER_PROVINCIA` (Trieste→Trieste, Gorizia→Grado,
   Udine→Lignano); Pordenone non ha sbocco al mare, mostra un messaggio
   invece di un riquadro vuoto o un dato inventato.

4. **Hub `/fvg-in-immagini`** (`FvgInImmaginiPage.tsx`): raggruppa
   "Webcam regionali" (esistente, invariata) e una nuova "Galleria
   fotografica" — solo un placeholder "in arrivo" per ora, l'utente ha
   detto esplicitamente che un database fotografico verrà aggiunto in
   una fase successiva. Il placeholder usa un nuovo componente generico
   `InArrivoPage.tsx` (titolo/backHref/backLabel come prop), che
   generalizza `SanitaInArrivoPage.tsx` della sessione precedente (ora
   rimosso, sostituito ovunque da questo componente — anche `/cliniche`
   e `/dentisti` lo usano adesso).

**Menù risultante** (`MenuHamburger.tsx`, 12 voci): Meteo, Notizie,
Ambiente, Sport, FVG in immagini, Viabilità, Trasporti, Aviazione,
Sanità, Turismo, Economia, Commercio.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti.
Verifica visiva con `next dev` + Chromium headless: `/notizie` (tab
Sport, messaggio "in arrivo"), `/turismo`, `/strutture-ricettive` e
`/piste-ciclabili` (breadcrumb "← Turismo"), `/ambiente`,
`/dati-ambientali` (tab Trieste/Udine/Pordenone, layout a 3 colonne
coerente in tutti e tre), `/terremoti` (breadcrumb "← Ambiente"),
`/fvg-in-immagini`, `/webcam` (breadcrumb "← FVG in immagini"),
`/galleria` (placeholder), homepage (sezione Ambiente confermata
invariata), menù ad amburger (12 voci nell'ordine atteso). I pannelli
con dati da Supabase mostrano "Caricamento…" negli screenshot presi in
questo ambiente di sviluppo (nessun accesso a Supabase da qui) — non un
problema di codice, stesso limite già incontrato per le altre pagine con
dati live. **Non ancora confermato dall'utente in produzione.**

## Fix — Baseball & Softball, ordine partite e fuso orario (11/09/2026)

Segnalato dall'utente con screenshot di confronto: nella pagina
`/baseball` le partite comparivano ordinate dalla data più lontana a
quella più vicina (es. prima il 20 settembre, poi il 19, poi il 13, poi
il 12) — l'opposto di quanto atteso. A un primo sguardo sembrava anche
che le partite non corrispondessero al calendario ufficiale
(live.baseballfvg.it), ma confrontando gli screenshot partita per
partita per le date effettivamente visibili in entrambi (12 e 13
settembre) i dati risultavano coerenti: l'impressione di
disallineamento nasceva dal fatto che le partite del 12/13 — le uniche
confrontabili con gli screenshot del calendario ufficiale forniti —
finivano in fondo alla lista invece che in cima, a causa dell'ordinamento
invertito.

**Causa**: in `scripts/ingest-light.mjs`, `ingestBaseballFvg()` ordinava
le partite per data decrescente (`new Date(b.startsAt) - new
Date(a.startsAt)`) e prendeva le prime 10 — le 10 partite più lontane nel
futuro, in ordine dalla più lontana alla più vicina.

**Fix**: le partite vengono ora selezionate in base alla vicinanza
temporale a "adesso" (valore assoluto della distanza, che copre sia
risultati recenti nel passato sia i prossimi incontri), prendendo le 10
più vicine; quel sottoinsieme viene poi riordinato in ordine cronologico
crescente per la visualizzazione — prima le partite più vicine a oggi,
poi quelle più lontane. `components/BaseballPage.tsx` mostra l'array
così com'è ricevuto, quindi la correzione nello script di ingest basta
da sola a sistemare l'ordine in pagina.

Colto anche un problema minore collegato mentre si era lì:
`formattaData()` in `components/BaseballPage.tsx` non fissava
esplicitamente il fuso orario (`timeZone`) nella formattazione della
data, a differenza della convenzione seguita ovunque altrove nel
progetto (`lib/farmacie.ts`, `lib/supermercati.ts`, `SoleLunaPanel.tsx`)
proprio per evitare che una data si sposti di un giorno a seconda del
fuso di chi legge. Aggiunto `timeZone: "Europe/Rome"` per coerenza — non
la causa del problema segnalato, ma una correzione preventiva nello
stesso file.

`npx tsc --noEmit` e `node --check scripts/ingest-light.mjs` puliti dopo
la modifica. **Nota**: l'ingest verso Supabase e la chiamata a
live.baseballfvg.it non sono raggiungibili da questo ambiente sandbox
(stesso limite di rete già documentato altrove in questo file), quindi
la correzione non è stata verificata con un nuovo ingest reale in questo
ambiente — prenderà effetto al prossimo ingest eseguito in produzione
(GitHub Actions). **Non ancora confermato dall'utente in produzione.**

## Ambiente → Servizi → Rifiuti, GEA: estensione a Budoia, Andreis, Barcis (30/09/2026)

Ripresa del modulo Rifiuti dopo un reset dell'ambiente sandbox che aveva
azzerato il progetto locale (nessuna perdita di dato: ripristinato dallo
zip caricato dall'utente più i fix NET/VASCO/MTF riapplicati a mano dalla
sessione precedente, verificati con `grep` mirati prima di procedere).
L'utente ha segnalato che nella tab Pordenone di `/rifiuti` comparivano
solo Aviano e Pordenone (i due comuni GEA della v1, 18/09/2026) e ha
chiesto di estendere la copertura; scelto (via `AskUserQuestion`)
l'approccio incrementale — pochi comuni per volta, PDF reale per
ciascuno — invece di un'estensione speculativa. L'utente ha caricato tre
nuovi calendari GEA 2026 (24 pagine ciascuno): Budoia, Andreis, Barcis.

**Stesso metodo già usato per Aviano/Pordenone**: trascrizione letterale
mese per mese dai PDF reali (badge testuali stavolta, non icone — più
facili da leggere con certezza rispetto al calendario Pordenone), dato
incorporato come statico in `scripts/ingest-light.mjs` (nuove costanti
`RIFIUTI_GEA_BUDOIA_CENTRO`/`_DARDAGO`/`RIFIUTI_GEA_ANDREIS`/
`RIFIUTI_GEA_BARCIS`, tre nuove voci in `RIFIUTI_COMUNI_GEA`), nessun
fetch di rete. Generate con uno script Python di supporto (dati
strutturati → JS) per evitare errori di trascrizione manuale su ~600
righe di date, poi verificate caricando la sola sezione GEA in un
harness Node isolato: nessuna data duplicata, tutti gli array ordinati.

**Scoperta rilevante — Budoia non è comune-wide come Aviano**: il secco
residuo (e, nei mesi estivi, l'umido quando abbinato allo stesso giro)
alterna settimanalmente fra due frazioni/zone ("Budoia centro e Zona
Ind." e "Dardago e S.Lucia"), mentre le altre raccolte sono uguali per
tutto il comune — modellato con due `aree` complete (stesso pattern già
usato per le 6 zone di Pordenone), non un'unica lista. Frequenza
dell'umido variabile per stagione (raddoppia giugno-settembre) —
trascritta letteralmente giorno per giorno, nessuna regola generalizzata
che potesse introdurre un errore sistematico.

**Scoperta rilevante #2 — Andreis e Barcis condividono lo stesso
calendario**: verificato pagina per pagina su tutti e 12 i mesi di
entrambi i PDF (non assunto dalla somiglianza dei nomi/territorio) —
stessa rotazione settimanale, stessa frequenza estiva, persino la stessa
eccezione del 15 agosto (umido annullato per Ferragosto senza badge di
recupero visibile, trascritta come raccolta persa — nota di incertezza,
nessuna data sostitutiva inventata). Modellati come due costanti
separate comunque, non un'unica lista condivisa, per coerenza con il
resto del file e in caso un futuro PDF li differenzi.

**Centro di raccolta**: nessuno dei tre comuni ha un ecocentro fisso
attivo (dichiarato esplicitamente nel PDF). Per Budoia c'è comunque un
centro attivo con indirizzo/orari reali (Via della Braida, 13). Andreis
segnala l'ecocentro di Montereale Valcellina come alternativa utilizzabile
(indirizzo/orari reali nel PDF) — riportato come `centro_raccolta`.
Barcis non segnala alcuna alternativa (solo ingombranti/RAEE porta a
porta su prenotazione) — `centro_raccolta: null`, stesso pattern già
usato per i comuni Isontina senza centro fisso.

**Eccezioni festive** (Capodanno per tutti e tre; Festa del Lavoro e
Natale anche per Budoia): stesso trattamento delle "raccolte modificate"
di Aviano/Pordenone — la raccolta è registrata solo sulla data di
recupero mostrata nel PDF, il giorno originale annullato non compare.

Dettagli completi (mappatura badge, elenco esatto delle date per zona,
metodo di generazione) nel blocco di commento dedicato sopra le nuove
costanti in `scripts/ingest-light.mjs`.

`node --check scripts/ingest-light.mjs` e `npx tsc --noEmit` puliti
(dopo `npm install`, `node_modules` non incluso nel pacchetto). **Non
ancora confermato dall'utente in produzione**: nessun run GitHub Actions
reale ha ancora toccato questo codice (dato statico, quindi non c'è
comunque nulla da "fetchare" — ma lo snapshot va comunque rigenerato da
un run reale per arrivare in produzione).

## Ambiente → Servizi → Rifiuti, GEA: estensione a 7 nuovi comuni + verifica che ha corretto Caneva (30/09/2026)

Continuazione dello stesso approccio incrementale scelto per il lotto
precedente. L'utente ha caricato 9 nuovi PDF GEA 2026 con il messaggio
"Procedi con questi calendari": Claut, Clauzetto, Cordenons, Ecocentro
Mobile Def (tutti gli anni), Erto e Casso, Fanna, Frisanco, Caneva,
Cimolais.

**Due file fuori scope, non integrati**:
- **Ecocentro Mobile** è lo stesso tipo di documento già scartato nella
  sessione GEA originale (rotazione dell'ecocentro mobile per rifiuti
  pericolosi/ingombranti nel comune di Pordenone città — servizio
  diverso dal porta a porta). Nessuno degli 8 comuni di questo lotto è
  Pordenone città, quindi resta un documento a sé, non collegato a
  nessuna delle voci aggiunte.
- **Cordenons** ha un'architettura sostanzialmente diversa da tutti gli
  altri comuni GEA modellati finora: 6 categorie sul frontespizio invece
  di 5 (si aggiungono "sfalci e ramaglie"), secco/carta/plastica
  raccolti a **quindicine** (non settimanali) con contenitori a
  transponder, suddivisione per **Zona 1/Zona 2 su base stradale** (centinaia
  di vie elencate, non poche frazioni nominabili come Budoia/Caneva),
  umido e vetro **non su calendario ma raccolta stradale sempre
  disponibile con chiave personale**, sfalci e ramaglie con un proprio
  sistema di zone indipendente (Zona A/B/C, vie diverse da Zona 1/2), e
  un servizio "cartone" separato riservato alle attività commerciali
  registrate. Nessuna delle strutture dati esistenti (`aree[].giorni[]`
  per il porta a porta a calendario, o `raccolta_stradale` per il
  tutto-stradale) rappresenta bene questo caso ibrido, e servirebbe
  probabilmente un nuovo valore di `TipoRifiuto` per gli sfalci — non
  modellato in questa sessione, lasciato in sospeso per una decisione
  esplicita dell'utente prima di procedere (vedi "Prossimo passo"
  sotto).

**Metodo — delegazione a sub-agent paralleli**: i 7 comuni restanti
(Claut, Clauzetto, Erto e Casso, Fanna, Frisanco, Caneva, Cimolais) sono
stati trascritti da sette sub-agent lanciati in parallelo, ciascuno con
un prompt auto-contenuto (percorso PDF, legenda badge, metodo di
individuazione zone, metodo di individuazione frequenza estiva
dell'umido, regole per le eccezioni festive, regole di estrazione del
centro di raccolta, schema JSON di output esatto) — stesso principio già
usato in questo progetto per compiti trascrittivi ripetitivi (es. gli
elenchi Autobus/Tennis/Sci). Dato incorporato come statico in
`scripts/ingest-light.mjs` (nuove costanti generate con uno script
Python di supporto, stesso procedimento del lotto precedente), nessun
fetch di rete.

**Scoperta — pattern di zone diversi da comune a comune**: Claut,
Clauzetto, Erto e Casso e Cimolais sono a zona unica (stesso pattern di
Andreis/Barcis). Fanna ha un pattern insolito di alternanza su un solo
giorno della settimana. Frisanco ha una frequenza estiva dell'umido su
lunedì+giovedì invece del sabato visto altrove. **Caneva è invece a due
zone dove alternano TUTTI e quattro i tipi zona-esclusivi (secco, carta,
plastica, vetro)**, non solo il secco come a Budoia — solo l'umido è
comune a tutto il paese.

**Scoperta importante — un sub-agent ha dichiarato un'anomalia "verificata
pixel-perfect" che si è rivelata sbagliata**: il sub-agent di Caneva ha
segnalato che a maggio e agosto il PDF assegnava il secco alla Zona A
per 3 martedì su 4 (invece della stretta alternanza vista ovunque
altrove), dichiarando di aver "ri-verificato più volte a zoom
pixel-perfect sul PDF originale" e che non si trattava di un errore di
lettura. Non mi sono fidato della sola dichiarazione e ho ripetuto la
verifica in modo indipendente: pagine renderizzate a 250dpi con
`pdftoppm`, ritagli mirati con Python/PIL sulle colonne di ciascuna
zona, lette a occhio con lo strumento di lettura immagini. Risultato:
la dichiarazione del sub-agent era **sbagliata** — il pattern reale è
un'alternanza pulita, come negli altri comuni a due zone. Corretti 4
errori concreti nei dati (3 date di secco spostate/rimosse dalla zona
sbagliata, 1 data di plastica mancante aggiunta), poi riverificato con
uno script di coerenza automatico su tutte le date dell'anno per i 4
tipi zona-esclusivi — nessuna anomalia residua. Promemoria annotato
anche nel commento sopra le costanti in `ingest-light.mjs`: una
dichiarazione di rigore del sub-agent non sostituisce una verifica
indipendente sui dati che contano di più.

**Ferragosto**: confermato di nuovo, in tutti i comuni di questo lotto,
lo stesso schema già visto nel lotto precedente — l'umido del 15 agosto
è mostrato annullato senza alcun badge di recupero nelle vicinanze,
trascritto come raccolta persa, nessuna data sostitutiva inventata.

**Centro di raccolta**: variabile per comune, trascritto letteralmente
da ciascun PDF (alcuni con centro attivo e indirizzo/orari reali,
Clauzetto senza centro attivo né alternativa indicata → `centro_raccolta:
null`, Erto e Casso con una situazione più articolata — centro comunale
non ancora attivo, due punti fissi alternativi più ecocentro mobile su
prenotazione — riportata per intero nel campo `indirizzo`/`apertura`
anziché sintetizzata, per non perdere informazione; il testo è più lungo
del solito ma il componente lo mostra comunque per intero senza
troncamenti).

Verifica finale: `node --check scripts/ingest-light.mjs` →
`SYNTAX_OK`; `npx tsc --noEmit` sull'intero progetto → pulito; harness
Node isolato sulla sola sezione GEA → tutti e 12 i comuni GEA (20 voci
area/zona in totale contando le sotto-zone) senza date duplicate,
array ordinati cronologicamente, tutti i valori `tipi` validi. Oltre a
Caneva, anche Cimolais è stato ricontrollato a campione contro una
pagina PDF renderizzata (gennaio): 13/13 voci corrispondenti.

Dettagli completi (mappatura badge, elenco esatto delle date per
comune/zona, metodo di generazione, note per singolo comune) nel blocco
di commento dedicato sopra le nuove costanti in
`scripts/ingest-light.mjs`.

## Ambiente → Servizi → Rifiuti, GEA: Cordenons, tredicesimo comune (30/09/2026, stesso giorno)

Dopo la ricognizione del PDF (vedi sezione precedente) l'utente ha scelto,
tra quattro opzioni presentate via `AskUserQuestion`, quella consigliata:
modellare solo la parte porta a porta quindicinale di secco/carta/
plastica con Zona 1/Zona 2 come semplici aree nominate (stesso approccio
già usato per le 6 zone di Pordenone — l'utente deve già sapere la
propria zona, nessuna ricerca per via/civico), documentare umido/vetro
come nota testuale (bidoni stradali sempre disponibili con chiave), e
lasciare fuori scope v1 sia gli sfalci e ramaglie (zone A/B/C proprie,
indipendenti da Zona 1/2) sia il servizio cartone riservato alle
attività commerciali.

**Trascrizione con un controllo di qualità aggiuntivo rispetto al lotto
precedente**: essendo il primo comune con due zone quindicinali intere
(non solo il secco come Budoia), una prima lettura del calendario a
150dpi aveva scambiato alcuni badge fra Zona 1 e Zona 2 — le due colonne
sono separate da un divisore molto vicino ai badge stessi. Rifatta la
trascrizione con ritagli mirati a 300dpi sul confine tra le due colonne,
mese per mese, non solo sulle date "sospette" (a differenza della
verifica a campione fatta per Caneva nel lotto precedente, qui è stata
rifatta l'intera trascrizione, dato che non esisteva ancora un pattern
noto con cui confrontare il risultato). Il pattern risultante è pulito:
ogni tipo è quindicinale in entrambe le zone, con carta/plastica che si
alternano ogni settimana sullo stesso giorno (mercoledì Zona 1, giovedì
Zona 2) e il secco quindicinale su un giorno proprio (sabato Zona 1,
martedì Zona 2) — verificato con uno script automatico che conta 77/78
raccolte per zona, tutte ordinate, nessuna data duplicata.

**Due eccezioni festive senza recupero visibile nel PDF**, stesso
trattamento del Ferragosto già documentato per gli altri comuni GEA —
omesse dai dati, nessuna data sostitutiva inventata: la carta di Zona 2
del 1° gennaio (Capodanno) e il secco di Zona 1 del 15 agosto
(Ferragosto).

**Nuovo campo dati**: aggiunto un campo `nota` (testo libero, opzionale)
a `ComuneRifiuti` in `lib/rifiuti.ts` — pensato apposta per questo caso,
un servizio che non vale la pena modellare con una struttura dedicata
per un solo comune. Mostrato in un nuovo pannello "Da sapere" in
`components/RifiutiPage.tsx`, visibile solo per i comuni che lo
valorizzano (oggi solo Cordenons).

**Centro di raccolta**: Via Chiavornicco, 49, aperto lunedì/giovedì/
sabato 9-12 e 15-18, stesso PDF (pagina "Centro di raccolta").

Verifica finale: `node --check` e `npx tsc --noEmit` puliti; harness
Node isolato sulla sezione GEA → 13 comuni, 23 voci area/zona totali,
tutte senza duplicati e ordinate. **Non ancora eseguito un ingest reale
da GitHub Actions con questo comune incluso.**

## Ambiente → Servizi → Rifiuti, GEA: altri 11 comuni, copertura completa della provincia di Pordenone (30/09/2026, stesso giorno)

L'utente ha caricato l'ultimo lotto di 12 PDF GEA 2026 con il messaggio
"Concludiamo con questi comuni": Tramonti di Sopra, Tramonti di Sotto,
Vito d'Asio, Vivaro, Maniago, Meduno, Montereale, Pordenone-def, Prata,
Roveredo, San Quirino, Sequals. Di questi, Pordenone-def si è rivelato
essere il comune di Pordenone già presente (v1, 18/09/2026): confrontato
mese per mese con `RIFIUTI_GEA_PORDENONE_*` esistenti (zone Blu, Rossa
verificate a campione su gennaio) — nessuna discrepanza, i dati erano già
corretti, incluso il presunto dubbio sul nome delle zone "Verde Nord"/
"Verde Sud" (il PDF le chiama esattamente così nelle pagine "ELENCO VIE").
Aggiunta solo una `nota` sul modello di Cordenons (umido/vetro stradali a
chiave, sfalci, pannolini, cartone attività non a calendario). Gli altri
11 sono comuni nuovi.

**Metodo di trascrizione invariato** (lettura diretta dei PDF a 150-260dpi,
zoom mirati a 400dpi nei punti ambigui, mai un campione — ogni mese di
ogni comune letto per intero), con un'aggiunta rispetto ai lotti
precedenti: per i comuni con un pattern quindicinale/settimanale pulito e
senza (o con poche) eccezioni festive — Maniago, Prata di Pordenone,
Roveredo in Piano, San Quirino — il calendario dell'anno intero è stato
**generato programmaticamente** da uno script Node una volta isolata e
confermata la regola (giorno della settimana + fase quindicinale per
ciascuna categoria), invece di trascrivere a mano ogni singola data;
le eccezioni festive individuate per lettura diretta sono state applicate
come override dopo la generazione. Ogni output è stato comunque
verificato con lo stesso script automatico usato finora (niente
duplicati, ordine cronologico stretto, tipi validi) e incrociato con la
lettura diretta di alcuni mesi campione.

**Due correzioni prima della pubblicazione, stesso principio "leggi
tutto, non un campione" già seguito nei lotti precedenti**: (1) Maniago,
gennaio — una prima lettura a bassa risoluzione delle due zone A/B aveva
prodotto un pattern asimmetrico e internamente incoerente; rifatta la
lettura a 240dpi riga per riga, che ha rivelato la vera regola (umido
condiviso mercoledì+sabato, secco+carta e plastica+vetro che si
alternano di settimana in settimana tra le due zone, in controfase);
verificata poi su tutti gli altri 11 mesi senza eccezioni residue oltre
alle 4 festività documentate. (2) Prata di Pordenone, 1° maggio — un
badge "secco" apparentemente barrato (incoerente con la regola del secco
solo di sabato) si è rivelato, con uno zoom a 400dpi, essere la
sovrapposizione dell'icona "Cartone attività" (fuori scope, riservata
alle attività commerciali) barrata per la festività, non un'eccezione sul
secco residenziale — falso allarme, stesso tipo di icona riconosciuto
senza bisogno di ulteriore zoom quando è poi ricomparso su Roveredo in
Piano e San Quirino.

**Scope ridotto per 4 comuni**, sullo stesso principio già adottato per
Cordenons — dove il PDF prevede materiali stradali/su richiesta/riservati
alle attività commerciali non intercettabili da un calendario porta a
porta, quei servizi sono descritti in una `nota` invece che forzati in
una struttura dati che non li rappresenta bene: Montereale Valcellina (2
zone: San Leonardo e Capoluogo/Grizzo/Malnisio — **solo il secco è a
calendario**, quindicinale; vetro libero da cassonetto stradale senza
chiave, umido a chiave, carta e plastica non a calendario), Prata di
Pordenone, Roveredo in Piano e San Quirino (**solo secco, plastica e
carta** a calendario; sfalci, umido, vetro, pannolini/pannoloni e cartone
attività in nota). Vito d'Asio non ha invece un centro di raccolta fisso
attivo (solo un Ecocentro Mobile annunciato, non ancora attivo — stesso
trattamento già riservato in passato a un servizio non ancora operativo:
niente indirizzo inventato, `centro_raccolta: null` più una `nota` che
spiega la situazione e dà il numero verde GEA).

**Un'interruzione della sessione**: 4 dei comuni di questo lotto
(Maniago, Prata, Roveredo, San Quirino) erano stati affidati a
sub-agenti paralleli che si sono interrotti a metà per un rate limit di
piattaforma ("You've hit your session limit"), senza restituire un
riepilogo finale. Completati direttamente (stessa metodologia, stesso
livello di verifica) invece di ripetere i sub-agenti, su richiesta
dell'utente ("riprendi"). Una successiva compattazione del contesto
conversazionale ha inoltre fatto perdere il testo letterale dei calendari
già trascritti dai sub-agenti riusciti (Tramonti di Sopra/Sotto, Vito
d'Asio, Vivaro, Meduno, Sequals, Montereale) — recuperati non dalla
sintesi ma dai file `.js`/`.json` con i dati completi che gli stessi
sub-agenti avevano scritto su disco durante il lavoro, poi verificati di
nuovo con lo stesso script automatico prima dell'inserimento.

**Centro di raccolta**: Tramonti di Sopra/Sotto condividono un centro
intercomunale in Località Chiarchia (Comune di Tramonti di Sotto) — dati
confermati rileggendo il PDF originale (ancora disponibile) pagina
"Centro di raccolta"; è annunciato ma non ancora attivo anche un
Ecocentro Mobile (sabato 13:30-15:30). Meduno e Sequals condividono un
centro in Località Solimbergo (Comune di Sequals). Montereale Valcellina
ha due centri (stesso indirizzo di quello già usato per Andreis in Zona
Industriale/Grizzo, più uno a San Leonardo, entrambi citati nella nota).
Per gli altri comuni di questo lotto i PDF originali non sono più
disponibili in sessione (solo Tramonti di Sopra/Sotto e Pordenone-def
sono sopravvissuti alla compattazione) — indirizzo e orari riportati sono
quelli raccolti durante la trascrizione originale dei sub-agenti/lettura
diretta, materiali elencati con la stessa lista standard già usata per
gli altri centri GEA di questo progetto (Andreis, Budoia) quando il
dettaglio specifico non era più recuperabile testualmente.

Verifica finale: `node --check` e `npx tsc --noEmit` puliti; harness
Node isolato sulla sezione GEA → **24 comuni**, tutte le nuove date senza
duplicati, ordine cronologico stretto rispettato, tipi rifiuto validi
(controllato su tutti e 13 i nuovi array, incluse le due zone di Maniago
e Montereale). **Non ancora eseguito un ingest reale da GitHub Actions
con questi comuni inclusi.**

## Maree — nuova pagina dedicata, osservate + previste (02/10/2026)

Richiesta dall'utente il 13/09/2026 (annotata sotto "Idee future"), ripresa
il 02/10/2026. Prima di scrivere qualsiasi codice, ricerca approfondita
delle fonti dati reali — nessuna ipotizzata, tutte verificate
concretamente — perché per le maree (a differenza di quasi tutti gli
altri moduli) **non esiste una singola fonte italiana ufficiale e
gratuita con dati sia osservati che previsti e sempre aggiornati**:

1. **CNR-ISMAR** (prima ipotesi) — scartato: statico, fermo al
   2015-2019 (confermato da due screenshot forniti dall'utente), solo
   Trieste, nessuna API.
2. Le **"Previsioni di marea per il Golfo di Trieste"** dell'Università
   di Trieste (ARTS repository, Stravisi poi Cirilli & Bussi) — scartate:
   PDF annuale statico, solo Trieste, stessa linea di ricerca di sopra.
3. **Maree osservate oggi** — soluzione trovata **senza bisogno di una
   nuova fonte esterna**: la stessa API Protezione Civile FVG già usata
   per il "Livello mare" in tempo reale (vedi riga tabella sopra) ha,
   oltre a `/sensors/{id}/measures/latest` (già usato), anche
   `/sensors/{id}/measures` **senza** `/latest` — scoperto per tentativi,
   non documentato da nessuna parte. Restituisce l'intera serie della
   giornata corrente (un punto ogni 15 minuti, dalle 00:00 di oggi) per
   lo stesso sensore `LIV_MARE_IGM42`, confermato presente con lo stesso
   id (86) su tutte e 3 le stazioni costiere (Trieste 502, Grado 68,
   Lignano 77) interrogando direttamente `/stations/{id}/sensors` per
   ciascuna. I picchi di alta/bassa marea effettivamente registrati si
   calcolano confrontando ogni punto della serie con il precedente e il
   successivo (massimo/minimo locale) — vedi `trovaPicchiMarea()` in
   `ingest-light.mjs`.
4. **Maree previste** — nessuna fonte ufficiale/gratuita trovata con
   previsioni astronomiche aggiornate per queste 3 località specifiche.
   Valutata anche **WorldTides.info** (API a pagamento, 100 crediti
   gratuiti poi minimo $4.99/mese — sarebbe stata la prima fonte a
   pagamento del progetto). L'utente ha scelto invece di procedere con
   **tide-forecast.com** ("procedi con lo scraping", 02/10/2026): sito
   commerciale senza API pubblica, ma con pagine dedicate esatte per
   Trieste (`/tide/Trieste-Italy/tide-times`), Grado
   (`/tide/Grado-1/tide-times`) e Lignano
   (`/tide/Lignano-Sabbiadoro/tide-times`). Verificato — importante,
   perché cambia la valutazione di fragilità iniziale — che ciascuna
   pagina incorpora in uno `<script>` un oggetto JS strutturato
   (`window.FCGON = {...}`) con gli stessi dati della tabella HTML
   visibile (`tideDays[].tides[]`, ognuno con `timestamp`/`height`/
   `type: "high"|"low"|null`): si estrae con una regex ancorata al
   delimitatore di chiusura dello script (`//]]>`) + `JSON.parse`, **non**
   un vero parsing del DOM/selettori CSS — molto più robusto di quanto
   temuto all'inizio. Schema e freschezza del dato (`tideDays[0].date` =
   oggi, `serverTime` coerente col footer "Generated ... UTC" della
   pagina) verificati manualmente per **tutte e 3** le località il
   02/10/2026, tramite pagina incollata per intero dall'utente (questo
   sandbox non raggiunge `tide-forecast.com` — `curl` diretto rifiutato
   dall'allowlist di rete, e `WebFetch` non riusciva a recuperare lo
   script, molto in fondo a una pagina lunghissima, nonostante leggesse
   correttamente altre parti della stessa pagina).
   **Rischio accettato consapevolmente**: fonte non ufficiale e non
   documentata — se tide-forecast.com cambia pagina, `ingestMareePreviste()`
   può smettere di funzionare senza preavviso. Il modulo fallisce in modo
   silenzioso (solo un `console.warn`, uno snapshot semplicemente non
   aggiornato) e non blocca gli altri moduli (`Promise.allSettled` in
   `main()`).

**Architettura, decisa con l'utente (non derivata/presunta) il 02/10/2026**:
pagina dedicata `/maree` (non un pannello homepage, a differenza di
"Livello mare") — raggiungibile da `/ambiente`, stesso punto d'accesso di
"Terremoti`. Per ciascuna delle 3 stazioni, **due blocchi separati** (non
un'unica lista cronologica mescolata): "Oggi (osservato)" e "Prossimi
giorni (previsione)" — per non confondere un dato ufficiale già misurato
con una previsione di una fonte commerciale terza. Due snapshot Supabase
distinti per stazione, categoria **`maree`** (nuova, diversa da `mare`
che resta il livello mare in tempo reale): `maree-osservate:{slug}` e
`maree-previste:{slug}` (`slug` ∈ `trieste`/`grado`/`lignano`, stessi usati
da `mare:{slug}`).

Componenti: `MareePage.tsx` (nuovo), route `app/maree/page.tsx` (nuovo),
voce "Maree" aggiunta a `AmbientePage.tsx`. Ingestione: `ingestMareeOsservate()`
+ `ingestMareePreviste()` in `ingest-light.mjs`, registrati in `main()`
subito dopo `ingestMare()`.

Verifica eseguita: `node --check` su `ingest-light.mjs` e
`npx tsc --noEmit` sull'intero progetto, entrambi puliti. **Non ancora
verificato**: un `next build` completo (questo sandbox non raggiunge
Google Fonts, usati in `app/layout.tsx` — limite di rete del sandbox,
non del codice: funzionerà in build reale su Vercel/CI, con rete
completa), un ingest reale da GitHub Actions con questi due nuovi moduli,
e naturalmente nessuna conferma visuale su browser vero (nessun accesso a
un browser in questa sessione) — da fare al primo giro utile.

## Maree — grafico "Andamento di oggi" (02/10/2026, stesso giorno)

Richiesto dall'utente subito dopo la consegna della pagina `/maree` sopra:
un grafico dell'andamento del livello del mare della giornata in corso,
per le 3 stazioni insieme. Due decisioni prese **con l'utente** prima di
scrivere codice (`AskUserQuestion`): un unico grafico con le 3 stazioni
sovrapposte (non 3 mini-grafici separati), e la curva osservata finora
sovrapposta a quella prevista per il resto della giornata (tratto
continuo → tratteggiato), non le due cose separate.

Nessuna nuova fonte dati: sia l'osservato (API PC FVG) sia il previsto
(FCGON di tide-forecast.com) restituivano già, nelle chiamate esistenti,
molti più punti di quelli usati finora — i soli picchi. Aggiunta ai due
snapshot (additiva, non rimuove nulla di già usato dai blocchi "Oggi
(osservato)"/"Prossimi giorni" sopra): `serie` (curva completa di oggi,
osservata, in `maree-osservate:{slug}`) e `serieOggi` (curva completa di
oggi, prevista, in `maree-previste:{slug}`).

**Bug reale trovato e corretto mentre si lavorava su questo** (non
segnalato dall'utente, scoperto verificando empiricamente — non
assumendo — il fuso orario del campo `dt` dell'API PC FVG, necessario per
posizionare correttamente l'osservato sull'asse del grafico accanto al
previsto): `dt` è in realtà UTC "nudo" (es. `"2026-10-02 11:45:00"`),
mai dichiarato esplicitamente da nessuna parte. Verificato confrontando
l'ora reale con l'ultima misura di `/measures/latest` nel momento esatto
della richiesta: lo scarto tornava di soli ~15 minuti interpretando `dt`
come UTC (coerente con la cadenza di campionamento), sarebbe stato di
oltre 2 ore interpretandolo come ora locale italiana (CEST, implausibile
per un endpoint "latest"). La consegna precedente di oggi passava questo
`dt` al frontend come stringa grezza (`"YYYY-MM-DD HH:MM:SS"`, senza T/Z):
`new Date(...)` su una stringa così non ha un comportamento garantito
uguale tra i vari motori JS (interpretata come ora locale di chi esegue
il codice, non come UTC) — un bug silenzioso, mai andato in produzione
prima di essere trovato qui. Corretto con un nuovo `dtPcFvgAIso()` in
`ingest-light.mjs`, applicato a `picchi[].ora`, `aggiornato_al` e alla
nuova `serie` — tutti e tre i punti dove `dt` viene usato.

**Palette del grafico**: 3 colori categorici (Trieste/Grado/Lignano),
scelti e verificati con la skill "dataviz" di questa sessione
(`scripts/validate_palette.js`) — non i colori "zone" già esistenti nel
sito (pensati per sfondi di badge, non per tratti di linea: falliscono
i controlli di contrasto/distinguibilità testati contro le superfici
reali del sito), ma i primi 3 slot della palette categorica di
riferimento della skill, **ri-validati contro le superfici vere di
questo sito** (pannello scuro `rgb(21,51,56)`, pannello chiaro
`#FFFFFF`) anziché contro le superfici generiche di default della skill
— tutti i controlli passano in entrambi i temi. Nuovi token
`--color-serie-trieste/grado/lignano` in `globals.css` (stesso pattern
chiaro/scuro di tutti gli altri colori del sito) + `serie.*` in
`tailwind.config.ts`.

Nessuna libreria di grafici aggiunta — SVG scritto a mano
(`MareeGraficoOggi.tsx`), stesso principio "poche dipendenze" già
seguito ovunque nel progetto. Include crosshair + tooltip al passaggio
del mouse/tocco (interpolazione lineare tra i punti reali, coerente con
la linea disegnata), legenda sempre visibile con nome stazione in
testo (non solo colore — necessario perché 2 dei 3 colori non
raggiungono 3:1 di contrasto sullo sfondo chiaro, la skill richiede
un'etichetta visibile come "relief" in quel caso), ed un equivalente
testuale già disponibile nei pannelli "Oggi (osservato)"/"Prossimi
giorni" subito sotto, che fa anche da ausilio per chi usa uno screen
reader (`role="img"` + `aria-label` sul grafico che rimanda a quei
pannelli).

**Bug di idratazione React trovato e corretto durante la verifica
visiva** (non in produzione, trovato qui prima della consegna): la riga
verticale "adesso" calcolava `Date.now()` direttamente nel corpo del
componente — tra il render lato server e l'idratazione lato client
passano alcuni millisecondi, quindi i due calcoli differivano leggermente
e React segnalava un mismatch (confermato con un rendering di prova via
Chromium headless, warning "Prop did not match" in console). Corretto
spostando `adesso` in uno stato impostato solo dopo il mount (`useEffect`,
aggiornato ogni minuto) — nella pagina reale (`/maree`) il grafico non
viene comunque mai renderizzato lato server (i dati arrivano da Supabase
solo dopo il mount), quindi questo problema specifico non si sarebbe
manifestato in produzione, ma vale la pena restasse corretto per
qualunque uso futuro del componente.

Verifica eseguita (oltre a `node --check`/`npx tsc --noEmit`, già
puliti): un piccolo harness Node isolato per `trovaPicchiMarea()`,
`dtPcFvgAIso()` ed `estraiFcgon()`/estrazione di `serieOggi` su un
fixture minimo (stesso principio già usato per la sezione GEA, vedi
sopra), tutti i controlli passati; e una verifica VISIVA reale — non
solo letta nel codice — con `next dev` + Chromium headless (stesso
metodo già usato altrove in questo progetto, es. "Sessione del
28/08/2026 — Fix responsive Meteo"): una pagina di prova temporanea con
dati sintetici (non reali — Supabase non è raggiungibile da questa
sessione), screenshot di entrambi i temi, zero errori/warning React in
console dopo il fix di idratazione, hover testato esplicitamente.
Pagina di prova ed eventuali file temporanei **rimossi prima della
consegna**, non fanno parte del sito. **Non ancora verificato**: un
rendering reale con dati veri da Supabase (richiede un'esecuzione di
ingest-light.mjs mai ancora girata per questo modulo, vedi sezione
sopra) e nessuna conferma dall'utente su un browser vero.

## Colonnine elettriche (03/10/2026)

Richiesta dall'utente il 02/10/2026: "è possibile inserire una mappa di
tutte le colonnine di ricarica per macchine elettriche? Magari con il
selettore della propria posizione, per vedere le colonnine in un raggio
di 30 chilometri."

**Fonti valutate prima di scrivere codice** (per esteso nel commento
"COLONNINE ELETTRICHE" in `scripts/ingest-light.mjs`):

- **PUN** (Piattaforma Unica Nazionale, piattaformaunicanazionale.it),
  il registro ufficiale del MASE: nessuna API pubblica, sito SPA
  solo-JavaScript — scartato, non ispezionabile da questa sessione
  (nessun browser reale disponibile per leggere le sue chiamate di
  rete).
- **Estrazione di onData su GitHub**
  (`github.com/ondata/rete_ricarica_veicoli_elettrici`,
  reverse-engineering dell'API interna di PUN): il README del
  repository stesso avverte che PUN ha cambiato il metodo di
  pubblicazione e i dati "NON SONO AGGIORNATI" — scartata come fonte
  congelata.
- **OpenChargeMap** (openchargemap.org): registro globale comunitario +
  import di fonti aperte dove disponibili, API REST gratuita (richiede
  una chiave personale gratuita, registrata dall'utente su
  openchargemap.org/site/developerinfo) con query nativa per raggio di
  distanza. **Scelta come fonte**, con un limite dichiarato onestamente
  in UI: un campione reale testato il 02/10/2026 (10 colonnine entro
  ~12 km da Trieste/Grado, richiesta fatta dall'utente dal proprio
  browser e incollata qui — questo sandbox non riesce a raggiungere
  l'API, né direttamente né via WebFetch, robots.txt disallow) mostra
  `DateLastVerified` compresi fra il 2015 e il 2023, nessuna nel
  2024-2026 — il dato è probabilmente incompleto per le installazioni
  più recenti. Per questo ogni colonnina in UI mostra la propria data
  di verifica, invece di dare un'impressione di completezza non
  verificata.

**Cosa è verificato e cosa no**: il formato di `/v3/poi` (compact=true)
è verificato sul campione reale sopra — tutti i nomi di campo usati nel
codice (`AddressInfo`, `Connections`, `NumberOfPoints`, `UsageCost`,
`DateLastVerified`...) vengono da lì. Il formato di `/v3/referencedata`
(usato solo per risolvere `OperatorID`/`ConnectionTypeID`/`UsageTypeID`/
`StatusTypeID` in etichette leggibili come "Enel X" o "CCS") **non** è
stato verificato con una richiesta reale in questa sessione — quell'unico
endpoint non è mai stato raggiungibile. Il codice degrada senza errori
se la forma non corrisponde a quella documentata da OpenChargeMap:
mostra l'ID numerico (es. "Tipo #33") al posto dell'etichetta. **Da
confermare dopo il primo run reale** se le etichette compaiono come
previsto o restano agli ID grezzi.

Allo stesso modo, la geocodifica per la ricerca manuale di una
località (Nominatim/OpenStreetMap, vedi sotto) non è stata verificata
con una richiesta reale in questa sessione (anche questo endpoint non
era raggiungibile) — è però un'API pubblica stabile e documentata da
oltre un decennio, il codice resta comunque difensivo (nessun
risultato se la forma non torna, nessun crash).

**Area coperta**: lo stesso bounding box "FVG + margine" già usato per
i Terremoti (`INGV_BBOX` in `scripts/ingest-light.mjs`) — il margine
serve perché il selettore "colonnine entro N km dalla mia posizione"
deve funzionare anche vicino al confine regionale. L'API OpenChargeMap
non ha una ricerca per rettangolo verificata in questa sessione:
interrogata con un cerchio (centro + raggio 120 km, abbastanza grande
da contenere per intero il bounding box), poi filtrata di nuovo lato
nostro sul rettangolo esatto. `maxresults=2000` non verificato contro
la reale dimensione del dataset FVG — se i log di un'esecuzione
mostrano sistematicamente *esattamente* 2000 risultati, l'API sta
probabilmente troncando (serve aumentare il valore o aggiungere
paginazione).

**Decisioni confermate dall'utente** (`AskUserQuestion`, 02-03/10/2026):
procedere con OpenChargeMap nonostante il limite di aggiornamento,
etichettando chiaramente ogni colonnina con la propria data di verifica;
pagina dedicata (non un pannello homepage); selettore di posizione sia
automatico (geolocalizzazione del browser) sia manuale (ricerca
testuale), entrambi disponibili insieme.

**Componenti**: `ingestColonnineElettriche()` in
`scripts/ingest-light.mjs` (nuovo modulo, snapshot
`colonnine-elettriche:fvg`) · `lib/colonnineElettriche.ts` (tipi +
`distanzaKm()` haversine + `cercaLocalita()` via Nominatim, chiamata
diretta dal browser come già fatto per Autobus) ·
`components/ColonnineElettricheMap.tsx` (mappa Leaflet, stesso pattern
di `TerremotiMap.tsx`/`AviazioneMap.tsx` — marker colorati per stato
operativo: verde=operativa, rosso=non operativa, grigio=stato non
noto; cerchio del raggio scelto intorno alla posizione) ·
`components/ColonnineElettrichePage.tsx` (pagina dedicata `/colonnine-elettriche`,
mappa + elenco testuale affiancati, stesso pattern di
`TerremotiPage.tsx`) · `components/ColonninePanel.tsx` (riassunto con
conteggio totale + link, integrato in `ViabilitaPage.tsx` — vedi nota
subito sotto sull'hub).

**Hub di partenza**: inizialmente collegata da Trasporti (scelta di
questa sessione, non chiesta esplicitamente), **spostata a Viabilità lo
stesso giorno su richiesta diretta dell'utente** dopo aver visto la
pagina in produzione — `ColonninePanel.tsx` è lo stesso componente,
solo importato da `ViabilitaPage.tsx` invece che da `TrasportiPage.tsx`,
e il link "←" nella pagina dedicata punta a `/viabilita`.

Serve una variabile d'ambiente facoltativa, `OPENCHARGEMAP_API_KEY`
(GitHub Secret, vedi `.env.example` per i dettagli) — se manca, solo
questo modulo si salta con un avviso, non blocca il resto del sito.

**Verificato**: `node --check`/`npx tsc --noEmit` puliti; harness Node
isolato sulla logica di trasformazione dei dati, contro il campione
reale incollato dall'utente (incluso il caso limite "nessuna
referencedata disponibile", che degrada correttamente a "Tipo #NN");
verifica visiva reale (screenshot, non solo lettura del codice) con
`next dev` + Chromium headless e dati sintetici basati sullo stesso
campione reale — mappa, marker colorati per stato, cerchio del raggio,
popup con tutti i dettagli, ed elenco ordinato per distanza tutti
confermati funzionanti, zero errori console (a parte i consueti blocchi
di rete di questo sandbox verso font Google e tile OpenStreetMap).
Pagina di prova rimossa prima della consegna, non fa parte del sito.

**Fix reale trovato dopo la consegna (03/10/2026, stesso giorno)**:
l'utente aveva impostato `OPENCHARGEMAP_API_KEY` come GitHub Secret,
ma il modulo continuava a saltarsi con l'avviso "manca
OPENCHARGEMAP_API_KEY nell'ambiente" — scoperto grazie al log reale
dell'esecuzione incollato dall'utente, non da un'ipotesi. Causa: un
secret salvato su GitHub non diventa automaticamente una variabile
d'ambiente per uno step del workflow — va dichiarato esplicitamente nel
blocco `env:` del file YAML, e quello nuovo non c'era (a differenza di
`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`, già presenti). Corretto in
`.github/workflows/ingest-light.yml`.

**Non ancora verificato**: un'esecuzione reale di
`ingestColonnineElettriche()` da GitHub Actions con la chiave
effettivamente ricevuta (il fix sopra non è stato ancora confermato da
un'esecuzione reale al momento di questa nota); se la risoluzione delle
etichette leggibili via `/v3/referencedata` funziona come previsto; se
`maxresults=2000` è sufficiente per l'intero dataset FVG;
geolocalizzazione e ricerca manuale su un browser reale dell'utente
(incluso il prompt di permesso del browser, che questa sessione non può
testare).

## Multilingua — Fase 1: infrastruttura + inglese (03/10/2026)

Richiesta dell'utente: tradurre il sito in più lingue (inglese, tedesco,
sloveno, croato — annotata come idea il 29/09/2026, vedi anche
`claude/fvgmonitor-stato.md`), una lingua alla volta. Tre decisioni
architetturali confermate con l'utente prima di scrivere codice
(`AskUserQuestion`):

1. **Cosa si traduce**: solo l'interfaccia (header, menu, footer, guscio
   della homepage), NON i dati che arrivano da fonti esterne (notizie,
   bollettini meteo, eventi, traffico, ecc.) — tradurli in automatico
   non sarebbe affidabile e andrebbe rifatto ad ogni aggiornamento della
   fonte.
2. **Prima lingua**: inglese.
3. **Indirizzi**: l'italiano resta SENZA prefisso (es. `/maree`, uguale
   a prima — nessun link esistente si rompe), le altre lingue hanno il
   prefisso (es. `/en/maree`).

**Libreria**: [`next-intl`](https://next-intl.dev) (v4.14.9, già
presente come dipendenza nel progetto). Prima di scrivere qualsiasi
file, API verificata leggendo direttamente i file `.d.ts` del pacchetto
installato in `node_modules/next-intl/dist/types/` (stessa disciplina
di "verifica diretta, non per sentito dire" già seguita per le fonti
dati) — non fidandosi di esempi trovati online, che spesso si
riferiscono a versioni diverse. Due cose scoperte così che una guida
generica avrebbe fatto sbagliare:
- **`hasLocale` non esiste in questa versione**: molti esempi recenti
  di next-intl usano una funzione `hasLocale` per validare il locale
  richiesto — cercata in tutti i file di tipo del pacchetto, l'unica
  occorrenza è interna a un modulo non esportato (`extractor/utils`),
  non è un export pubblico di `next-intl`/`next-intl/server` in
  questa versione. La validazione in `i18n/request.ts` è quindi scritta
  a mano (`routing.locales.includes(...)`).
- **Solo `next-intl/plugin` ha un export CommonJS**: `next.config.js` è
  un file `.js` caricato da Next.js con `require()` nativo di Node, non
  con un bundler — confermato sul `package.json` del pacchetto che
  SOLO l'entry point `./plugin` ha un ramo `"require"` oltre a
  `"import"`; tutti gli altri (`.`, `./server`, `./routing`,
  `./navigation`...) sono ESM-only e vanno importati solo dai file che
  Next.js stesso compila (`i18n/*.ts`, `middleware.ts`), mai da
  `next.config.js`.

**File nuovi**:
- `i18n/routing.ts` — configurazione centrale: `defineRouting({locales:
  ["it","en"], defaultLocale: "it", localePrefix: "as-needed"})`.
- `i18n/navigation.ts` — `Link`/`usePathname`/`useRouter`/`getPathname`
  locale-aware, da usare al posto di `next/link` nei componenti
  condivisi.
- `i18n/request.ts` — risolve il locale della richiesta corrente e
  carica il dizionario giusto (`messages/it.json` o `messages/en.json`).
- `middleware.ts` — instrada le richieste in base al locale (redirect
  automatico alla lingua del browser al primo accesso se diversa
  dall'italiano, vedi sotto).
- `messages/it.json`, `messages/en.json` — dizionari per i testi
  dell'interfaccia (header, menu, footer, guscio homepage).
- `components/LanguageSwitcher.tsx` — due pulsanti IT/EN nell'header,
  accanto al cambio tema.

**File ristrutturati**: tutte le 50 cartelle di pagina sotto `app/`
(tutte tranne `api/`) spostate dentro `app/[locale]/` — segmento
dinamico richiesto da next-intl per sapere in che lingua rendere ogni
pagina. `app/api/` e `app/globals.css` restano al livello originale
(le API non vanno prefissate per lingua). `app/layout.tsx` →
`app/[locale]/layout.tsx`: `lang` dell'`<html>` ora dinamico (prima
fisso `"it"`), avvolto in `NextIntlClientProvider` per rendere le
traduzioni disponibili ai componenti client, resto invariato (font,
Google Analytics, script tema chiaro/scuro, skip link). `app/page.tsx`
→ `app/[locale]/page.tsx`: diventata async per usare le traduzioni
server-side; solo le etichette di contorno (titolo invisibile, titoli
dei riquadri, sezione "Ambiente") sono tradotte — i pannelli importati
(`MeteoOverview`, `NotiziePanel`, ecc.) restano invariati, con
contenuto in italiano in entrambe le lingue.

**Componenti tradotti**: `TopHeader.tsx` (voce "Tutta la regione",
etichetta di navigazione, orologio con formato data localizzato —
`en-GB` per l'inglese), `Footer.tsx` (link "Registro modifiche"),
`MenuHamburger.tsx` (12 voci di menu + etichette apri/chiudi),
`ThemeToggle.tsx` (etichette del pulsante tema). Tutti e quattro usano
ora `Link`/`usePathname` di `i18n/navigation.ts` invece di `next/link`,
così la navigazione interna nell'header/menu/footer mantiene il
prefisso di lingua attivo (da `/en/...` si resta su `/en/...`, non si
torna all'italiano cambiando pagina).

**Le altre ~50 pagine** (contenuto di ciascuna sezione — Meteo, Sanità,
Viabilità, Colonnine elettriche, ecc.) **non sono ancora tradotte**:
raggiungibili sotto `/en/...` (es. `/en/viabilita`), mostrano la
stessa interfaccia inglese di contorno (header/menu/footer) ma il
contenuto interno della pagina resta in italiano — compresi i link di
breadcrumb (`← Viabilità`) che restano puntati all'indirizzo italiano.
Scelta deliberata per questa prima fase, non un bug: tradurre tutte le
pagine di contenuto è un lavoro grande, da fare incrementalmente in
sessioni successive.

**Rilevamento automatico della lingua**: `next-intl` rileva la lingua
preferita dal browser (header `Accept-Language`) al primo accesso —
scoperto verificando con Playwright un contesto browser con lingua
inglese: la richiesta a `/` viene reindirizzata a `/en` automaticamente
(comportamento di default della libreria, non disattivato: sembra
utile per i nuovi visitatori non italiani). Un browser configurato in
italiano continua a vedere `/` senza redirect, come sempre. La scelta
fatta cliccando il selettore resta salvata in un cookie
(`NEXT_LOCALE`) per le visite successive.

**Dettaglio tecnico sul selettore di lingua**: next-intl, quando il
`Link` riceve una prop `locale` esplicita (come fa
`LanguageSwitcher.tsx` per passare da IT a EN e viceversa), genera
SEMPRE un URL con prefisso — anche per l'italiano, che normalmente non
ne ha (`/it/viabilita` invece di `/viabilita`). Non è un bug: è un
comportamento intenzionale della libreria stessa (commento nel codice
sorgente, riferito a un problema noto quando si cambia lingua),
compensato dal middleware che reindirizza subito `/it/...` alla sua
forma canonica senza prefisso `/...` — un redirect in più, invisibile
all'utente, verificato con un test Playwright che segue la catena di
richieste di rete fino all'URL finale.

**Verificato**: `npx tsc --noEmit` pulito; `next build` non eseguibile
in questo sandbox per lo stesso limite di rete già noto verso i font
Google (non scarica i font al momento della build, fallisce prima di
arrivare al resto — vedi "Resilienza di rete" sopra), quindi la verifica
è stata fatta con `next dev` + richieste HTTP dirette + Chromium
headless via Playwright: homepage e pagine di contenuto interrogate in
italiano e inglese (codici di stato, `lang` dell'`<html>`, testi
tradotti presenti), screenshot reali di homepage IT, homepage EN, menu
EN aperto, pagina Colonnine elettriche in EN; selettore di lingua
testato con un click reale seguendo la richiesta di rete fino al
redirect finale; console del browser controllata su più pagine in
entrambe le lingue — zero errori applicativi (solo i consueti blocchi
di rete del sandbox verso font Google/Supabase, non imputabili a questo
lavoro).

**Non ancora fatto**: traduzione del contenuto interno delle ~50 pagine
di sezione; tedesco, sloveno e croato (una lingua alla volta, come
deciso con l'utente); verifica in un browser reale dell'utente (questa
sessione ha verificato solo con Chromium headless in sandbox).

### Fix reale — build di produzione rotta su Vercel (03/10/2026, stesso giorno)

L'utente ha incollato il log reale di una build Vercel fallita subito
dopo la consegna della Fase 1: **ogni** pagina del sito falliva in fase
di "Generating static pages" con un errore generico (solo un digest
esadecimale tipo `80808467`, nessun messaggio — un errore inghiottito
da React durante il prerendering statico in produzione). Mai riprodotto
da questa sessione con `next dev` (sempre usato per verificare la Fase
1, zero errori), perché `next dev` renderizza sempre dinamicamente e
non passa mai dal percorso di generazione statica che ha rotto la
build.

**Causa**: la prima versione di `app/[locale]/layout.tsx` includeva
`generateStaticParams()` per pre-generare `/it` ed `/en` come pagine
statiche al momento della build — un'ottimizzazione che next-intl
consiglia quando l'app lo permette. Ma **ogni pagina di questo sito
legge dati live da Supabase a ogni richiesta** (meteo, allerte,
viabilità, colonnine elettriche, ecc.): non è mai stata un'app
renderizzabile staticamente, nemmeno prima della Fase 1 — tentare di
pre-generarla staticamente ora che next-intl lo rendeva possibile
(tecnicamente) ha fatto fallire il prerendering di tutte le pagine.

**Fix**: rimossa `generateStaticParams()`. Il segmento `[locale]` torna
a essere renderizzato dinamicamente per ogni richiesta — stesso
comportamento di sempre, stesso comportamento già verificato con `next
dev`. Nessuna perdita di funzionalità: l'ottimizzazione che
`generateStaticParams` avrebbe dato (pagine pre-generate, servite
all'istante) non si applicava comunque a un sito con dati sempre
diversi a ogni richiesta.

**Verificato**: non essendo possibile eseguire `next build` in questo
sandbox (font Google bloccati dal proxy di rete, limite preesistente,
vedi sopra), la sessione ha isolato il problema creando una copia
temporanea del progetto con i font Google temporaneamente disattivati
(solo nella copia di prova, mai nel progetto consegnato) per eseguire
una build di produzione reale senza l'ostacolo di rete estraneo. Con
`generateStaticParams` ancora presente, la build falliva con lo stesso
tipo di errore digest visto nel log dell'utente; rimossa la funzione,
`next build` sulla stessa copia ha completato con successo
(`✓ Compiled successfully`, tutte le ~50 pagine × 2 lingue elencate
come `ƒ (Dynamic)` invece di tentare la generazione statica) — stessa
causa, stesso fix, confermati su una build di produzione reale. Dopo il
fix, ri-verificato anche con `next dev` (homepage e pagine di contenuto
in entrambe le lingue, tutte 200).

### Fix reale #2 — la build restava rotta per una parte delle pagine (03/10/2026, stesso giorno, dopo il fix sopra)

L'utente ha incollato un **secondo** log reale di build Vercel, su un
commit successivo a quello del fix sopra: la build falliva di nuovo in
"Generating static pages" con lo stesso tipo di errore a digest
(`80808467`, `3135806488`), ma su un numero di pagine più piccolo e
diverso da quello del primo log (54 invece di 156) — segno che il primo
fix aveva funzionato solo in parte, non che fosse sbagliato.

**Causa**: rimuovere `generateStaticParams()` evita che Next.js tenti
di pre-generare le combinazioni lingua × percorso in anticipo, ma da
solo **non** rende automaticamente dinamica ogni pagina sotto
`[locale]`. Senza quella funzione, Next.js decide la staticità di
ciascuna pagina individualmente, in base a cosa quella pagina usa
(funzioni esplicitamente dinamiche come `cookies()`/`headers()`,
opzioni di `fetch`, ecc.) — e le pagine di questo sito leggono dati
tramite il client Supabase, che a Next.js non segnala in modo esplicito
"questa pagina è dinamica". Risultato: alcune pagine venivano comunque
scelte per un tentativo di pre-generazione statica in build, che
falliva con lo stesso errore a digest del primo log.

Verificato leggendo direttamente il codice sorgente installato di
Next.js (`node_modules/next/dist/build/utils.js`, funzioni
`collectGenerateParams` e dentro `isPageStatic`): la configurazione di
route segment `dynamic` (lo stesso meccanismo già usato in questo
progetto per le API, es. `app/api/treni/[tipo]/[stazione]/route.ts`)
viene raccolta attraversando l'albero delle rotte dal layout più esterno
verso le pagine figlie, e il primo valore trovato per `dynamic` **non
viene più sovrascritto** da quelli trovati più in profondità — quindi un
`export const dynamic = "force-dynamic"` dichiarato nel layout si
applica automaticamente a ogni pagina sotto di esso, senza doverlo
ripetere in ciascuna. Non una deduzione da un blog: letto direttamente
nel codice che Next.js esegue durante `next build`.

**Fix**: aggiunta `export const dynamic = "force-dynamic";` in
`app/[locale]/layout.tsx`. Ora **ogni** pagina sotto `[locale]` è
esplicitamente dinamica, senza eccezioni e senza bisogno di dichiararlo
pagina per pagina — coerente con la natura reale del sito (dati live a
ogni richiesta, mai una build statica).

**Verificato**: stessa tecnica del fix precedente — copia temporanea
del progetto con i font Google disattivati solo lì, `next build`
eseguito su quella copia. Risultato: `✓ Compiled successfully`,
`Generating static pages (3/3)` (solo la pagina 404 e le due shell
interne, non le pagine di contenuto), e **tutte** le ~50 pagine di
contenuto (homepage inclusa) elencate come `ƒ (Dynamic)` — nessun
tentativo di generazione statica residuo. Copia di prova eliminata
subito dopo la verifica.

**Ma la build su Vercel continuava a fallire comunque, identica — vedi
"Fix reale #3" sotto: il vero problema non era qui.**

### Fix reale #3 — la causa vera: vecchie cartelle `app/` mai cancellate dal repository (03/10/2026, stesso giorno, dopo due fix che non bastavano)

L'utente ha rifatto il deploy col fix #2 applicato (confermato: il file
su GitHub conteneva davvero `export const dynamic = "force-dynamic"`,
verificato leggendo direttamente il repository) — build identica a
prima, stessi due digest, stesse ~50 pagine. Il fix #2 era corretto ma
irrilevante: il vero problema non era dentro `app/[locale]/`.

**Causa**: quando questa sessione ha ristrutturato `app/` in
`app/[locale]/` per il multilingua, lo ha fatto pulito **nella propria
copia locale di lavoro** — ma ha sempre consegnato il risultato come
tarball, e un tarball aggiunge/sovrascrive file, non cancella mai
quelli che non contiene. Il repository reale dell'utente non aveva
mai, in nessuna consegna precedente, rimosso le vecchie 50 cartelle
pre-multilingua (`app/affittacamere/`, `app/calcio/`, ... `app/webcam/`)
né il vecchio `app/layout.tsx`/`app/page.tsx` — coesistevano, invisibili
a questa sessione, fianco a fianco con `app/[locale]/...`. Ogni fix
precedente lavorava solo dentro `app/[locale]/`, quindi non aveva
alcun effetto su quelle vecchie pagine duplicate.

Perché falliva: i componenti condivisi (header, footer, menu — vedi
Fase 1 multilingua sopra) usano `useTranslations()`/`useLocale()` di
next-intl, disponibili solo dentro `NextIntlClientProvider` — fornito
dal nuovo `app/[locale]/layout.tsx`, ma non dal vecchio `app/layout.tsx`,
mai toccato. Quando Vercel tentava di generare le vecchie pagine
duplicate (che usano ancora il vecchio layout), quei componenti
andavano in crash in modo generico — stesso errore, stessi due digest,
su ogni pagina, perché è lo stesso bug strutturale ovunque, non un bug
per singola pagina.

**Perché non l'ho visto prima**: questa sessione lavora sempre nella
propria copia locale del progetto, mai nel repository reale
dell'utente — e lì le vecchie cartelle non sono mai esistite (la
ristrutturazione è stata fatta pulita, con spostamento vero). Solo
leggendo direttamente il contenuto del repository GitHub reale
(`FVG-codex/FVG-Monitor`) è emerso che conteneva ancora tutte le
vecchie cartelle.

**Fix**: nessun file da consegnare questa volta — un comando `git rm`
sul repository per cancellare le vecchie cartelle duplicate (elenco
completo dato all'utente in chat), poi commit e push.

**Lezione operativa per questa sessione**: una consegna a tarball non
sostituisce mai un progetto, lo somma. Quando una ristrutturazione
sposta o rinomina file/cartelle, cancellarli dal lato del progetto
consegnato in questa sessione non basta — vanno cancellati anche sul
repository reale dell'utente, esplicitamente, con un comando dedicato
(`git rm`), altrimenti restano lì invisibili a questa sessione e
continuano a convivere con la versione nuova.

## Multilingua — Fase 2: tedesco (05/10/2026)

Dopo aver completato (stessa sessione, tappe 4-7, dettagli completi in
`claude/fvgmonitor-stato.md`) la traduzione in inglese del testo fisso
di tutte le 35 pagine di contenuto, l'utente ha chiesto di procedere
con il tedesco, applicando "lo stesso criterio" già concordato in
precedenza (vedi sopra): solo testo fisso dell'interfaccia, dati da
fonti esterne sempre in italiano, uguale per ogni lingua futura.

**Cosa cambia aggiungendo una terza lingua**: `i18n/routing.ts` ora
dichiara `locales: ["it", "en", "de"]` (prima solo `["it", "en"]`);
`components/LanguageSwitcher.tsx` ha un terzo pulsante "DE". Creato
`messages/de.json`, stessa identica struttura a chiavi di
`messages/it.json`/`messages/en.json` (40 namespace, 459 stringhe
foglia — verificato con un confronto Python albero-per-albero: zero
chiavi mancanti o in più, stesso set esatto di placeholder ICU
`{count}`/`{luogo}`/`{provincia}`/ecc. per ogni chiave, nessuna
discrepanza).

**Criterio per nomi propri/istituzioni** (lo stesso già in vigore per
l'inglese, ora verificato anche sistematicamente con uno script che
confronta `it.json` ed `en.json` chiave per chiave per isolare i valori
lasciati identici in entrambe le lingue): nomi di marchi/istituzioni
("Trieste Airport", "OSMER ARPA FVG", "Protezione Civile FVG", "ISTAT",
"InfoViaggiando", "MIMIT", "TGR FVG", "Affittacamere", "Alberghi
Diffusi", "Bed & Breakfast") restano identici anche in tedesco. Il nome
della regione **"Friuli Venezia Giulia" resta non tradotto anche in
tedesco** (non "Friaul-Julisch Venetien", l'esonimo tedesco pur
corretto): scelta deliberata per coerenza con i nomi di comune/provincia
(Trieste, Gorizia, Udine, Pordenone), che arrivano da `lib/province.ts`
e da altri file `lib/*.ts` non legati al locale — quei nomi restano
sempre in italiano in qualunque lingua dell'interfaccia, quindi usare
l'esonimo tedesco solo per il nome della regione avrebbe reso il testo
incoerente ("Provinz Trieste" accanto a "Friaul-Julisch Venetien").
Stessa logica andrà applicata a sloveno/croato quando arriveranno.

**Nuovo file condiviso — `lib/intlLocale.ts`**: con tre lingue il
ternario `locale === "en" ? "en-GB" : "it-IT"`, ripetuto finora in una
quindicina di punti del codice (ogni pagina con una data formattata in
modo locale-aware), non basta più. Centralizzata in un'unica funzione
`intlLocale(locale)` che mappa `it`→`it-IT`, `en`→`en-GB`, `de`→`de-DE`
(con fallback a `it-IT`): aggiornati tutti i 14 file che usavano quel
ternario (`TopHeader.tsx` e le pagine di contenuto con una data/ora
formattata — Terremoti, Tennis, Baseball, Calcio, Maree, Farmacie,
Eventi, Sci, Colonnine elettriche, Rifiuti + calendario Trieste,
StrutturaTipoPage) per usare la funzione condivisa invece del ternario
a due rami. Aggiungere sloveno/croato in futuro significherà aggiungere
una riga a questa mappa, non toccare di nuovo ogni componente.

Trovato e corretto nello stesso giro un ternario binario equivalente
ma indipendente, in `app/[locale]/layout.tsx` (`generateMetadata`):
la `description` dei metadati usava `locale === "en" ? ... : ...`
(niente per il tedesco, sarebbe ricaduto sull'italiano) — sostituito
con una mappa `Record<string, string>` con fallback all'italiano.

**Verificato**: `tsc --noEmit` pulito; validità JSON dei tre file
messages; confronto automatico di struttura chiavi e placeholder ICU
fra `en.json` e `de.json` (zero differenze); una `next build` reale
completata con successo in una copia temporanea (stesso escamotage
font-Google-disattivati già in uso in questo progetto); un `next dev`
reale con richieste HTTP dirette su un campione ampio di pagine (home,
Veterinari, Sci, Piste ciclabili, Rifiuti, Sanità, Viabilità, Turismo,
Meteo, Farmacie, Calcio, Eventi, Terremoti, Maree, Colonnine elettriche)
in tutte e tre le lingue — tutte 200, log del dev server pulito;
verificato nell'HTML grezzo che il selettore di lingua marchi "DE" come
`aria-current` sulle pagine tedesche, che il namespace `chrome` tedesco
sia effettivamente quello incorporato nella pagina, e che il rendering
di `t.rich()` con i tag `<strong>` (già introdotto per l'inglese in
Piste Ciclabili) funzioni identico in tedesco. **Da confermare
dall'utente dopo il prossimo deploy**: che le pagine mostrino il
tedesco corretto in produzione con dati reali (stesso limite di sempre:
questo sandbox non raggiunge Google Fonts/Supabase per una verifica
end-to-end identica a produzione).

## Farmacie — nuova sotto-sezione "Farmacie aperte domenica" (20/12/2026)

Richiesta dall'utente: una terza pagina sotto `/farmacie` (accanto a
"Tutte le farmacie" e "Farmacie di turno") che mostri quali farmacie sono
aperte **questa domenica**, passando automaticamente alla domenica
successiva il lunedì dopo (es. visitata il 20/12, domenica, mostra le
aperture di oggi fino a mezzanotte; dal 21/12 in poi mostra quelle del
27/12, finché non arriva quella data).

**Verifica preliminare del dataset (decisiva per la progettazione)**:
prima di scrivere codice, interrogato dal vivo (bridge browser collegato
al computer dell'utente) il dataset Socrata "Farmacie di turno" usato
già da `/farmacie-di-turno` — vedi nota in `ingestFarmacie()`,
`scripts/ingest-light.mjs`. Confermato interrogando TUTTE le fasce
orarie (fino all'indice 16, non solo l'indice 0 come documentato finora)
che la finestra dati è davvero solo "oggi + un po' di domani": nessun
record, su 417 farmacie, ha mai una data oltre "domani" in nessuna delle
sue fasce. **Non esiste quindi una programmazione settimanale
anticipata**: l'elenco delle farmacie aperte una domenica futura (es. a
più di un giorno di distanza) non esiste da nessuna parte, nemmeno sui
sistemi della Regione, fino a quando quel giorno non arriva (si popola
la sera prima o la notte stessa, osservato empiricamente).

**Posta la domanda esplicitamente all'utente** (non una scelta
tecnica arbitraria: cambia cosa vede chi visita la pagina da lunedì a
sabato) prima di costruire: come comportarsi nei giorni in cui il dato
vero non esiste ancora. Scelta dell'utente: mostrare un avviso onesto
("non ancora pubblicato dalla Regione") con la data corretta già
calcolata, mai un dato inventato o preso in prestito dalla domenica
scorsa (la rotazione cambia di settimana in settimana — usare l'ultima
domenica reale rischierebbe di mandare qualcuno a una farmacia chiusa).

**Costruito, nessuna modifica all'ingestione**: la sotto-sezione riusa
la stessa snapshot Supabase "farmacie" già aggiornata ogni 15 minuti da
`ingestFarmacie()` — nessun nuovo Cron Job, nessuna nuova tabella.
Logica tutta lato frontend:

- `prossimaDomenicaEuropeRome()` (nuova, `lib/farmacie.ts`): calcola la
  data della prossima domenica (oggi stessa se oggi è già domenica), in
  fuso Europe/Rome, verificata con un test standalone per tutti i 7
  giorni di una settimana campione (compreso l'attraversamento di un
  cambio di mese/anno, 28/12/2026 → 03/01/2027).
- `apertaOggi()` (nuova, `lib/farmacie.ts`): a differenza di
  `diTurnoOggi()` già esistente (solo fasce `tipo === "turno"`), conta
  QUALSIASI fascia di oggi, normale o turno — verificato sul dataset
  reale di oggi (domenica) che esistono farmacie con un vero orario
  "normale" anche di domenica (non solo quelle di turno), che andrebbero
  perse con un filtro solo-turno.
- `components/FarmaciePage.tsx` (condiviso dalle tre pagine, già
  esistente): esteso da `soloTurno: boolean` a `variante: "tutte" |
  "turno" | "domenica"`. Per `"domenica"`, confronta la data della
  snapshot (`dati.data`, cioè l'ultima volta che l'ingestione è girata)
  con `prossimaDomenicaEuropeRome()`: se coincidono mostra l'elenco
  (filtrato con `apertaOggi()`, stessi tastini provincia/comune/ricerca
  e mappa delle altre due pagine); se non coincidono mostra l'avviso con
  la data corretta, senza tastini né mappa. Quando la Regione pubblica
  il dato reale (la sera prima o la notte stessa), la normale polling
  ogni 15 minuti della snapshot lo fa comparire da solo.
- Nuova pagina `app/[locale]/farmacie-domenica/page.tsx` + nuova card
  nell'hub `/farmacie` (terza, accanto alle due esistenti) + voce in
  `lib/seo.ts` (titolo pagina + elenco route per la sitemap) + nuove
  chiavi di traduzione in tutti e 5 i file `messages/*.json` (it, en, de,
  hr, sl) — stesso schema delle chiavi `*Turno`/`*Tutte` già esistenti,
  nessuna lingua lasciata indietro.

**Verifica**: `npx tsc --noEmit` e `next build` puliti (nuova route
`/farmacie-domenica` presente nel manifest, insieme alle due esistenti),
validità JSON dei 5 file messages confermata uno per uno. Test
standalone della funzione data per tutti i 7 giorni di una settimana
campione, oltre il cambio di mese/anno. `next start` + `curl` sulle tre
pagine: stesso errore `Invalid supabaseUrl` per tutte e tre (incluse le
due NON toccate nella logica), confermando che è un limite di questa
sandbox (nessuna vera istanza Supabase raggiungibile) e non qualcosa
introdotto da questa modifica — l'HTML lato server si costruisce
comunque correttamente fino al punto in cui serve il dato reale (titolo
pagina e stato "Caricamento farmacie…" presenti). **Da confermare
dall'utente dopo il deploy**: che oggi (domenica) la pagina mostri
l'elenco reale delle farmacie aperte, e che da domani (lunedì) mostri
l'avviso "non ancora pubblicato" con la data del 27/12 — poi, sabato
sera o nella notte tra sabato e domenica, che l'elenco del 27/12 compaia
da solo senza bisogno di alcun intervento.

## Farmacie di turno — selettore Oggi/Domani (31/12/2026)

Richiesto dall'utente: nella pagina "Farmacie di turno", poter scegliere
fra "oggi" e "domani".

**Verifica dal vivo prima di scrivere codice**: su 417 farmacie totali,
solo 3-5 avevano già una fascia di domani pubblicata nel dataset (una
mattina, vigilia di un festivo) — es. farmacia "Tre Effe" di Maniago con
turno completo di domani (08:30–12:30 e 15:30–19:30), la maggior parte
senza nulla ancora. Il dato di domani esiste ma viene pubblicato dalla
Regione in modo progressivo nel corso della giornata, non tutto insieme.

**Implementazione**: nuovo campo `orariDomani` su `VoceFarmacia`
(`lib/farmacie.ts`), popolato da `ingestFarmacie()` smistando ogni
fascia in `orariOggi` o `orariDomani` a seconda della data. Nuove
funzioni `diTurnoDomani()` (mirror di `diTurnoOggi()`), `domaniIso()` e
`conOrariDelGiorno(farmacie, giorno)` — quest'ultima sostituisce, solo
per la vista "domani", il contenuto di `.orariOggi` con quello di
`.orariDomani`, così tutto il codice di rendering esistente funziona
invariato per entrambi i giorni, con l'effetto collaterale voluto che
`statoApertura()` restituisce sempre "sconosciuto" per la vista di
domani (non si può sapere se una farmacia è aperta "adesso" in un
giorno non ancora iniziato). `FarmaciePage.tsx`: due pulsanti toggle
Oggi/Domani (solo nella variante "turno"), avviso persistente (non solo
quando la lista è vuota) quando si sceglie "Domani", perché anche una
lista non vuota potrebbe essere incompleta. Traduzioni aggiunte in
tutte e 5 le lingue.

**Verifica**: `npx tsc --noEmit` e `next build` puliti, test Playwright
con dati mock realistici (farmacia di turno solo oggi, solo domani,
nessun turno) confermando toggle, filtri, conteggi e avviso corretti.

## Farmacie di turno — non mostra più solo turni notturni già chiusi (01/01/2027)

**Segnalato dall'utente**: "le farmacie di turno sembrano troppo poche",
con link a fonti esterne (ASUFC/Federfarma Udine, farmaciediturno.org)
per un confronto, nel contesto del post social automatico delle 9:00
la domenica e nei festivi — serve la massima affidabilità su quel dato.

**Indagine**: confrontati i numeri con Federfarma Udine (fonte ufficiale
di quella provincia, molto vicina ai nostri — 19 contro 18) e con il
sistema SESAMO della Regione (`sesamo.sanita.fvg.it`, piattaforma
ufficiale FVG, stesso totale di 417 farmacie e stesso conteggio "di
turno oggi" del nostro sito in quel momento — confermato non essere un
problema di dati mancanti rispetto alla fonte regionale). `farmaciediturno.org`
(aggregatore commerciale Media10) è stato scartato come fonte aggiuntiva:
verificando i singoli orari mostrati (es. Trieste, 22 farmacie "di
turno"), la sua etichetta "TURNO" include anche farmacie con semplice
orario continuato/prolungato scelto volontariamente — un concetto
diverso dal turno straordinario a rotazione che questa pagina e il post
social promettono ("non include l'orario ordinario").

**Causa reale, trovata confrontando il nostro stesso codice**: il post
social delle farmacie di turno (`lib/social/farmacieTurno.tsx`) esclude
già, da tempo, la fascia che inizia a mezzanotte e finisce lo stesso
giorno ("coda" del turno notturno della sera precedente, già chiusa da
ore) — ma `diTurnoOggi()` in `lib/farmacie.ts`, usata dalla pagina
`/farmacie-di-turno`, non aveva la stessa esclusione: contava quella
fascia residua come "di turno oggi", risultato: nelle prime ore/in un
festivo, l'elenco poteva mostrare SOLO turni notturni già conclusi (tutti
"chiusa ora"), zero turni diurni, dando l'impressione di un dato povero
o non aggiornato quando il vero problema era solo questo filtro mancante.

**Fix**: aggiunta la stessa esclusione (`codaDiIeriSera()`) a
`diTurnoOggi()`. Una fascia che inizia oggi e finisce domani (il vero
turno di stanotte) non è toccata e continua a contare normalmente.

**Verifica**: `npx tsc --noEmit` e `next build` puliti, test Playwright
con tre casi (solo coda di ieri → esclusa; turno diurno vero → incluso;
turno di stanotte → incluso) tutti corretti.

## Avviso pubblico "dati non aggiornati" sul sito (02/01/2027)

**Contesto**: guasto reale e prolungato del certificato TLS di
`dati.friuliveneziagiulia.it` (02/01/2027), che ha reso obsolete ~100
fonti su 117 in un colpo solo — già rilevato dal controllo giornaliero
esistente (`app/api/cron/controllo-obsolescenza`, 29/11/2026) via email,
ma invisibile a chi visita il sito stesso: nessuna delle pagine pubbliche
segnalava che i dati mostrati potevano essere vecchi di ore.
**Richiesto dall'utente**: "vorrei che apparisse un messaggio sul sito
quando questo succede".

**Implementazione**: nuovo componente `components/AvvisoDatiObsoleti.tsx`,
montato da `components/TopHeader.tsx` (quindi visibile su tutte le pagine
del sito, non solo in homepage come `AlertBannerLive`). Riusa la stessa
query pubblica e la stessa logica di valutazione già usate da
`/admin/dati` (`lib/freschezza.ts`: `valutaFreschezza()` +
`applicaEccezioneSciRisultati()` per non farsi ingannare dalla bassa
stagione sciistica) — nessuna nuova tabella o route.

**Soglia, non "almeno 1 fonte obsoleta"**: anche in condizioni normali
qualche fonte con cadenza propria (`mare:lignano`, `fiume:trieste`,
`economia:*`, `meteo:pazzi-*`) risulta già oltre la soglia generica di 4
ore — verificato il 02/01/2027, circa 7-8 fonti anche a guasto non
ancora iniziato. Un banner che scattasse già a quel livello comparirebbe
quasi sempre, perdendo significato. Il banner compare solo quando il
numero di fonti obsolete supera `SOGLIA_NUMERO_OBSOLETE_PER_AVVISO_SITO`
(15, costante isolata in `lib/freschezza.ts` per poterla ritoccare in un
solo posto) — soglia scelta ben sopra il rumore di fondo noto e ben
sotto la scala di un guasto diffuso vero (quello del 02/01/2027 ne ha
toccate ~100).

**Messaggio generico, nessun dettaglio tecnico**: il banner non elenca
quali fonti sono ferme (quell'elenco resta riservato a `/admin/dati` e
all'email di avviso) — dice solo che alcune sezioni potrebbero mostrare
dati non aggiornati e che il sito si aggiorna da solo appena la fonte
torna raggiungibile. Tradotto in tutte e 5 le lingue (namespace
`avvisoDati` in `messages/*.json`).

**Verifica**: `npx tsc --noEmit` e `next build` puliti. Test Playwright
con richieste alla tabella `snapshots` intercettate e sostituite con
dati finti, quattro scenari: rumore di fondo noto (7 fonti obsolete) →
banner assente; guasto diffuso (20) → banner visibile; esattamente alla
soglia (15) → visibile; appena sotto (14) → assente. Tutti corretti,
inclusi i due casi limite esatti sulla soglia.

## Guardie mediche — token APID spostato in variabile d'ambiente (02/01/2027)

**Contesto**: un audit delle fonti dati del sito ha segnalato che il
token `APID` dell'endpoint `sapi.sanita.fvg.it` usato dal modulo
Guardie mediche era scritto in chiaro nel codice sorgente, in due punti
(`scripts/ingest-light.mjs` e `app/api/cron/guardie-mediche/route.ts`)
— leggibile da chiunque clonasse il repository pubblico su GitHub.

**Fix**: il token è ora letto da `GUARDIE_MEDICHE_APID`, una nuova
variabile d'ambiente (vedi `.env.example` per i dettagli) — va
impostata sia come GitHub Secret (workflow `ingest-light.yml`) sia come
variabile d'ambiente del progetto Vercel (la Cron Job route gira lì),
stesso doppio posto già usato per `SUPABASE_URL`/
`SUPABASE_SERVICE_ROLE_KEY`. Se la variabile manca, `ingest-light.mjs`
salta il modulo con un avviso (stesso comportamento già usato per
`OPENCHARGEMAP_API_KEY`) e la Cron Job route risponde 500 invece di
usare un URL con un token vuoto.

**Da fare lato utente prima del prossimo deploy**: impostare
`GUARDIE_MEDICHE_APID` (valore: il token che prima compariva dopo
`?APID=` nell'URL) sia nei GitHub Secrets del repository sia nelle
variabili d'ambiente del progetto Vercel — altrimenti questo modulo
smette di aggiornarsi finché non viene configurato.

**Verifica**: `npx tsc --noEmit`, `node --check scripts/ingest-light.mjs`
e `next build` puliti.

## Osmize — schede semplificate, solo nome e link agli orari ufficiali (02/01/2027)

**Segnalato in un audit delle fonti dati del sito**: le schede delle
osmize mostravano indirizzo, telefono, prodotti e una descrizione
scritta da una sessione precedente — quest'ultima, in alcuni casi,
riporta nomi propri di persone fisiche (gestori o familiari, es.
"passeggiate a cavallo curate dalla sorella Roberta") raccolti dal sito
di origine senza un consenso documentato per questa specifica
ripubblicazione.

**Richiesto dall'utente**: "la parte riguardante le osmize abbia
solamente nome ed orari di apertura visibili. Con un click sul nome, si
va direttamente al sito originale". Chiarito con l'utente che il
dataset (`lib/data/osmize.json`) non contiene affatto un campo orario
— scelta esplicita di una sessione precedente, che aveva deciso di non
raccogliere le date di apertura stagionale perché cambiano spesso e un
dataset statico non potrebbe mai mostrarle in modo affidabile (vedi
`lib/osmize.ts`). L'utente ha confermato: niente orari inventati, solo
nome + link diretto a osmize.com con l'indicazione "Scopri gli orari su
osmize.com →", dove gli orari restano consultabili aggiornati.

**Fix**: `OsmizaCard` (in `components/OsmizePage.tsx`) ridotta a nome,
località e un unico link alla pagina ufficiale (tutta la scheda è
cliccabile, stesso pattern già usato in `TgrCard.tsx`) — tolti
indirizzo, telefono, email, prodotti, descrizione e note dalla
visualizzazione. Stessa semplificazione nel popup della mappa
(`components/OsmizeMap.tsx`): solo nome, località e link, niente più
indirizzo. Traduzioni aggiornate in tutte e 5 le lingue (nuova chiave
`scopriOrari`, rimosse `prodottiLabel`/`schedaUfficiale` non più usate).
Il dataset sorgente (`lib/data/osmize.json`) non è stato toccato — solo
la visualizzazione.

**Verifica**: `npx tsc --noEmit` e `next build` puliti, screenshot reale
di `/osmize` confermato: ogni scheda mostra solo nome, località e
"Scopri gli orari su osmize.com →".

## Homepage — rimosso il pannello Voli, aggiunti Farmacie aperte domenica e Guardie mediche (20/12/2026)

Richiesto dall'utente: rimuovere dalla homepage il pannello "Trieste
Airport" (partenze/arrivi voli, giudicato inutile lì — resta comunque
disponibile sotto `/trasporti` per chi lo cerca) e metterci al posto le
Farmacie, più un'altra sezione a scelta.

**Prima di scrivere codice**, chiesto esplicitamente all'utente (due
domande separate, non deciso a tavolino): (1) quale contenuto Farmacie
esattamente — in homepage esisteva già un riepilogo "Farmacie di turno"
(conteggio per provincia, a tutta larghezza vicino a Carburanti): spostarlo
nello slot di Voli, o promuovere lì la sotto-sezione appena creata
"Farmacie aperte domenica" (20/12/2026, vedi sezione dedicata sopra),
lasciando "Farmacie di turno" dov'è? **Scelta dell'utente**: nuovo
pannello per "Farmacie aperte domenica", "Farmacie di turno" resta
invariato in fondo pagina — due pannelli Farmacie distinti, con scopi
diversi. (2) quale altra sezione, tra quattro proposte (nessuna aveva
oggi un pannello in homepage): Guardie mediche, Rifiuti (calendario
raccolta), Treni in tempo reale, Webcam. **Scelta dell'utente**: Guardie
mediche — stesso ambito "serve aiuto ora" delle Farmacie.

**Costruito**: `app/[locale]/page.tsx` — rimosso l'intero pannello Voli
(`VoliPanel`, span={2}); al suo posto DUE pannelli a 1 colonna (invece di
uno a 2 colonne): "Farmacie aperte domenica" e "Guardie mediche". Scelta
deliberata per non rompere la griglia: la somma delle "unità" di colonna
resta invariata a 18 (Voli valeva 2, i due nuovi pannelli valgono 1+1=2),
quindi TgrCard dopo di loro chiude ancora la riga esattamente come prima
— zero celle vuote, nessun altro pannello spostato o ricalcolato.

Due nuovi componenti "riepilogo", stesso pattern compatto già in uso per
BLSD/Farmacie di turno (un numero/dato + link alla pagina dedicata,
niente elenco/mappa in homepage):

- `FarmacieDomenicaHomeRiepilogo.tsx`: stessa identica logica
  snapshot/domenica-target della pagina dedicata (vedi
  `prossimaDomenicaEuropeRome()`/`apertaOggi()` in `lib/farmacie.ts`) in
  forma compatta — se il dato della prossima domenica è già disponibile
  mostra il conteggio, altrimenti lo stesso avviso onesto "non ancora
  pubblicato dalla Regione" con la data corretta, mai un numero
  inventato.
- `GuardieMedicheHomeRiepilogo.tsx`: conteggio sedi di Continuità
  Assistenziale + il numero di telefono 116117 in evidenza (unico per
  tutta la regione e sempre lo stesso, vedi `lib/guardiemediche.ts` —
  mostrarlo qui è più utile di un secondo conteggio, è l'azione
  immediata per chi apre questo pannello) + link a `/guardie-mediche`.

Aggiornate le chiavi di traduzione `home.panels.*` (rimossi i due ormai
morti `voli`/`voliLink`, aggiunti `guardieMediche`/`farmacieDomenica`) e
la riga `home.fonti` del footer (tolto "Trieste Airport", aggiunto
"Regione Autonoma FVG" — copre sia Farmacie sia Guardie mediche) in
tutti e 5 i file `messages/*.json`, oltre a due nuovi blocchi di
traduzione per i riepiloghi stessi.

**Verifica**: `npx tsc --noEmit` e `next build` puliti; validità JSON dei
5 file messages; `next start` con un URL Supabase sintatticamente valido
ma non reale (stesso limite di sempre: questa sandbox non raggiunge un
vero progetto Supabase) + uno screenshot reale a piena pagina via
Playwright — confermato visivamente che la griglia si chiude senza
celle vuote su tutte le righe, che i titoli dei due nuovi pannelli
("Farmacie aperte domenica", "Guardie Mediche") e lo stato di
caricamento compaiono correttamente, che il pannello Voli è
completamente sparito, e che la riga "Fonti:" in fondo pagina non cita
più Trieste Airport. **Da confermare dall'utente dopo il deploy**: con
dati Supabase reali, che i due nuovi pannelli mostrino i conteggi veri
(non solo lo stato di caricamento) e che il comportamento della
sotto-sezione domenica (avviso vs. elenco) rispecchi quanto già
verificato per la pagina dedicata.

**Correzione dello stesso giorno (20/12/2026)**: l'utente ha chiesto di
mettere il riquadro "Farmacie di turno" SOPRA "Farmacie aperte
domenica" (prima stava più in basso, dopo "Viabilità"). Spostato il
pannello (span={3}, a tutta larghezza) subito prima della riga con
"Farmacie aperte domenica"/"Guardie mediche"/TGR — essendo a tutta
larghezza chiude sempre una riga da solo, quindi lo spostamento non
tocca la matematica delle colonne, solo l'ordine verticale. Riverificato
con build pulita e nuovo screenshot: ordine corretto, nessuna cella
vuota.

## Modulo di contatto — sostituito SMTP/Tophost con Resend (27/12/2026)

Il modulo di contatto (24/11/2026) ha smesso di funzionare in
produzione: ogni invio falliva con `535 5.7.8 Error: authentication
failed` dal server SMTP di Tophost (`mail.tophost.it`). Diagnosticato
insieme all'utente su più round, in ordine:

1. Verificato che le variabili SMTP_* arrivavano correttamente al
   deploy (l'errore arriva DOPO la connessione, al tentativo di
   autenticazione — non un problema di host/porta).
2. Controllato lo screenshot delle istruzioni Tophost: segnalava di
   dover "attivare l'autenticazione per la posta in uscita" — attivata,
   stesso errore identico.
3. Cambiati utente e password (anche con un reset fresco), riprovata
   anche la porta 587 con STARTTLS invece di 465 — stesso errore
   identico, parola per parola, in ogni log.

Stesso errore invariato nonostante ogni variabile cambiata è un forte
indizio che NON sia un problema di credenziali: l'ipotesi più probabile
(comune con hosting condivisi "budget" italiani come Tophost) è che il
provider rifiuti l'autenticazione SMTP quando arriva da IP di cloud
provider come quelli di Vercel, per policy anti-spam o restrizioni
geografiche — un blocco lato loro, non risolvibile da codice o da
configurazione lato nostro. Proposta la verifica decisiva (login a un
client di posta desktop con le stesse credenziali, da un IP diverso da
Vercel) ma, visti i tentativi già falliti su ogni altro fronte,
l'utente ha preferito cambiare sistema di invio piuttosto che
continuare a rincorrere il supporto Tophost.

**Scelto Resend** (resend.com): invio via API HTTPS con un solo API
key, non più SMTP — elimina del tutto questa classe di problema, piano
gratuito fino a 3.000 email/mese, pensato apposta per app
Next.js/Vercel. La casella `info@monitor.fvg.it` continua a funzionare
ESATTAMENTE come prima per RICEVERE posta (gestita da Tophost, nulla
toccato lì) — cambia solo il sistema che SPEDISCE i messaggi del
modulo di contatto e gli avvisi di obsolescenza dati.

**Costruito**: `lib/mailer.ts` riscritto per usare l'SDK `resend`
(aggiunto a `package.json`, rimosso `nodemailer`/`@types/nodemailer`,
non più usati altrove nel codice) al posto di `nodemailer` su SMTP.
Stessa identica interfaccia esterna (`inviaMessaggioContatto()`,
`inviaAvvisoObsolescenza()`, stessa classe `ConfigurazioneMailMancante`)
— `app/api/contatti/route.ts` e
`app/api/cron/controllo-obsolescenza/route.ts` NON hanno richiesto
nessuna modifica.

Nuove variabili d'ambiente (sostituiscono le `SMTP_*`, vedi
`.env.example` per i dettagli completi):
- `RESEND_API_KEY` — generato dall'utente sul proprio account Resend.
- `RESEND_MITTENTE` — indirizzo "from" su un dominio verificato in
  Resend; consigliato un SOTTODOMINIO dedicato (es.
  `invii.monitor.fvg.it`) invece del dominio principale, per non
  toccare i record MX esistenti con cui Tophost riceve la posta di
  `info@monitor.fvg.it`. Se assente, fallback al dominio di test di
  Resend (`onboarding@resend.dev`, consegna affidabile solo
  all'indirizzo con cui ci si è registrati — da sostituire prima di un
  uso reale).

`CONTATTI_EMAIL_DESTINATARIO`/`MONITORAGGIO_EMAIL_DESTINATARIO`
invariate (restano `info@monitor.fvg.it` di default).

**Verifica**: `tsc --noEmit` e `next build` puliti con la nuova
dipendenza. **Da fare dall'utente, non verificabile da qui**: creare
l'account Resend, verificare il sottodominio di invio via DNS,
generare l'API key, impostare `RESEND_API_KEY`/`RESEND_MITTENTE` su
Vercel e fare un Redeploy, poi riprovare il modulo di contatto in
produzione.


## Nuova pagina Privacy Policy (27/12/2026)

Richiesto dall'utente: "costruire una pagina con la policy della
privacy del sito, inserirai il link in fondo dopo i contatti".

Costruita `/privacy` (`components/PrivacyPage.tsx`,
`app/[locale]/privacy/page.tsx`), stesso schema delle altre pagine "di
sito" (`ContattiPage.tsx`/`ChangelogPage.tsx`): `TopHeader`/`Footer`
completi, testo fisso tradotto in tutte e 5 le lingue (namespace
`privacyPage` in `messages/*.json`). Link "Privacy →" aggiunto in
`Footer.tsx` subito DOPO "Contatti →", come richiesto. Aggiunta anche a
`lib/seo.ts` (titolo pagina + voce sitemap, 62 route totali).

**Contenuto verificato contro il codice reale del sito, non testo
generico copiato da un template** — prima di scrivere, chieste
all'utente due decisioni che solo lui poteva prendere (tramite
domanda esplicita): chi indicare come titolare del trattamento (scelto:
solo l'indirizzo email di contatto, nessun nome legale pubblicato) e
per quanto tempo conservare i messaggi del modulo contatti (scelto: 12
mesi). Il resto del contenuto riflette esattamente cosa fa il sito
oggi:
- il cookie tecnico `fvg_auth` (accesso con password, vedi
  `lib/auth.ts`, scadenza 30 giorni);
- la preferenza di tema chiaro/scuro in `localStorage` (non un cookie,
  vedi `ThemeToggle.tsx`);
- Google Analytics (GA4), realmente in uso (vedi
  `components/GoogleAnalytics.tsx`);
- Resend come fornitore dell'invio email del modulo contatti (cambiato
  da SMTP/Tophost il 27/12/2026, stessa sessione — vedi sezione
  dedicata sopra);
- i dati tecnici di hosting (Vercel) e la natura dei dati pubblicati
  sul sito (fonti pubbliche ufficiali, non dati personali dei
  visitatori);
- i diritti dell'interessato secondo il GDPR e il riferimento al
  Garante per la protezione dei dati personali.

**Nota importante, segnalata all'utente ma volutamente NON scritta
nella pagina stessa** (non è testo per un visitatore): il sito usa
Google Analytics senza un banner di consenso cookie preventivo — per
la piena conformità alla normativa italiana (Garante Privacy) sui
cookie non essenziali servirebbe anche quello. Questa pagina descrive
onestamente cosa fa il sito oggi, non dichiara una conformità che non
c'è ancora. Non è stato implementato in questa consegna (fuori dallo
scopo della richiesta), ma è un buon prossimo passo da valutare.

Questo testo è stato scritto con cura ma non è stato verificato da un
legale — per un progetto che cresce o tratta dati più sensibili,
vale la pena farlo rivedere da un professionista, specialmente le
traduzioni in tedesco/croato/sloveno.

**Verifica**: `tsc --noEmit` e `next build` puliti. Screenshot reale
della pagina (italiano) e verifica HTTP 200 anche in inglese
(`/en/privacy`) e della pagina Contatti per il link nel footer.


## Fix reale — Eventi: "domani"/"weekend"/"prossimi" vuoti durante un periodo molto denso (27/12/2026)

Segnalato dall'utente: "nella pagina eventi si vedono solo gli eventi
di oggi e non quelli dei giorni successivi" (monitor.fvg.it/eventi).

**Diagnosi, verificata dal vivo** (browser collegato al computer
dell'utente, turismofvg.it raggiungibile da lì, non dal sandbox cloud
di questa sessione): navigando direttamente con gli stessi identici
parametri query usati dall'ingestione
(`?hidehighlights=true&start=...&end=...&page=N`), confermato che il
filtro start/end e la paginazione lato server funzionano
correttamente (non era quindi il dubbio aperto annotato nel codice al
momento della costruzione del modulo, il 17/09/2026). La causa vera:
durante le festività di fine anno, SOLO il 27/12 aveva da solo 89
eventi reali — oltre il vecchio tetto di sicurezza di 12 pagine
sull'INTERA finestra di 14 giorni (`EVENTI_MAX_PAGINE_PER_FINESTRA`,
~96 card). "Domani"/"weekend"/"prossimi", tutti derivati filtrando
quella stessa lista già saturata dal solo giorno corrente, risultavano
vuoti o quasi — non perché quegli eventi non esistessero sul sito
(verificato che esistono, e in quantità simile), ma perché la finestra
condivisa non arrivava mai a includerli.

**Fix**: `oggi`/`domani`/`weekend` non vengono più derivati filtrando
la lista combinata di 14 giorni. Ciascuno viene ora richiesto con una
finestra dedicata di un solo giorno (o due, per il weekend), che non
compete più per lo stesso budget di pagine con gli altri 13 giorni —
nuova funzione `eventiRisolviCard()` condivisa, nuova costante
`EVENTI_MAX_PAGINE_DEFAULT` (20, alzata da 12) usata sia per queste
finestre singole sia per la finestra combinata di "prossimi 14
giorni" (che resta l'unica vista che, in teoria, può ancora non
includere per intero un giorno eccezionale — inevitabile, essendo
l'unica che prova a coprire tutta la finestra in un colpo solo:
verificato dal vivo che con il nuovo tetto si ferma al 29/12 durante
questo picco di eventi, contro il 27/12 soltanto di prima).

**Scoperta aggiuntiva durante la verifica dal vivo**: oltre l'ultimo
evento realmente corrispondente a una finestra richiesta, il sito
continua a restituire pagine non vuote con il bottone "carica altri"
ancora presente, ma piene di schede senza la struttura data attesa
(probabilmente suggerimenti non pertinenti) — già scartate
correttamente dal controllo esistente su titolo/giorno/mese mancanti,
ma solo dopo aver scaricato inutilmente fino al tetto massimo di
pagine. Aggiunta un'ottimizzazione: una pagina con schede trovate ma
ZERO valide interrompe la paginazione subito, invece di proseguire
fino al tetto — verificato dal vivo che questo riduce "domani" da 20 a
7 richieste (43 eventi reali, tutti datati correttamente) e "oggi" da
20 a 13 richieste (89 eventi, nessun troncamento).

**Verificato interamente dal vivo contro turismofvg.it reale**
(non solo node --check sulla sintassi): oggi 89 eventi/13 richieste,
domani 43 eventi/7 richieste, prossimi 14 giorni troncato a 3 giorni
effettivi (27-29/12) durante questo picco eccezionale, contro il
singolo giorno soltanto di prima del fix. **Non verificabile da qui**:
l'esecuzione reale su GitHub Actions (stessa logica, ma eseguita dal
loro ambiente, non da questo browser) — da confermare dall'utente dopo
il prossimo giro di ingestione.

**Correzione, vedi sezione successiva**: questo fix, applicato in
produzione, si è rivelato incompleto — "weekend"/"prossimi" sono
tornati vuoti/troncati nell'esecuzione reale di GitHub Actions, pur
funzionando "oggi"/"domani". Diagnosi e secondo fix nella sezione
"Fix reale #2 — Eventi: weekend/prossimi ancora vuoti dopo il deploy
(28/12/2026)" qui sotto.


## Fix reale #2 — Eventi: weekend/prossimi ancora vuoti dopo il deploy (28/12/2026)

Segnalato dall'utente, lo stesso giorno in cui il fix sopra è stato
applicato e distribuito: "ora legge i dati di 'oggi' e 'domani', ma
non fornisce weekend e prossimi 14 giorni".

**Diagnosi, verificata dal vivo**: controllato cosa mostra davvero
`/eventi` in produzione — "oggi" corretto, "weekend" "Nessun evento
trovato", "prossimi 14 giorni" fermo a soli 2 giorni (28-29/12, 47
schede). Verificato poi, con richieste dirette a turismofvg.it che
replicano esattamente la logica di produzione, che gli eventi
richiesti esistevano davvero e in abbondanza (sabato 02/01: 43 eventi;
domenica 03/01: 57 eventi; finestra combinata di 14 giorni: almeno 159
eventi fino al 31/12 senza fermarsi prima) — la logica del fix del
27/12 era corretta in sé, ma l'esecuzione reale su GitHub Actions
produceva risultati parziali o vuoti per le finestre richieste più
tardi nella sequenza.

**Sospetto più probabile** (non confermabile al 100% da qui, nessun
accesso ai log reali di GitHub Actions): il fix del 27/12, in un
periodo così denso, arrivava a generare fino a un centinaio di
richieste HTTP consecutive verso turismofvg.it in pochi secondi ad
ogni esecuzione (finestra combinata + 4 finestre giornaliere separate,
fino a 20 pagine ciascuna) — un pattern già visto altrove in questo
stesso progetto (Autobus) causare un trattamento diverso da parte di
una fonte per richieste "a raffica" da un IP di datacenter (GitHub
Actions), non riproducibile da una sessione interattiva con pause
naturali fra una chiamata e l'altra.

**Fix, in tre parti**:
1. Le finestre dedicate di un solo giorno (oggi/domani/weekend)
   vengono ora richieste SOLO come eccezione, quando la finestra
   combinata di 14 giorni risulta davvero troncata dal proprio tetto
   di sicurezza (nuovo valore di ritorno `troncato` da
   `eventiFetchFinestra()`) — nel caso comune (quasi tutto l'anno) una
   sola finestra combinata basta per tutto, esattamente come nel
   codice originale pre-27/12, azzerando le richieste aggiuntive.
2. Una piccola pausa (`EVENTI_PAUSA_MS`, 200ms) fra una pagina e
   l'altra, e fra un giorno e l'altro nel fallback, per un pattern di
   richieste meno "a raffica".
3. Prima di considerare "finiti" i risultati di una pagina (segnale:
   schede trovate ma zero valide), una ri-conferma: si ri-scarica una
   volta la stessa pagina dopo una pausa più lunga, e solo se anche la
   ri-conferma risulta vuota ci si ferma — una singola risposta
   degradata non basta più a troncare prematuramente un giorno che in
   realtà aveva ancora eventi veri più avanti. Stessa idea (secondo
   tentativo) per un'intera finestra di un giorno che fallisce con un
   errore di rete.

**Verificato interamente dal vivo contro turismofvg.it reale**,
replicando esattamente la nuova logica di produzione: oggi (43),
domani (52), sabato 02/01 (43), domenica 03/01 (57) — tutti completi e
non troncati. **Non verificabile da qui**: se la causa reale del bug
fosse davvero il volume/ritmo delle richieste lato GitHub Actions
(solo ipotesi, per quanto coerente con ogni indizio raccolto) — se il
problema dovesse ripresentarsi anche con questo fix, i log della
prossima esecuzione GitHub Actions sono il primo posto da controllare.

**Correzione importante, vedi sezione successiva**: l'ipotesi sul
volume/ritmo delle richieste era superflua — il vero problema era che
questi due fix avevano modificato il file sbagliato. Dettagli e fix
reale nella sezione "Fix reale #3 — Eventi: la vera causa (il file
sbagliato), 29/12/2026" qui sotto.


## Fix reale #3 — Eventi: la vera causa (il file sbagliato) (29/12/2026)

Segnalato di nuovo dall'utente: "controlla di nuovo gli eventi perché
ancora non si vedono quelli del weekend" — nonostante il fix #2 sopra,
verificato dal vivo e deployato.

**Diagnosi, questa volta fino in fondo**: confermato di nuovo dal vivo
che `/eventi` in produzione mostrava "weekend" vuoto e "prossimi"
troncato a un solo giorno. Ma stavolta, prima di toccare ancora
`scripts/ingest-light.mjs`, è stato controllato se quel file sia
davvero ancora la fonte reale dei dati in produzione — e la risposta è
NO: `app/api/cron/turismofvg/route.ts` (un Vercel Cron Job, creato il
17/12/2026 — vedi il commento in testa a quel file) **gestisce già
Eventi in parallelo**, con una propria copia TypeScript duplicata della
stessa logica, proprio perché turismofvg.it era già risultato bloccato
per le richieste da GitHub Actions (IP datacenter), confermato con un
curl reale dall'utente il 17/12/2026 — stesso schema già noto per
Acegas/Carburanti/Guardie mediche/Pronto soccorso. Verificato
interrogando l'API pubblica di GitHub Actions (senza bisogno di
accesso con credenziali, letture sola-lettura su un repository
pubblico): le esecuzioni di `ingest-light.yml` risultano tutte
"completed successfully", ma lo snapshot `eventi:turismofvg`
(interrogato direttamente via REST Supabase con la chiave anon
pubblica già distribuita al browser, per escludere qualunque cache
lato Next.js) riporta un `aggiornato_al` che non coincide con NESSUNA
di quelle esecuzioni — coincide invece esattamente con l'orario del
Vercel Cron (06:00 UTC, `vercel.json`). Prova diretta che i due fix
precedenti, per quanto corretti in sé e verificati dal vivo, stavano
sistemando un percorso di codice che in produzione non scrive mai
davvero (bloccato da sempre, silenziosamente, dal 17/12/2026 in poi) —
mentre il percorso che scrive davvero (`app/api/cron/turismofvg/route.ts`)
aveva ancora la vecchia logica originale (oggi/domani/weekend derivati
filtrando un'unica finestra combinata, con un tetto di sole 6 pagine
per stare dentro il budget di 60 secondi di Vercel) — stesso bug del
27/12, mai corretto lì.

**Fix reale**: stesso principio ibrido già applicato (e verificato) in
`scripts/ingest-light.mjs`, riportato in
`app/api/cron/turismofvg/route.ts`: `eventiFetchFinestra()` ritorna
anche `troncato`; se la finestra combinata di 14 giorni NON risulta
troncata (caso comune) oggi/domani/weekend restano derivati per
semplice filtro, zero richieste aggiuntive; solo se risulta troncata
scattano finestre dedicate di un solo giorno (nuovo tetto
`EVENTI_MAX_PAGINE_GIORNO_SINGOLO = 12`, più ampio di quello della
finestra combinata perché non in competizione con gli altri 13 giorni
per lo stesso budget). Omessa deliberatamente la parte di
pause/ri-conferma del fix #2 (pensata per un sospetto blocco IP su
GitHub Actions): qui gira da Vercel, infrastruttura diversa, non
diagnosticata come bloccata — avrebbe solo consumato inutilmente il
budget di 60 secondi condiviso con le altre 12 sotto-fonti che girano
in parallelo nella stessa funzione.

**Verificato interamente dal vivo contro turismofvg.it reale**,
replicando esattamente la nuova logica (tetto 6 per la combinata, 12
per le finestre dedicate): combinata troncata a 47 eventi/un solo
giorno (conferma diretta del bug), ma oggi (55), domani (44), sabato
02/01 (44), domenica 03/01 (60) tutti completi e non troncati con le
finestre dedicate. Verificato anche con `npx next build` completo
(non solo `tsc --noEmit`) che la route compila e viene inclusa
correttamente nel build. **Non verificabile da qui**: l'esecuzione
reale del prossimo Vercel Cron (06:00 UTC) — da confermare dall'utente
il giorno successivo al deploy.

**Lezione per le prossime sessioni**: quando una fonte ha più di un
punto di ingestione (GitHub Actions E Vercel Cron, come qui, o come per
Acegas/Carburanti/Guardie mediche/Pronto soccorso), controllare SEMPRE
quale dei due sta scrivendo davvero in produzione prima di correggere
una logica duplicata — un modo rapido è confrontare l'orario esatto di
`aggiornato_al` nello snapshot con gli orari delle esecuzioni GitHub
Actions (API pubblica, nessuna credenziale necessaria) e con gli orari
dei Vercel Cron in `vercel.json`.


## Post social "Il meteo di oggi" — non più identico a "Domani in FVG" della sera prima (31/12/2026)

Segnalato dall'utente: "le previsioni della sera e quelle del mattino del
giorno dopo sono uguali, ho bisogno che siano differenti in modo da non
postare 2 cose uguali".

**Causa**: `creaGeneratoreMeteo()` in `lib/social/meteoMattino.tsx` serve
sia "Il meteo di oggi" (07:30, mostra "oggi") sia "Domani in FVG" (19:30,
mostra "domani") — stesso generatore, cambia solo quale scadenza del
bollettino viene letta. Alle 07:30 il bollettino "di oggi" di
meteo.fvg.it esce quasi sempre più tardi (verso mezzogiorno), quindi si
ricade sulla scadenza "DOMANI" del bollettino di ieri sera — la STESSA
già usata per il post delle 19:30 del giorno prima. **Verificato dal
vivo (31/12/2026) sui dati reali in produzione**: anche nei rari casi in
cui il blocco "oggi" è già pubblicato, il suo testo libero può comunque
risultare identico, parola per parola, a quello già diffuso la sera
prima — stesso bollettino OSMER mostrato due volte su due pagine diverse
della fonte. Non un caso raro: capita la maggior parte delle mattine.

**Soluzione scelta dall'utente fra 3 proposte** (riformulare più corto /
aggiungere solo una frase di richiamo / spostare l'orario del post):
quando il testo scelto per "oggi" risulta identico a quello già usato
per "domani" il giorno prima (confronto diretto sul testo, non solo "si
è dovuto ricorrere al fallback" — copre entrambi i casi visti sopra), il
post del mattino diventa un riepilogo più corto: temperature, icone e
PM10 (quest'ultimo genuinamente nuovo rispetto alla sera prima) SUBITO,
poi una sola riga ("Previsioni confermate da ieri sera, nessuna novità
sul fronte meteo.") al posto del paragrafo intero già pubblicato.
Quando il testo è davvero nuovo, il post resta quello completo di
sempre — nessun cambiamento in quel caso.

Nuovo campo `daIeriSera` su `Selezione` (il tipo interno di
`selezionaGiorno()`), usato sia nei testi (`contenuto()`) sia nella
card con mappa e in quella solo testo (`card()`/`cardConMappa()`), così
anche l'immagine allegata al post cambia, non solo la didascalia.

**Verificato**: `npx tsc --noEmit` e `npx next build` completi, più uno
script Node a parte (`tsx`) che importa `meteoMattino`/`meteoDomani` e
chiama `contenuto()` con i dati REALI del bollettino in produzione quel
giorno (letti direttamente da Supabase con la chiave anonima pubblica,
stessa tecnica delle sessioni precedenti) — confermato che il post delle
19:30 di ieri sera e quello delle 07:30 di stamattina userebbero davvero
lo stesso identico paragrafo, e che col fix il post del mattino diventa
il riepilogo corto; verificato anche con un secondo bollettino di prova
(testo "oggi" reso volutamente diverso) che in quel caso il post resta
quello completo, invariato.

## Descrizione meteo generata da noi, non copiata da OSMER (30/12/2026)

Richiesta esplicita dell'utente: "mi piacerebbe che la descrizione meteo
del sito non sia esattamente quella di osmer, come possiamo fare?".
Scelta fra 3 opzioni proposte (generare testo originale dai dati /
riscriverlo con un modello IA in ingestione / tenere il testo OSMER ma
con attribuzione esplicita): **opzione 1, testo generato da noi dai
dati**.

**Cosa veniva mostrato prima**: il bollettino OSMER contiene, oltre ai
dati strutturati già usati per le icone (`CIELO_DESCRIZIONE`,
`PIOGGIA_DESCRIZIONE`, `TEMPORALE_DESCRIZIONE`, ecc. per zona/città),
anche due campi di testo libero — `situazione_generale` (sintesi
dell'intero bollettino) e `regione_testo` per scadenza (oggi/domani/
dopodomani) — scritti per intero da OSMER e finora mostrati parola per
parola in `components/MeteoPanel.tsx` (paragrafo in corsivo in cima al
pannello + paragrafo sotto ogni scadenza nella vista per provincia).

**Cosa è cambiato**: questi due campi non vengono più mostrati. Al loro
posto, una frase composta da noi (in italiano e nelle altre 4 lingue del
sito) a partire dagli stessi campi strutturati già usati per le icone:
condizione del cielo dominante fra i punti disponibili (zone A1–A9 per
domani/dopodomani, le 4 città per temperatura), più un'eventuale frase
sul fenomeno (pioggia/rovesci/temporale/neve/nebbia) se presente in
qualche zona — "diffuso" se presente in almeno metà dei punti, "in
alcune zone" altrimenti — più l'intervallo di temperatura.

**Nuovi file**: `lib/meteoCondizione.ts` (classificazione — due versioni:
`classificaCondizione()`/`classificaTestoLibero()`, già esistenti ma
spostate qui da `lib/social/meteoMattino.tsx` perché ora servono anche
al generatore di testo, non solo all'icona della card social; e le due
nuove `classificaCieloBase()`/`classificaFenomeno()` — stessa logica ma
"a due assi" invece di un'unica categoria, per poter dire in una frase
sia la copertura del cielo SIA un fenomeno a parte, quando compresenti
— un bollettino reale ha spesso entrambi insieme, es. "cielo coperto" E
"pioggia moderata" nello stesso punto) e `lib/meteoDescrizione.ts` (la
composizione delle frasi vera e propria, con i nuovi template di
traduzione sotto `meteo.generata.*` in tutti e 5 i `messages/*.json`).

**Il problema di "OGGI"**: a differenza di domani/dopodomani (che hanno
cielo/pioggia/temporale strutturati nell'XML OSMER per 9 zone), "oggi"
non è nell'XML — viene scaricato dall'HTML di `meteo.fvg.it/home.php`
(`fetchMeteoOggi()` in `scripts/ingest-light.mjs`), che finora dava solo
testo libero e temperature, nessun dato strutturato su cielo/pioggia/
temporale. Verificato dal vivo (29/12/2026) che lo stesso blocco HTML
contiene anche una piccola tabella "evoluzione diurna" con 3 orari
(4/12/20) e, per ciascuno, un'icona con `alt` che descrive la
condizione attesa (es. "coperto", "coperto con pioggie abbondanti e
nevicate") — unico dato strutturato disponibile per oggi, ora anch'esso
estratto da `fetchMeteoOggi()` (nuovo campo `evoluzione` nello
snapshot) e classificato come testo libero (non campi separati) con le
stesse due funzioni di `lib/meteoCondizione.ts`.

**Grammatica nelle 4 lingue diverse dall'italiano**: evitato di
costruire frasi che richiedano l'accordo di un aggettivo con il genere/
numero del fenomeno (variabile da lingua a lingua e difficile da
verificare senza essere madrelingua) scrivendo invece, per ciascuno dei
5 fenomeni, una frase completa e indipendente già corretta (non un
template con un aggettivo da piegare a runtime) — vedi i commenti nei
singoli file `messages/*.json`, chiave `meteo.generata.fenomeno.*`.

**Verificato**: `npx tsc --noEmit` e `npx next build` completi (nessun
errore), più uno script Node a parte (`tsx`) che importa le funzioni
vere e le esegue contro dati REALI scaricati dal vivo il 29/12/2026
(XML OSMER di domani/dopodomani via `dev.meteo.fvg.it`, blocco "oggi"
via `meteo.fvg.it/home.php`) in tutte e 5 le lingue — frasi risultanti
corrette e coerenti con i dati di partenza.

**Non ancora fatto** (fuori dallo scopo di questa richiesta, annotato
per chi riprende): `lib/social/meteoMattino.tsx` (il post automatico
"Il meteo di oggi") riusa anch'esso `regione_testo` nel testo del post
social, non toccato qui — da valutare se applicare la stessa modifica
anche lì. La riga compatta con cielo+pioggia+temporale nella vista per
provincia (`MeteoDettaglio`, sopra la frase generata) continua a
mostrare `c.pioggia`/`c.temporale` come testo grezzo OSMER (es.
"debole", "assente"), non tradotto nelle lingue diverse dall'italiano —
preesistente, non toccato in questa modifica.

## Aggiornamento di sicurezza — Next.js 14 → 15, React 18 → 19 (31/12/2026)

Partito da una domanda dell'utente su un picco di traffico "sospetto"
dalla Cina in Google Analytics (Utenti attivi: 231 dalla Cina contro 6
dall'Italia nella stessa settimana, sessioni "Direct" a +1.891% mentre
il traffico organico reale calava). Verificato che il pattern (picco di
sessioni dirette senza referrer, pagine viste tutte normali — Eventi,
Sanità, Farmacie, non percorsi da scansione tipo `/wp-login.php` o
`/.env`) è coerente con crawler/bot automatici, non con un'intrusione:
Google Analytics non è un log di sicurezza e non prova nulla da solo,
ma non c'era alcun segnale di compromissione.

Controllo più a fondo del repository (nessun file `.env` tracciato da
git, nessuna chiave scritta a mano nel codice, `SUPABASE_SERVICE_ROLE_KEY`
usata solo nelle route server-side, mai nel codice che arriva al
browser — l'unica chiave esposta ai visitatori è l'anon key di
Supabase, pubblica di proposito e protetta da RLS, verificato già in
una sessione precedente).

La cosa concreta trovata non era il traffico, ma `npm audit`:
Next.js era fermo a 14.2.35, l'ultima versione della sua serie (non
riceve più patch), con 14 vulnerabilità note nelle dipendenze, incluse
3 critiche in Next.js stesso — due RCE (esecuzione di codice da remoto)
nell'API di ottimizzazione immagini con file AVIF/SVG (non sfruttabili
qui: il sito non usa mai `next/image` né configura `remotePatterns`/
`dangerouslyAllowSVG` in `next.config.js`), una terza specifica per
hosting Windows (non applicabile, il sito gira su Vercel/Linux).
Restavano però una decina di falle alte/medie reali nella versione in
uso (denial of service sulle Server Actions, SSRF nei rewrites, cache
poisoning, divulgazione di endpoint interni) risolvibili solo
aggiornando, perché la serie 14.2.x non riceve più backport di
sicurezza.

**Fatto**: aggiornato a Next.js 15.5.31 (ultima stabile) + React 19.3.1
+ react-leaflet 5.0.0 (richiede React 19; usato da tutte le mappe
Leaflet del sito — farmacie, veterinari, dentisti, piste ciclabili,
ecc.). Codice applicativo aggiornato dove richiesto dal salto di
versione:

- Il tipo globale `JSX` non è più ambientale in React 19 — aggiunto
  `import type { JSX } from "react"` in `lib/social/tipi.ts` e
  `lib/social/meteoMattino.tsx` (unici due file che lo usavano).
- In Next.js 15 il `params` delle route API con segmenti dinamici è
  una `Promise`, non più un oggetto sincrono — corretto in tutte le 6
  route che ne hanno uno: `app/api/social/[tipo]/route.ts`,
  `.../eventi/route.ts`, `.../immagine/route.tsx`,
  `app/api/autobus/[stopCode]/route.ts`,
  `app/api/rifiuti-trieste/civici/[idIndirizzo]/route.ts`,
  `app/api/treni/[tipo]/[stazione]/route.ts`. Le pagine sotto
  `app/[locale]/...` **non hanno richiesto modifiche**: usavano già
  `params: Promise<{ locale: string }>` ovunque, scritte in modo
  già compatibile con Next 15 fin dall'inizio.

Verificato con `tsc --noEmit` pulito, `next build` completo pulito
(tutte le route, incluse quelle API con parametri dinamici), e un
avvio reale del server (`next start`) con chiamate di prova: pagina
con mappa Leaflet (`/farmacie`) risponde 200, generazione reale di
un'immagine social via `next/og` (`/api/social/meteo-mattino/immagine`)
produce un JPEG 1080×1350 valido, le route con parametro dinamico
estraggono correttamente il valore (verificato che l'unico errore
rimasto in quei casi fosse il fetch verso il servizio esterno reale,
irraggiungibile da questo ambiente di prova, non un errore di codice).

**Non risolto per ora, annotato per chi riprende**: restano 12
vulnerabilità minori nell'audit, tutte di basso impatto pratico nel
contesto di questo sito e che richiederebbero un salto di versione
maggiore non testato in questa sessione — `cheerio` (usato solo dentro
`scripts/ingest-light.mjs`, uno script di scraping lato server eseguito
da GitHub Actions, mai esposto al pubblico: la libreria dipende da una
versione di `parse5` per cui non esiste ancora, a monte, una release
corretta); `fast-xml-parser` (richiederebbe passare alla versione 5,
cambiamento non banale perché è il parser del bollettino XML OSMER,
da testare a parte con calma); il residuo `postcss`/`next` (strumento
di sola build, non raggiungibile da una richiesta reale, risolvibile
solo passando a Next 16, prematuro per ora). Da ricontrollare
periodicamente con `npm audit`.

## Economia — Occupazione e Prezzi al consumo, due nuovi indicatori (31/12/2026)

Seguito diretto della ricognizione fatta durante il controllo di
sicurezza dello stesso giorno (vedi sezione sopra): l'utente ha chiesto
quali altri dati economici si potessero aggiungere alla sezione
Economia (finora un solo indicatore, la disoccupazione trimestrale).
Ricognizione fatta sulle API SDMX di ISTAT (stessa fonte già in uso),
verificando con query reali — non solo i nomi dei dataflow — prima di
scrivere codice, stesso metodo già usato per la disoccupazione.

**Tasso di occupazione** — dataflow ISTAT `IT1,150_915,1.0` ("Tasso di
occupazione", DSD `DCCV_TAXOCCU1`), la "sorella" diretta del dataflow
già usato per la disoccupazione (`151_914`, DSD `DCCV_TAXDISOCCU1`).
Stessa area (ITD4 = Friuli Venezia Giulia), stessa cadenza trimestrale,
stesso formato di risposta — codice quasi identico a
`ingestEconomiaDisoccupazione()`. Unica differenza di rilievo: l'età di
riferimento è 15-64 (non 15-74 come la disoccupazione), la fascia
standard per questo indicatore — verificato nel codelist
`CL_TIPO_DATO_FOL` dove `EMP_R` (tasso di occupazione headline) è
distinto da `EMP_R_Y25-64`. Query verificata con dati reali prima di
scrivere il codice: FVG al 69-71% circa nei trimestri 2024-2026.

**Prezzi al consumo (inflazione)** — dataflow ISTAT
`IT1,167_745_DF_DCSP_NIC1B2025_1,1.0` (NIC, base 2025=100, DSD
`DCSP_NIC1B2025`). Primo indicatore **mensile** di questa sezione (gli
altri due sono trimestrali). Mostriamo la variazione percentuale
tendenziale annua (stesso mese dell'anno precedente — il numero che la
stampa chiama "inflazione"), non l'indice puro, perché più leggibile;
l'indice (2025=100) viene comunque salvato nello snapshot per un uso
futuro. **Attenzione per chi riprende**: il codice territoriale del FVG
in questo dataflow resta `ITD4` (verificato nel codelist `CL_ITTER107`
usato da questo DSD) — alcuni esempi pubblici di questo stesso dataflow
per altre regioni mostrano codici come `ITC4` (Lombardia) che possono
far pensare, per analogia, a un ipotetico `ITH4` per il FVG: **non è
così**, verificato con una query reale che `ITH4` non restituisce nulla
di utile mentre `ITD4` sì (stesso codice già in uso per
disoccupazione/occupazione). La serie NIC base 2025 parte da gennaio
2026: non esiste storico precedente, a differenza degli altri due
indicatori che conservano ~3 anni. Dati reali verificati prima di
scrivere il codice: inflazione FVG da +0,8% (gennaio 2026) a +5,1%
(novembre 2026).

Entrambi aggiunti come nuovi pannelli nella stessa griglia della pagina
Economia (`components/EconomiaOccupazionePanel.tsx`,
`components/EconomiaPrezziPanel.tsx`, mirror diretto di
`EconomiaDisoccupazionePanel.tsx`), nuovi snapshot Supabase separati
(`economia:occupazione-fvg`, `economia:prezzi-fvg`) per non tornare a
rileggere/riformattare quello della disoccupazione, nuove chiavi di
traduzione in tutte e 5 le lingue del sito.

Una nota sul colore della freccia di variazione: nel pannello
Occupazione è invertito rispetto alla Disoccupazione (qui salire è una
buona notizia, quindi ▲ verde/▼ rosso, il contrario di lì); nel
pannello Prezzi la freccia resta neutra (nessun verde/rosso) perché
un'inflazione che accelera o rallenta non è un giudizio di "bene/male"
netto come un tasso di disoccupazione che sale o scende.

**Non verificato, segnalato come possibile sviluppo futuro** (emerso
dalla stessa ricognizione, non richiesto in questa consegna): PIL
regionale (ISTAT "Conti economici territoriali", solo annuale e con 1-2
anni di ritardo) e commercio estero regionale (dataflow
`IT1,DF_DCSE_CPA_ATECO2007_COE_A_Q_CONJ_REG,1.0`, trimestrale,
export/import per settore e paese di destinazione — trovato ma non
ancora verificato con una query reale per il codice FVG in questo
specifico dataflow).

## Idee future (annotate, non richieste esplicitamente per l'implementazione)

- **Strutture ricettive — implementate il 26/08/2026** (vedi sezioni dedicate sopra): hub + 8 pagine, arricchimento contatti da OpenStreetMap lo stesso giorno, poi scraping incrementale turismofvg.it per gli Agriturismi (sempre 26/08/2026, vedi "Agriturismi — scraping incrementale turismofvg.it" sopra per i dettagli — DevTools fornito dall'utente, stesso metodo già servito per Tennis/Sci/Autobus). **Prossimo passo su questo modulo**: estendere lo scraping turismofvg.it alle altre 7 categorie (B&B, Affittacamere, Campeggi, Alberghi Diffusi, Sociali, Marina, Rifugi) — richiede prima di verificare che URL/etichette HTML siano gli stessi osservati per Agriturismi (non garantito), idealmente con un altro campione reale fornito dall'utente per categoria prima di aggiungerla a `TURISMOFVG_CATEGORIE`.
- **Nuoto** (nuova sezione Sport, accanto a Calcio/Basket/Baseball), **accantonata il 25/08/2026 su richiesta dell'utente — da riprendere con la nuova stagione**. Fonte proposta dall'utente: `fin2026.microplustiming.com` (portale risultati FIN, piattaforma Microplus Timing) — es. `NU_2026_07_17-19_Trieste_web.php`, Campionato Regionale Assoluto FVG vasca lunga, Trieste 17-19 luglio 2026. Trovato finora: (1) la pagina base del meeting si legge con WebFetch, ma i link "profondi" a una singola gara (parametri `cat`/`page`/`spec`/`bat`, con `descIT`/`descEN`/`descFR` in base64) restituiscono 403 dal proxy di questa sessione — possibile blocco anti-bot sui link con parametri, non confermato; (2) i risultati delle singole gare NON sono nell'HTML iniziale ma caricati via JavaScript (funzioni tipo `LoadHistory_Calendar()`) da un endpoint non identificato — stesso tipo di ostacolo già visto con gli autobus TPL FVG, ma qui l'endpoint reale non è ancora noto; (3) esiste anche un prodotto ufficiale Microplus "Results Data Feed" (es. `crs-ta2026-rdf.microplustimingservices.com`) ma è dietro login, verosimilmente riservato a stampa accreditata/broadcaster, non un'opzione praticabile. **Prossimo passo quando si riprende**: chiedere all'utente di aprire una pagina risultati nel proprio browser, DevTools → tab Rete → filtro Fetch/XHR, cliccare su una gara e individuare la richiesta che carica i dati (stesso metodo che ha funzionato per gli autobus) — non ancora fatto. Nota di modello: il nuoto non ha una "classifica di campionato" come calcio/basket/baseball (`COMPETIZIONI_CALCIO`/`COMPETIZIONI_BASKET` in `scripts/ingest-light.mjs`, partite + classifica) — sono meeting singoli con risultati gara per gara, quindi anche una volta trovata la fonte tecnica andrà probabilmente ripensato il modello dati (elenco risultati per meeting, non classifica a punti). Discussa anche un'alternativa più leggera mai approfondita: solo calendario meeting FVG + link ai risultati ufficiali, senza estrarre i tempi.

## Prossimo passo

**Rifiuti — copertura GEA (provincia di Pordenone) completata il
30/09/2026** (vedi sezione dedicata sopra, "altri 11 comuni"): 24 comuni
GEA in tutto, calendario trascritto/verificato per ciascuno. Restano
fuori scope v1, per i comuni dove il PDF li prevede come servizio
separato dal porta a porta strutturato: sfalci e ramaglie, il servizio
cartone per le attività commerciali, e — per Montereale Valcellina,
Prata di Pordenone, Roveredo in Piano e San Quirino — anche umido/vetro/
pannolini (spiegati in nota, non a calendario). Da valutare in futuro
solo se l'utente lo richiede esplicitamente. **Nessun ingest reale da
GitHub Actions ancora eseguito con l'elenco comuni aggiornato** — da
osservare al prossimo giro schedulato.

Fatto un giro di audit + fix responsive, poi la fusione dei pannelli
homepage Bora·Vento + Pioggia e Livello mare + Livelli fiumi, poi
l'audit di accessibilità (vedi le tre sezioni "Fase 4" sopra) —
**nessuna delle tre cose ancora confermata dall'utente su un
browser/telefono vero o con uno screen reader**, dato che questa
sessione non ha accesso a nulla di tutto ciò per verificarlo
direttamente. Aggiunto anche il modulo Tennis (`/tennis`, vedi sezione
dedicata sopra) — prima versione aveva un bug di giocatori duplicati
(segnalato dall'utente, corretto il 25/08 con deduplicazione +
classifiche divise per 2ª/3ª/4ª categoria), **non ancora riconfermato
in produzione dopo il fix**. Aggiunto anche il modulo Sci (`/sci`, vedi
sezione dedicata sopra) — calendario gare FISI, **non ancora testato in
produzione**, e per natura della fonte (calendario che si popola nel
tempo) andrà ricontrollato più avanti nella stagione. Resta da fare
l'ultima area di Fase 4: performance (il dominio personalizzato,
`monitor.fvg.it`, è in corso a parte — record DNS in configurazione
presso il registrar, non ancora verificato su Vercel).

Il modulo Autobus ha 6 blocchi (Trieste, Udine, Gorizia, Pordenone,
Trieste Airport, Monfalcone — vedi nota "Autobus" sopra); solo Trieste è
stato confermato in produzione finora. Il modulo Ferrovie funziona (dati
raccolti correttamente, stati "cancellato"/"non partito" distinti, tutte
le 7 stazioni confermate). Idea annotata per il futuro (non richiesta
per l'implementazione): modulo Strutture ricettive (B&B ecc.). Altri
blocchi/fermate autobus verranno aggiunti in futuro su richiesta
esplicita dell'utente, stesso metodo di verifica (script dalla console
del browser).
