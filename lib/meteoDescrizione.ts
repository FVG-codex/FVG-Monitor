// Descrizione meteo generata da noi, a partire dai soli dati STRUTTURATI
// già analizzati del bollettino OSMER (cielo/pioggia/temporale/neve/
// nebbia per zona o città, più le temperature min/max) — non il testo
// libero di OSMER (`situazione_generale`/`regione_testo`), che restava
// finora copiato parola per parola nei componenti del sito (richiesta
// dell'utente, 30/12/2026: "mi piacerebbe che la descrizione meteo del
// sito non sia esattamente quella di osmer").
//
// Principio: NON riscriviamo/paraphrasiamo il testo di OSMER (servirebbe
// comunque leggerlo, e un modello che lo "parafrasa" può introdurre
// imprecisioni — scartato come opzione, vedi la scelta esplicita
// dell'utente fra le alternative proposte). Componiamo invece una frase
// originale nostra, in ciascuna delle 5 lingue del sito, a partire dagli
// stessi campi strutturati già usati altrove (icona cielo di
// MeteoPanel.tsx, icona della card social in lib/social/meteoMattino.tsx)
// — stesso dato di partenza, parole nostre.
//
// Non un modello linguistico probabilistico: la "condizione dominante" è
// semplicemente quella più frequente fra i punti disponibili (zone o
// città), con un'eventuale frase aggiuntiva per un fenomeno (pioggia,
// temporale, neve, nebbia) presente altrove nella regione. Attenzione
// particolare alla correttezza grammaticale nelle 4 lingue diverse
// dall'italiano: le frasi sono scritte per restare corrette senza dover
// piegare un aggettivo al genere/numero del fenomeno (vedi i commenti sui
// singoli template in messages/*.json, chiave "meteo.generata").
//
// "OGGI" non ha cielo/pioggia/temporale strutturati nell'XML (solo testo
// libero + temperature, scaricati via fetchMeteoOggi() — vedi
// scripts/ingest-light.mjs): da questa stessa sessione, fetchMeteoOggi()
// estrae anche gli `alt` delle 3 icone "evoluzione diurna" (4/12/20) del
// blocco "oggi" di meteo.fvg.it (es. "coperto", "coperto con pioggie
// abbondanti e nevicate" — verificato dal vivo il 29/12/2026), unico dato
// strutturato disponibile per oggi: li trattiamo come testo libero da
// classificare con `classificaCieloBaseTestoLibero()`/
// `classificaFenomenoTestoLibero()` sotto, non con i campi separati usati
// per domani/dopodomani.

import {
  classificaCieloBase,
  classificaCieloBaseTestoLibero,
  classificaFenomeno,
  classificaFenomenoTestoLibero,
  type CieloBase,
  type Fenomeno,
} from "./meteoCondizione";

export type Traduttore = (chiave: string, valori?: Record<string, string | number>) => string;

type PuntoStrutturato = { cielo?: string | null; pioggia?: string | null; temporale?: string | null; nebbia?: string | null; neve?: string | null };
type PuntoTemperatura = { tmin?: string | null; tmax?: string | null };
export type EvoluzioneOraria = { ora: string; testo: string | null };

/** Tutti i numeri (anche con virgola/punto decimale, anche negativi) contenuti in una stringa come "6/9", "3" o "-2". */
function estraiNumeri(s: string | null | undefined): number[] {
  if (!s) return [];
  const trovati = s.match(/-?\d+(?:[.,]\d+)?/g);
  return trovati ? trovati.map((n) => Number(n.replace(",", "."))) : [];
}

/** Intervallo di temperatura complessivo da un insieme di punti con tmin/tmax (anche già a loro volta intervalli, es. "3/6"). */
function intervalloTemperatura(punti: PuntoTemperatura[]): { min: number; max: number } | null {
  const numeri = punti.flatMap((p) => [...estraiNumeri(p.tmin), ...estraiNumeri(p.tmax)]);
  if (numeri.length === 0) return null;
  return { min: Math.min(...numeri), max: Math.max(...numeri) };
}

const ORDINE_CIELO: CieloBase[] = ["coperto", "nuvoloso", "variabile", "poco-nuvoloso", "sereno"];
const ORDINE_FENOMENO: Fenomeno[] = ["temporale", "neve", "pioggia", "rovesci", "nebbia"];

/** La condizione più frequente fra quelle non nulle; a parità, la più "severa" (prima nell'ordine indicato). */
function moda<T extends string>(valori: (T | null)[], ordine: T[]): T | null {
  const presenti = valori.filter((v): v is T => v !== null);
  if (presenti.length === 0) return null;
  const conteggio = new Map<T, number>();
  for (const v of presenti) conteggio.set(v, (conteggio.get(v) ?? 0) + 1);
  let scelta = presenti[0];
  let max = 0;
  for (const v of ordine) {
    const n = conteggio.get(v) ?? 0;
    if (n > max) {
      max = n;
      scelta = v;
    }
  }
  return scelta;
}

/** Chiave di traduzione "cielo.*" già in uso altrove nel sito (vedi chiaveCielo() in components/MeteoPanel.tsx). */
function chiaveTraduzioneCielo(c: CieloBase): string {
  return (
    {
      sereno: "cielo.sereno",
      "poco-nuvoloso": "cielo.pocoNuvoloso",
      variabile: "cielo.variabile",
      nuvoloso: "cielo.nuvoloso",
      coperto: "cielo.coperto",
    } satisfies Record<CieloBase, string>
  )[c];
}

/**
 * Compone la descrizione (1–3 frasi, già tradotte) per un insieme di punti
 * (zone OSMER A1–A9, città, o — per "oggi" — fasce orarie dell'evoluzione
 * diurna). `cieli`/`fenomeni` sono già classificati (vedi le due varianti
 * di classificazione sotto, una per campi separati e una per testo
 * libero); `temperatura` da `intervalloTemperatura()`.
 */
function componiDescrizione(
  t: Traduttore,
  cieli: (CieloBase | null)[],
  fenomeni: (Fenomeno | null)[],
  temperatura: { min: number; max: number } | null
): string {
  const frasi: string[] = [];

  const cieloDominante = moda(cieli, ORDINE_CIELO);
  if (cieloDominante) {
    const frase = t("generata.cielo", { cielo: t(chiaveTraduzioneCielo(cieloDominante)) });
    // L'etichetta cielo.* è minuscola (riusata anche altrove in mezzo
    // frase, es. "Cielo coperto" in italiano) — nel template di EN/DE/
    // HR/SL cade invece a inizio frase ("{cielo} over most…"): la
    // maiuscola iniziale va quindi sempre forzata qui, non nel dizionario
    // (innocuo quando è già maiuscola, come nel caso italiano).
    frasi.push(frase.charAt(0).toUpperCase() + frase.slice(1));
  }

  const presenti = fenomeni.filter((f): f is Fenomeno => f !== null);
  if (presenti.length > 0) {
    const tipo = moda(presenti, ORDINE_FENOMENO)!;
    const conteggioTipo = presenti.filter((f) => f === tipo).length;
    const diffuso = conteggioTipo / fenomeni.length >= 0.5;
    frasi.push(t(`generata.fenomeno.${tipo}.${diffuso ? "diffuso" : "locale"}`));
  }

  if (temperatura) {
    frasi.push(
      temperatura.min === temperatura.max
        ? t("generata.temperaturaSingola", { val: temperatura.min })
        : t("generata.temperatura", { min: temperatura.min, max: temperatura.max })
    );
  }

  return frasi.join(" ");
}

/**
 * Descrizione per una scadenza con dati per-zona (DOMANI/DOPODOMANI): le
 * 9 zone OSMER A1–A9 per cielo/pioggia/temporale/neve/nebbia, le 4 città
 * per le temperature (il bollettino non dà temperature per zona, solo
 * per fascia altimetrica/capoluogo — stessa approssimazione già
 * dichiarata altrove nel sito, vedi ZONA_PER_CITTA/FASCIA_TEMP_PER_CITTA
 * in scripts/ingest-light.mjs).
 */
export function generaDescrizionePerZona(
  t: Traduttore,
  zone: PuntoStrutturato[],
  citta: PuntoTemperatura[]
): string {
  const cieli = zone.map((z) => classificaCieloBase(z.cielo));
  const fenomeni = zone.map((z) => classificaFenomeno(z));
  return componiDescrizione(t, cieli, fenomeni, intervalloTemperatura(citta));
}

/**
 * Descrizione per "OGGI": nessun campo strutturato cielo/pioggia/
 * temporale (solo testo libero + temperature nell'HTML di
 * meteo.fvg.it) — usiamo invece le 3 fasce orarie dell'"evoluzione
 * diurna" (4/12/20), classificando il testo libero di ciascuna icona.
 * Se l'evoluzione non è disponibile (snapshot precedente a questa
 * modifica, o pagina sorgente cambiata), la funzione ritorna solo la
 * frase sulle temperature (se note) — mai testo inventato.
 */
export function generaDescrizioneOggi(
  t: Traduttore,
  evoluzione: EvoluzioneOraria[],
  citta: PuntoTemperatura[]
): string {
  const testi = evoluzione.map((e) => e.testo);
  const cieli = testi.map((testo) => classificaCieloBaseTestoLibero(testo));
  const fenomeni = testi.map((testo) => classificaFenomenoTestoLibero(testo));
  return componiDescrizione(t, cieli, fenomeni, intervalloTemperatura(citta));
}
