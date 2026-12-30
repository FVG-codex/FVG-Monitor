// Classificazione delle condizioni meteo OSMER in categorie discrete,
// condivisa fra:
// - lib/social/meteoMattino.tsx (icona del post social "Il meteo di oggi",
//   funzione storica `classificaIcona()`, qui ribattezzata
//   `classificaCondizione()` — stessa identica logica, solo spostata in un
//   modulo neutro per essere riusabile anche lato pagina, senza portarsi
//   dietro l'intero modulo "social" — che genera SVG/mappe e non è pensato
//   per essere importato in un componente client);
// - lib/meteoDescrizione.ts (29/12/2026, descrizione meteo generata da noi
//   invece del testo libero OSMER — vedi componenti/MeteoPanel.tsx).
//
// Non importa nulla di `next-intl`/React: resta testabile e riusabile da
// entrambi i lati (generazione social lato script, generazione descrizione
// lato componente client).

import type { IconaMeteo } from "./social/risorseMappa";

export type { IconaMeteo };

/**
 * Classifica un punto (città o zona) a partire dai campi STRUTTURATI e
 * SEPARATI del bollettino OSMER (`cielo`/`pioggia`/`temporale`/`nebbia`/
 * `neve`), con l'ordine di priorità storico (dal più al meno "severo"):
 * temporale > neve > pioggia/rovesci > nebbia > coperto > nuvoloso >
 * variabile > poco nuvoloso > sereno > fallback "variabile".
 *
 * NON adatta a testo libero/frasi intere (es. gli `alt` delle icone
 * "evoluzione diurna" di meteo.fvg.it, tipo "coperto con pioggie
 * abbondanti e nevicate") perché si basa sul valore proprio di ciascun
 * campo (es. `pioggia` contiene "assente"/"debole"/"forte", non la
 * parola "pioggia" stessa) — per quel caso vedi `classificaTestoLibero()`
 * sotto.
 */
export function classificaCondizione(
  z:
    | { cielo?: string | null; pioggia?: string | null; temporale?: string | null; nebbia?: string | null; neve?: string | null }
    | undefined
): IconaMeteo {
  const cielo = (z?.cielo ?? "").toLowerCase();
  const pioggia = (z?.pioggia ?? "").toLowerCase();
  const temporale = (z?.temporale ?? "").toLowerCase();
  const assente = (s: string) => !s || /assent|nessun|^no\b|^-$|non previst/.test(s);

  if (!assente(temporale)) return "temporale";
  // campo NEVE_DESCRIZIONE dell'XML (dal 18/12/2026) + vecchio controllo testuale
  if ((z?.neve ?? "").trim() || /neve|nevicat|nevischio/.test(pioggia) || /neve|nevicat/.test(cielo)) return "neve";
  if (!assente(pioggia)) {
    const deboleOLocale = /debol|isolat|local|spars|brev|possibil|occasional/.test(pioggia);
    return deboleOLocale && !/copert/.test(cielo) ? "rovesci" : "pioggia";
  }
  // "foschia" (frequente in pianura) non basta per l'icona nebbia: solo nebbia vera
  if (/nebbi/.test(cielo) || /^foschi/.test(cielo) || /nebbi/.test((z?.nebbia ?? "").toLowerCase())) return "nebbia";
  if (/copert/.test(cielo)) return "coperto";
  if (/molto nuvol|^nuvol|\bnuvoloso\b/.test(cielo) && !/poco nuvol/.test(cielo)) return "nuvoloso";
  if (/variab|parzial/.test(cielo)) return "variabile";
  if (/poco nuvol/.test(cielo)) return "poco-nuvoloso";
  if (/seren/.test(cielo)) return "sereno";
  return "variabile";
}

/**
 * Classifica un'unica frase di testo libero (non campi separati) nella
 * condizione dominante. Pensata per gli `alt` delle icone "evoluzione
 * diurna" del blocco "oggi" di meteo.fvg.it (es. "coperto", "coperto con
 * pioggie abbondanti e nevicate" — verificato dal vivo il 29/12/2026,
 * vedi fetchMeteoOggi() in scripts/ingest-light.mjs), dove non esistono
 * campi separati cielo/pioggia/temporale da controllare singolarmente.
 *
 * Stesso ordine di priorità di `classificaCondizione()` sopra. Ritorna
 * `null` (invece di un fallback) per un testo non riconosciuto: qui — a
 * differenza della funzione precedente, dove un campo "assente" è la
 * norma — un testo non classificabile è un segnale che il formato della
 * pagina sorgente potrebbe essere cambiato, da non confondere con
 * "sereno" o "variabile" scelti a caso.
 */
export function classificaTestoLibero(testo: string | null | undefined): IconaMeteo | null {
  if (!testo) return null;
  const t = testo.toLowerCase();
  if (/temporal/.test(t)) return "temporale";
  if (/neve|nevicat|nevischio/.test(t)) return "neve";
  if (/pioggia|piogge|rovesci|acquazzon/.test(t)) {
    const deboleOLocale = /debol|isolat|local|spars|brev|possibil|occasional/.test(t);
    return deboleOLocale && !/copert/.test(t) ? "rovesci" : "pioggia";
  }
  if (/nebbi/.test(t) || /foschi/.test(t)) return "nebbia";
  if (/copert/.test(t)) return "coperto";
  if (/molto nuvol|nuvoloso/.test(t) && !/poco nuvol/.test(t)) return "nuvoloso";
  if (/variab|parzial/.test(t)) return "variabile";
  if (/poco nuvol/.test(t)) return "poco-nuvoloso";
  if (/seren/.test(t)) return "sereno";
  return null;
}

// ---------------------------------------------------------------------
// Classificazione "a due assi" (29/12/2026, per lib/meteoDescrizione.ts)
// ---------------------------------------------------------------------
//
// `classificaCondizione()`/`classificaTestoLibero()` sopra restituiscono
// UNA sola categoria (serve per scegliere una sola icona/emoji). Per
// comporre una frase originale servono invece DUE informazioni
// indipendenti: la copertura del cielo (sereno…coperto) e, se presente,
// un fenomeno a parte (pioggia/temporale/neve/nebbia) — un bollettino
// reale ha spesso entrambe insieme (es. "cielo coperto" E "pioggia
// moderata" nello stesso punto), e una frase che le riporta entrambe è
// più informativa di un'unica icona che ne nasconde una.

export type CieloBase = "sereno" | "poco-nuvoloso" | "variabile" | "nuvoloso" | "coperto";
export type Fenomeno = "rovesci" | "pioggia" | "temporale" | "neve" | "nebbia";

/** Solo la copertura del cielo, dal campo CIELO_DESCRIZIONE (o equivalente) di un punto. */
export function classificaCieloBase(cielo: string | null | undefined): CieloBase | null {
  if (!cielo) return null;
  const t = cielo.toLowerCase();
  if (/copert/.test(t)) return "coperto";
  if (/molto nuvol|^nuvol|\bnuvoloso\b/.test(t) && !/poco nuvol/.test(t)) return "nuvoloso";
  if (/variab|parzial/.test(t)) return "variabile";
  if (/poco nuvol/.test(t)) return "poco-nuvoloso";
  if (/seren/.test(t)) return "sereno";
  return null;
}

/** Solo il fenomeno (pioggia/temporale/neve/nebbia), dai campi separati pioggia/temporale/neve/nebbia di un punto. */
export function classificaFenomeno(z: {
  pioggia?: string | null;
  temporale?: string | null;
  nebbia?: string | null;
  neve?: string | null;
}): Fenomeno | null {
  const pioggia = (z.pioggia ?? "").toLowerCase();
  const temporale = (z.temporale ?? "").toLowerCase();
  const assente = (s: string) => !s || /assent|nessun|^no\b|^-$|non previst/.test(s);

  if (!assente(temporale)) return "temporale";
  if ((z.neve ?? "").trim() || /neve|nevicat|nevischio/.test(pioggia)) return "neve";
  if (!assente(pioggia)) {
    const deboleOLocale = /debol|isolat|local|spars|brev|possibil|occasional/.test(pioggia);
    return deboleOLocale ? "rovesci" : "pioggia";
  }
  if (/nebbi/.test((z.nebbia ?? "").toLowerCase())) return "nebbia";
  return null;
}

/** Equivalente di `classificaCieloBase()` ma da un'unica frase di testo libero (vedi `classificaTestoLibero()` sopra per il perché). */
export function classificaCieloBaseTestoLibero(testo: string | null | undefined): CieloBase | null {
  if (!testo) return null;
  const t = testo.toLowerCase();
  if (/copert/.test(t)) return "coperto";
  if (/molto nuvol|^nuvol|\bnuvoloso\b/.test(t) && !/poco nuvol/.test(t)) return "nuvoloso";
  if (/variab|parzial/.test(t)) return "variabile";
  if (/poco nuvol/.test(t)) return "poco-nuvoloso";
  if (/seren/.test(t)) return "sereno";
  return null;
}

/** Equivalente di `classificaFenomeno()` ma da un'unica frase di testo libero. */
export function classificaFenomenoTestoLibero(testo: string | null | undefined): Fenomeno | null {
  if (!testo) return null;
  const t = testo.toLowerCase();
  if (/temporal/.test(t)) return "temporale";
  if (/neve|nevicat|nevischio/.test(t)) return "neve";
  if (/pioggia|piogge|rovesci|acquazzon/.test(t)) {
    const deboleOLocale = /debol|isolat|local|spars|brev|possibil|occasional/.test(t);
    return deboleOLocale && !/copert/.test(t) ? "rovesci" : "pioggia";
  }
  if (/nebbi/.test(t) || /foschi/.test(t)) return "nebbia";
  return null;
}
