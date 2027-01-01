import type { ProvinciaSlug } from "@/lib/province";

// Farmacie — dataset Socrata "Farmacie di turno" (jbxd-m6xe) su
// dati.friuliveneziagiulia.it. Vedi ingestFarmacie() in
// scripts/ingest-light.mjs per i dettagli di ingestione e la nota
// importante sulla finestra dati (solo "oggi + domani mattina", non una
// tabella oraria settimanale permanente).
//
// Un'unica snapshot Supabase ("farmacie") contiene TUTTE le farmacie
// della regione (non solo quelle di turno oggi), ciascuna con TUTTE le
// proprie fasce orarie di oggi (`orariOggi`: normali E turno). Due
// pagine leggono la stessa snapshot filtrandola client-side:
// `/farmacie-tutte` (tutte) e `/farmacie-di-turno` (solo chi ha almeno
// una fascia `tipo === "turno"` oggi, via `diTurnoOggi()` sotto) — hub
// `/farmacie` con una card per ciascuna, stesso pattern di Sport e
// Strutture ricettive.

export type FasciaOraria = {
  da: string; // ISO, es. "2026-08-26T09:00:00.000"
  a: string | null;
  tipo: "normale" | "turno";
};

export type VoceFarmacia = {
  nome: string;
  comune: string | null;
  indirizzo: string | null;
  telefono: string | null;
  lat: number | null;
  lon: number | null;
  orariOggi: FasciaOraria[];
  // "Domani" (31/12/2026, richiesto dall'utente per /farmacie-di-turno):
  // fasce il cui `da` cade nella data di domani, stesso dataset di
  // orariOggi (vedi ingestFarmacie() in scripts/ingest-light.mjs). Quasi
  // sempre VUOTO: verificato dal vivo sul dataset reale che, in un
  // momento qualunque della giornata, solo una manciata di farmacie su
  // 417 ha già una fascia di domani pubblicata (il resto compare più
  // avanti nella stessa giornata, mano a mano che la Regione aggiorna il
  // dato) — vedi diTurnoDomani() sotto e la nota in FarmaciePage.tsx su
  // come questo viene comunicato in UI, mai nascosto.
  orariDomani: FasciaOraria[];
};

export type FarmacieProvincia = { totale: number; farmacie: VoceFarmacia[] };

export type SnapshotFarmacie = {
  data: string; // "YYYY-MM-DD", Europe/Rome
  per_provincia: Partial<Record<ProvinciaSlug, FarmacieProvincia>>;
};

// Una fascia che inizia ESATTAMENTE a mezzanotte di oggi e finisce oggi
// stesso è la coda del turno di IERI SERA (lo stesso turno notturno,
// spezzato in due righe dal dataset sul confine di giornata): è già
// terminata da ore quando qualcuno guarda la pagina durante il giorno,
// quindi non deve contare come "di turno oggi" — altrimenti compaiono
// farmacie il cui turno è chiuso da stamattina presto, dando
// l'impressione (sbagliata) che siano le uniche disponibili oggi.
// Una fascia che INIZIA oggi e finisce domani (il vero turno notturno
// di STANOTTE, non ancora cominciato o in corso) non è toccata da
// questo controllo e continua a contare correttamente.
//
// Stessa identica regola già applicata al post social delle farmacie di
// turno (`codaDiIeri` in lib/social/farmacieTurno.tsx, 31/12/2026) ma
// non ancora qui: causa diretta del conteggio "farmacie di turno" che
// il 01/01/2027 mostrava solo turni notturni già chiusi e zero turni
// diurni, dando l'impressione di un dato incompleto quando il vero
// problema era solo questo filtro mancante.
function codaDiIeriSera(o: FasciaOraria): boolean {
  return o.da.slice(11, 16) === "00:00" && !!o.a && o.a.slice(0, 10) === o.da.slice(0, 10);
}

export function diTurnoOggi(f: VoceFarmacia): boolean {
  return f.orariOggi.some((o) => o.tipo === "turno" && !codaDiIeriSera(o));
}

// "Domani" (31/12/2026) — stessa logica di diTurnoOggi(), sul campo
// orariDomani invece di orariOggi. Vedi la nota su quel campo per i
// limiti di completezza del dato: una farmacia "di turno domani" qui
// è certamente corretta quando risulta tale (il dato non viene mai
// inventato), ma l'ASSENZA di una farmacia da questo elenco non
// significa necessariamente "non è di turno domani" — può solo
// significare "la Regione non l'ha ancora pubblicato".
export function diTurnoDomani(f: VoceFarmacia): boolean {
  return f.orariDomani.some((o) => o.tipo === "turno");
}

// Data di domani da una data "YYYY-MM-DD" già in Europe/Rome (stessa
// convenzione di prossimaDomenicaEuropeRome() sopra: una data pura va
// trattata come UTC mezzanotte, nessun fuso da applicare una seconda
// volta).
export function domaniIso(oggiIso: string): string {
  const d = new Date(`${oggiIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Usata da FarmaciePage.tsx per mostrare le fasce del giorno selezionato
// (oggi/domani) con lo STESSO codice di rendering/mappa già esistente,
// che legge `orariOggi` — invece di duplicare la UI per i due giorni,
// qui si restituisce una copia delle farmacie con `orariOggi` sostituito
// dalle fasce del giorno scelto. Effetto collaterale voluto e corretto:
// statoApertura() confronta sempre le fasce con la data di OGGI reale
// (orologio del visitatore) — per una farmacia mostrata nella vista
// "domani", le sue fasce sono datate domani, quindi statoApertura()
// restituisce sempre "sconosciuto" (nessun pallino aperta/chiusa), che è
// esattamente la risposta onesta: non si può sapere se una farmacia è
// aperta "adesso" in un giorno che non è ancora iniziato.
export function conOrariDelGiorno(farmacie: VoceFarmacia[], giorno: "oggi" | "domani"): VoceFarmacia[] {
  if (giorno === "oggi") return farmacie;
  return farmacie.map((f) => ({ ...f, orariOggi: f.orariDomani }));
}

// "Aperta domenica" (20/12/2026, richiesto dall'utente): a differenza di
// diTurnoOggi() sopra, qui contano TUTTE le fasce di oggi, normali
// incluse — non solo quelle di turno. Verificato sul dataset reale di
// una domenica (20/12/2026): oltre alle farmacie di turno (42 fasce
// all'indice 0), alcune farmacie hanno anche un vero orario "normale" la
// domenica (es. quelle dentro centri commerciali/ospedali) — andrebbero
// perse con un filtro solo-turno, mentre la domanda dell'utente era
// "quali farmacie sono APERTE domenica", non "quali sono di turno".
export function apertaOggi(f: VoceFarmacia): boolean {
  return f.orariOggi.length > 0;
}

// Prossima domenica, oggi compresa se oggi è già domenica (20/12/2026,
// richiesto dall'utente per la sotto-sezione "Farmacie aperte questa
// domenica"). Riceve la data "YYYY-MM-DD" già in fuso Europe/Rome (es.
// da adessoEuropeRome().slice(0, 10) o da SnapshotFarmacie.data) — non
// fa conversioni di fuso proprie, stessa convenzione di formattaData()
// in FarmaciePage.tsx: una data pura va trattata come UTC mezzanotte per
// evitare di applicare un fuso una seconda volta.
//
// IMPORTANTE (vedi anche FarmacieDomenicaPage.tsx): il dataset Socrata
// "Farmacie di turno" copre solo "oggi + un po' di domani" (vedi nota in
// ingestFarmacie(), scripts/ingest-light.mjs) — NON esiste una
// programmazione anticipata di settimane. Verificato dal vivo il
// 20/12/2026 (una domenica): interrogando tutte le fasce orarie fino
// all'indice 16, la data più lontana nel futuro presente in TUTTO il
// dataset era "domani", mai oltre. Questa funzione calcola comunque la
// data della prossima domenica (serve per sapere QUALE domenica
// mostrare, e per l'etichetta da mostrare quando non è ancora
// disponibile) — il confronto con la data reale della snapshot
// (`SnapshotFarmacie.data`) decide se i dati esistono già o no.
export function prossimaDomenicaEuropeRome(oggiIso: string): string {
  const d = new Date(`${oggiIso}T00:00:00Z`);
  const giornoSettimana = d.getUTCDay(); // 0 = domenica, 1 = lunedì, ... 6 = sabato
  const giorniDaAggiungere = giornoSettimana === 0 ? 0 : 7 - giornoSettimana;
  d.setUTCDate(d.getUTCDate() + giorniDaAggiungere);
  return d.toISOString().slice(0, 10);
}

// Estrae "HH:MM" direttamente dalla stringa ISO, senza passare da Date
// (stesso motivo documentato in ingest-light.mjs: non è garantito che
// l'ora nel dataset sia UTC, e gli orari osservati sono coerenti solo
// con "ora locale già inclusa nella stringa").
function orario(iso: string): string {
  return iso.slice(11, 16);
}

// Segnalato dall'utente il 06/09/2026 (screenshot): una fascia come
// "Turno 00:00–08:30 (giorno succ.)" si legge facilmente come "finita
// stamattina alle 8:30" se non si nota la piccola annotazione finale —
// in evidente contraddizione con il badge "Aperta ora" ancora attivo ben
// oltre quell'ora (statoApertura() sotto è comunque corretta: la fascia
// comincia davvero oggi a mezzanotte e finisce davvero domani mattina —
// verificato sul dato Socrata grezzo per più farmacie, es. "Dr. Di
// Marino"/Fogliano Redipuglia e "Comunale 1 - S.Andrea"/Gorizia,
// entrambe con `orari_0_da` = oggi 00:00:00.000 e `orari_0_a` = domani
// 08:30:00.000, tipo "turno" — un turno di reperibilità/notturno esteso,
// non un bug di ingestione: `ingestFarmacie()` legge `orari_N_a` dallo
// STESSO indice N di `orari_N_da`, nessuno scambio possibile). Il
// problema era quindi solo di leggibilità del testo, non della logica
// aperta/chiusa: quando la fascia finisce il giorno dopo, l'etichetta
// ora esplicita "da oggi"/"a domani" su entrambi gli estremi, non
// un'annotazione facile da non notare in fondo alla riga.
export function formattaFascia(f: FasciaOraria): string {
  const giornoDa = f.da.slice(0, 10);
  const finisceDomani = f.a !== null && f.a.slice(0, 10) !== giornoDa;
  const etichetta = f.tipo === "turno" ? "Turno" : "Orario";
  if (finisceDomani) {
    return `${etichetta} da oggi ${orario(f.da)} a domani ${orario(f.a as string)}`;
  }
  return `${etichetta} ${orario(f.da)}–${f.a ? orario(f.a) : "?"}`;
}

// "Aperta ora" / "Chiusa ora" (26/08/2026, richiesto dall'utente).
//
// "sconosciuto" quando la farmacia non ha nessuna fascia oggi (vedi
// nota sopra sulla finestra dati) — mostrato senza pallino invece di
// azzardare uno stato, coerente con "mai un dato inventato".
export type StatoApertura = "aperta" | "chiusa" | "sconosciuto";

export function statoApertura(f: VoceFarmacia, adesso: string): StatoApertura {
  if (f.orariOggi.length === 0) return "sconosciuto";

  // Guardia aggiunta il 27/08/2026, dopo una segnalazione dell'utente:
  // una farmacia con orario 08:30–12:30 risultava "Chiusa ora" alle
  // 10:26, in pieno orario di apertura. Causa: se la snapshot non è
  // ancora stata aggiornata per la giornata corrente (es. ingestione in
  // ritardo — capitato il giorno prima con un'esecuzione GitHub Actions
  // rimasta "queued"), le fasce in `orariOggi` restano datate ieri
  // mentre `adesso` (calcolato nel browser del visitatore) è già oggi:
  // nel confronto per stringa sotto, una data di ieri risulta SEMPRE
  // "prima" di qualunque ora di oggi, quindi `adessoMin < a` è sempre
  // falso e il risultato è "chiusa" per ogni farmacia, qualunque sia
  // l'ora reale — un falso negativo silenzioso, mai un dato inventato
  // andrebbe mostrato con sicurezza (pallino rosso) se in realtà non lo
  // sappiamo. Si considerano quindi solo le fasce datate come "oggi"
  // secondo lo stesso `adesso` (non come "oggi" secondo l'ingestione,
  // possibilmente disallineata) — se nessuna corrisponde, la snapshot
  // non ha ancora dati affidabili per la giornata corrente: meglio
  // "sconosciuto" (nessun pallino) che un "chiusa" potenzialmente falso.
  const adessoData = adesso.slice(0, 10);
  const fasceOggi = f.orariOggi.filter((fascia) => fascia.da.slice(0, 10) === adessoData);
  if (fasceOggi.length === 0) return "sconosciuto";

  // Confronto per stringa (non Date), sugli stessi 16 caratteri
  // "YYYY-MM-DDTHH:MM" usati da adessoEuropeRome() sotto — coerente con
  // gli orari_N_da/a del dataset, "ora locale già inclusa nella
  // stringa" (vedi ingest-light.mjs). Confrontare come Date rischierebbe
  // di applicare un fuso sbagliato una seconda volta, stesso motivo già
  // documentato altrove in questo file.
  const adessoMin = adesso.slice(0, 16);
  const aperta = fasceOggi.some((fascia) => {
    const da = fascia.da.slice(0, 16);
    const a = fascia.a ? fascia.a.slice(0, 16) : null;
    return adessoMin >= da && (a === null || adessoMin < a);
  });
  return aperta ? "aperta" : "chiusa";
}

// "Adesso" in Europe/Rome (fuso della fonte, NON quello del browser di
// chi visita — un visitatore da un altro fuso avrebbe altrimenti un
// confronto sbagliato), formato "YYYY-MM-DDTHH:MM" — stesso formato
// (troncato) dei valori orari_N_da/a del dataset, per il confronto per
// stringa in statoApertura(). `hourCycle: "h23"` esplicito: alcuni
// ambienti restituiscono "24:00" invece di "00:00" a mezzanotte con
// `hour12: false` da solo.
export function adessoEuropeRome(): string {
  const parti = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (tipo: string) => parti.find((p) => p.type === tipo)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
