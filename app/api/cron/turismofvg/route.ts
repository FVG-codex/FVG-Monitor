// TurismoFVG — Eventi + Strutture ricettive (8 categorie) + Piste
// ciclabili turismofvg.it (4 serie) spostati qui da scripts/ingest-light.mjs
// (GitHub Actions) il 17/12/2026, stesso schema di
// app/api/cron/guardie-mediche/route.ts e
// app/api/cron/pronto-soccorso/route.ts: vedi i commenti estesi sopra
// ingestEventi()/ingestTurismoFvgCategoria()/ingestTfvgbCategoria()/
// ingestTurismoFvgBikeSerie() in quello script per i dettagli completi di
// ogni fonte, e claude/fvgmonitor-stato.md (sessione del 17/12/2026) per
// la diagnosi completa.
//
// **Il problema che questa route risolve**: /admin/dati segnalava 12
// fonti di questo dominio ferme, da date diverse tra il 9 settembre e il
// 4 dicembre 2026 (Eventi turismofvg + le 8 categorie di Strutture
// ricettive gestite da turismofvg.it + le 4 serie di Piste ciclabili
// turismofvg.it). Verificato dal vivo (browser collegato al computer
// dell'utente) che www.turismofvg.it/eventi ha selettori HTML ancora
// perfettamente validi e restituisce eventi reali per la finestra di
// date richiesta — NON è quindi un cambio di struttura della pagina.
// L'utente ha poi confermato con un curl reale dalla propria rete
// (17/12/2026) che www.turismofvg.it risponde HTTP 200 — stesso identico
// schema già diagnosticato per Acegas/Carburanti/Guardie mediche/Pronto
// soccorso: un blocco lato server rivolto a IP di tipo datacenter/cloud
// (GitHub Actions), non un problema della fonte. Questa route esiste per
// scoprire se l'infrastruttura Vercel ne è esente (non garantito, stesso
// avvertimento già scritto per le altre route di questo tipo).
//
// **piste-ciclabili-geocoding è volutamente ESCLUSO da questa route**:
// pur avendo un nome simile, quella fonte interroga
// nominatim.openstreetmap.org (geocoding inverso), non turismofvg.it —
// causa radice diversa, non verificata qui, lasciata come voce separata
// nel backlog.
//
// **Nessuna disattivazione dei job in scripts/ingest-light.mjs**: restano
// attivi ogni 15 minuti da GitHub Actions, innocui se bloccati
// (Promise.allSettled in main() isola i job falliti l'uno dall'altro) e
// pronti a riprendere da soli se il blocco dovesse sparire. Le funzioni
// equivalenti là usano una cache "read-modify-write" (indice + schede di
// dettaglio scaricate a poche alla volta, mai perse) sullo stesso id di
// questa route: nessuna corruzione possibile tra i due scrittori perché
// ENTRAMBI leggono prima lo stato attuale da Supabase e ci scrivono sopra
// un oggetto intero coerente (mai una scrittura parziale/a campi) — nello
// scenario peggiore (i due scrittori eseguono quasi in contemporanea) uno
// dei due aggiornamenti "vince" per intero, non si mischiano campi di
// esecuzioni diverse. Dato che GitHub Actions resta bloccato per questo
// dominio, in pratica è sempre questa route Vercel a scrivere davvero.
//
// **strutture-ricettive (il dataset pubblico) non è toccato qui**: quella
// snapshot continua a essere scritta da ingestStruttureRicettive() su
// GitHub Actions (fonte dati.friuliveneziagiulia.it, Socrata, non
// bloccata) — quando turismofvg.it è irraggiungibile da lì si limita a
// un arricchimento contatti più povero (ripiego su OpenStreetMap). Non
// appena questa route aggiorna le cache turismofvg:*/piste-ciclabili-
// turismofvg-*, la prossima esecuzione di ingestStruttureRicettive() le
// userà automaticamente via leggiSnapshotEsistente() — nessuna modifica
// necessaria a quella funzione.
//
// **Differenza deliberata rispetto a scripts/ingest-light.mjs: questa
// route riscrive SEMPRE lo snapshot (updated_at fresco) su ogni fetch
// riuscito**, anche se indice/dettagli non sono cambiati rispetto alla
// cache — lo script originale evita la riscrittura in quel caso per non
// gonfiare la tabella `history` con righe identiche ogni 15 minuti (v.
// commento STORICO_ATTIVO). Qui, girando una sola volta al giorno, quel
// problema di volume non esiste (al massimo 13 righe/giorno), mentre il
// segnale di freschezza in /admin/dati È lo scopo primario di questa
// route: un dato arrivato invariato da una fonte raggiungibile conta
// comunque come "controllato oggi e trovato a posto".
//
// **Tetti per esecuzione ridotti rispetto all'originale**: lo script
// GitHub Actions può permettersi tetti più larghi (20/10/8 schede nuove
// per tipo) perché gira ogni 15 minuti con un timeout di 10 minuti a
// disposizione. Questa route gira una sola volta al giorno con
// maxDuration=60s (stesso tetto già usato con successo in questo progetto
// da rifiuti-acegas/route.ts) e lancia tutte le 13 sotto-fonti in
// parallelo (Promise.allSettled, stesso principio di isolamento di
// main()) — tetti più bassi (8/5/5 schede nuove, vedi costanti sotto)
// tengono il tempo totale entro quel budget anche nel caso peggiore.
// **Conseguenza onesta**: il recupero dell'arretrato di mesi di schede
// mai scaricate sarà molto più lento di prima (una volta al giorno invece
// che ogni 15 minuti, ~1/96 della velocità) — per categorie con un grande
// arretrato (es. Affittacamere, 549 strutture) può richiedere settimane
// per essere scaricato per intero. L'indice resta comunque aggiornato ad
// ogni esecuzione (non soggetto a questo limite), solo le schede di
// DETTAGLIO (contatti) seguono il backfill incrementale.
//
// **Semplificazione rispetto a scripts/ingest-light.mjs**: essendo questo
// un file TypeScript (non lo script .mjs, che non può importare moduli
// TS), la provincia di un percorso bike viene qui derivata riusando
// `provinciaPrevalente()` di lib/comuniFvg.ts invece di duplicare
// l'elenco dei 215 comuni come fa TURISMOFVG_BIKE_COMUNE_PROVINCIA nello
// script originale.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as cheerio from "cheerio";
import { provinciaPrevalente } from "@/lib/comuniFvg";
import type { SnapshotPisteCiclabiliTurismoFvg, PercorsoTurismoFvgBike, PuntoNominato } from "@/lib/pisteCiclabili";

// ---------------------------------------------------------------------
// Helper condivisi (stesso comportamento di fetchConRetry()/testo() in
// scripts/ingest-light.mjs)
// ---------------------------------------------------------------------

const TIMEOUT_MS_DEFAULT = 20_000;

async function fetchConRetry(url: string, options: RequestInit = {}, tentativi = 3): Promise<Response> {
  let ultimoErrore: unknown;
  for (let i = 0; i < tentativi; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS_DEFAULT);
    try {
      return await fetch(url, { ...options, signal: controller.signal, cache: "no-store" });
    } catch (err) {
      ultimoErrore = err;
      if (i < tentativi - 1) await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  throw ultimoErrore;
}

function testo(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

const USER_AGENT = "Mozilla/5.0 (compatible; FVGMonitorBot/1.0)";

async function leggiSnapshotEsistente(supabase: SupabaseClient, id: string): Promise<any | null> {
  const { data, error } = await supabase.from("snapshots").select("data").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return data.data ?? null;
}

async function upsertSnapshot(supabase: SupabaseClient, id: string, module: string, data: unknown): Promise<void> {
  const { error } = await supabase.from("snapshots").upsert({
    id,
    module,
    zone: null,
    data,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Upsert fallito per ${id}: ${error.message}`);
}

type EsitoSottoFonte = { id: string; ok: boolean; dettaglio: string };

// =======================================================================
// EVENTI — www.turismofvg.it/eventi (scraping HTML, cheerio)
// =======================================================================

const EVENTI_BASE_URL = "https://www.turismofvg.it/eventi";
const EVENTI_FINESTRA_GIORNI = 14; // oggi + 13 giorni successivi
const EVENTI_MAX_PAGINE_PER_FINESTRA = 6; // ridotto da 12 (vedi nota tetti in testa al file)
// Tetto più ampio per le finestre dedicate di un solo giorno (vedi
// `ingestEventi()` sotto) — qui non competiamo per lo stesso budget di
// pagine degli altri 13 giorni, quindi possiamo permettercene qualcuna
// in più pur restando ben dentro il budget di 60s condiviso con le
// altre 12 sotto-fonti (che girano in parallelo, non in coda).
const EVENTI_MAX_PAGINE_GIORNO_SINGOLO = 12;
const EVENTI_MESI_ABBR_IT = ["GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"];

// **Bug reale (29/12/2026)**: l'utente ha segnalato che "weekend" e
// "prossimi 14 giorni" restavano vuoti/troncati su /eventi, pur
// funzionando "oggi"/"domani". Due round di fix su scripts/ingest-light.mjs
// (27-28/12/2026, vedi i commenti estesi lì) non avevano risolto nulla
// — perché quel file non è più la fonte reale per Eventi in produzione
// da quando esiste QUESTA route (17/12/2026, vedi il commento in testa
// al file): turismofvg.it è bloccato per le richieste da GitHub Actions
// (IP datacenter), quindi `ingestEventi()` in scripts/ingest-light.mjs
// fallisce silenziosamente ad ogni esecuzione, e i dati realmente
// pubblicati vengono sempre da questa route Vercel — che aveva ancora
// la VECCHIA logica (oggi/domani/weekend derivati filtrando un'unica
// finestra combinata, già soggetta allo stesso bug originale del
// 27/12: un solo giorno molto denso (qui basta anche meno, visto il
// tetto di sole 6 pagine) satura la finestra condivisa prima che
// compaiano i giorni successivi). Stesso fix concettuale già applicato
// e verificato dal vivo in scripts/ingest-light.mjs, riportato qui
// (senza la parte di pause/ri-conferma pensata per un sospetto blocco
// IP su GitHub Actions — qui gira da Vercel, non diagnosticato come
// bloccato, quindi non necessaria): la finestra combinata resta
// com'era per "prossimi", ma "oggi"/"domani"/"weekend" vengono
// ricalcolati con finestre dedicate di un solo giorno quando quella
// combinata risulta troncata dal proprio tetto di sicurezza.

function oggiEuropeRome(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
}

function eventiDataAggiungiGiorni(dataIso: string, giorni: number): string {
  const d = new Date(`${dataIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + giorni);
  return d.toISOString().slice(0, 10);
}

function eventiCostruisciFinestra(oggiIso: string) {
  const date: { iso: string; giorno: string; mese: string }[] = [];
  for (let i = 0; i < EVENTI_FINESTRA_GIORNI; i++) {
    const iso = eventiDataAggiungiGiorni(oggiIso, i);
    const [, meseNum, giornoNum] = iso.split("-").map(Number);
    date.push({ iso, giorno: String(giornoNum), mese: EVENTI_MESI_ABBR_IT[meseNum - 1] });
  }
  return date;
}

function eventiProssimoWeekend(oggiIso: string) {
  const giornoSettimana = new Date(`${oggiIso}T12:00:00Z`).getUTCDay();
  let giorniAlSabato: number;
  if (giornoSettimana === 6) giorniAlSabato = 0;
  else if (giornoSettimana === 0) giorniAlSabato = -1;
  else giorniAlSabato = 6 - giornoSettimana;
  const domenica = eventiDataAggiungiGiorni(oggiIso, giorniAlSabato + 1);
  return {
    sabato: giorniAlSabato < 0 ? null : eventiDataAggiungiGiorni(oggiIso, giorniAlSabato),
    domenica,
  };
}

function eventiUrlAssoluto(href: string | undefined | null): string | null {
  if (!href) return null;
  return href.startsWith("http") ? href : `https://www.turismofvg.it${href}`;
}

function eventiEstraiImmagine($el: cheerio.Cheerio<any>): string | null {
  const style = $el.attr("style") || "";
  const m = style.match(/background-image:\s*url\('([^']+)'\)/);
  return m ? eventiUrlAssoluto(m[1]) : null;
}

function eventiEstraiCard($: cheerio.CheerioAPI, el: any) {
  const $el = $(el);
  const link = eventiUrlAssoluto($el.attr("href"));
  if (!link) return null;

  const giornoGrezzo = $el.find(".info_date .col1 strong").first().text().trim();
  const giorno = giornoGrezzo && !Number.isNaN(parseInt(giornoGrezzo, 10)) ? String(parseInt(giornoGrezzo, 10)) : "";
  const mese = $el.find(".info_date .col1 p").first().text().trim().toUpperCase();
  const luogo = $el.find(".info_location .col2, .info_date .col2").first().text().trim();
  const orario = $el.find(".info_hour .col2").first().text().trim();
  let categoria = $el.find(".info_category .col2").first().text().trim();
  if (!categoria) {
    const titleAttr = $el.find(".info_date .col3").first().attr("title");
    categoria = titleAttr ? titleAttr.trim() : "";
  }
  const titolo = $el.find(".item_title h1 strong, .item_title h2 strong").first().text().trim();
  const immagine = eventiEstraiImmagine($el);

  if (!titolo || !giorno || !mese) return null;
  return { titolo, luogo, giorno, mese, orario, categoria, immagine, link };
}

// Ritorna anche `troncato`: true SOLO se il ciclo è uscito per aver
// esaurito `maxPagine` senza un segnale di fine naturale (pagina
// vuota, bottone "carica altri" assente) — cioè quando non possiamo
// essere certi di aver visto tutti gli eventi della finestra. Usato da
// `ingestEventi()` per decidere se la finestra combinata di 14 giorni
// basta da sola (caso comune) o se serve il fallback con le finestre
// dedicate di un solo giorno (giorno eccezionalmente denso).
async function eventiFetchFinestra(startIso: string, endIso: string, maxPagine = EVENTI_MAX_PAGINE_PER_FINESTRA) {
  const card: ReturnType<typeof eventiEstraiCard>[] = [];
  let troncato = true;
  for (let pagina = 0; pagina < maxPagine; pagina++) {
    const url = `${EVENTI_BASE_URL}?hidehighlights=true&start=${startIso}&end=${endIso}&page=${pagina}`;
    const res = await fetchConRetry(url, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) {
      if (pagina === 0) throw new Error(`HTTP ${res.status}`);
      troncato = false;
      break;
    }

    const $ = cheerio.load(await res.text());
    const trovate = $("a.c-eventsResults__item").toArray();
    if (trovate.length === 0) {
      troncato = false;
      break;
    }

    let aggiunteValide = 0;
    for (const el of trovate) {
      const c = eventiEstraiCard($, el);
      if (c) {
        card.push(c);
        aggiunteValide++;
      }
    }

    // Stesso segnale già scoperto dal vivo in scripts/ingest-light.mjs
    // (27/12/2026): oltre l'ultimo evento reale, il sito continua a
    // restituire pagine non vuote con "carica altri" presente ma piene
    // di schede senza struttura data valida — una pagina con card
    // trovate ma zero valide è il segnale pratico di "fine dei
    // risultati veri".
    if (aggiunteValide === 0) {
      troncato = false;
      break;
    }

    if ($("a.js-loadmorebox__button").length === 0) {
      troncato = false;
      break;
    }
  }
  return { card: card.filter((c): c is NonNullable<typeof c> => c !== null), troncato };
}

// Risolve una lista di card grezze (giorno/mese testuali) in eventi con
// `dataIso` nota, scartando (senza data indovinata) quelle il cui
// giorno/mese non corrisponde a nessuna data attesa, e deduplicando per
// link+data. Usata sia per la finestra combinata sia per ciascuna
// finestra di un solo giorno.
function eventiRisolviCard(
  cardGrezze: ReturnType<typeof eventiEstraiCard>[],
  finestraLookup: Map<string, string>
): { risolte: (ReturnType<typeof eventiEstraiCard> & { dataIso: string })[]; scartate: number } {
  const risolte: (ReturnType<typeof eventiEstraiCard> & { dataIso: string })[] = [];
  const visti = new Set<string>();
  let scartate = 0;
  for (const c of cardGrezze) {
    const dataIso = finestraLookup.get(`${c!.giorno}|${c!.mese}`);
    if (!dataIso) {
      scartate++;
      continue;
    }
    const chiave = `${c!.link}|${dataIso}`;
    if (visti.has(chiave)) continue;
    visti.add(chiave);
    risolte.push({ ...(c as NonNullable<typeof c>), dataIso });
  }
  return { risolte, scartate };
}

async function ingestEventi(supabase: SupabaseClient): Promise<EsitoSottoFonte> {
  const id = "eventi:turismofvg";
  const oggiIso = oggiEuropeRome();
  const finestra = eventiCostruisciFinestra(oggiIso);
  const ultimaIso = finestra[finestra.length - 1].iso;
  const domaniIso = finestra[1]?.iso ?? null;
  const { sabato: sabatoIso, domenica: domenicaIso } = eventiProssimoWeekend(oggiIso);
  const finestraLookup = new Map(finestra.map((f) => [`${f.giorno}|${f.mese}`, f.iso]));

  const { card, troncato } = await eventiFetchFinestra(oggiIso, ultimaIso);
  if (card.length === 0) {
    throw new Error("nessuna card estratta — struttura HTML cambiata o filtro start/end non funzionante");
  }

  const { risolte: eventiConData, scartate } = eventiRisolviCard(card, finestraLookup);
  eventiConData.sort((a, b) => (a.dataIso < b.dataIso ? -1 : a.dataIso > b.dataIso ? 1 : 0));

  // "Oggi"/"domani"/"weekend": nel caso comune (nessun giorno
  // eccezionalmente denso, la finestra combinata sopra NON è troncata)
  // derivati per semplice filtro da `eventiConData`, già completo in
  // quel caso. Solo se la finestra combinata risulta troncata dal
  // proprio tetto di sicurezza (bug reale del 29/12/2026, vedi
  // commento esteso sopra le costanti) si ricorre a finestre dedicate
  // di un solo giorno, come fallback mirato.
  let oggi: typeof eventiConData;
  let domani: typeof eventiConData;
  let weekend: typeof eventiConData;
  if (!troncato) {
    oggi = eventiConData.filter((e) => e.dataIso === oggiIso);
    domani = domaniIso ? eventiConData.filter((e) => e.dataIso === domaniIso) : [];
    weekend = eventiConData.filter((e) => e.dataIso === sabatoIso || e.dataIso === domenicaIso);
  } else {
    const giorniRichiesti = [...new Set([oggiIso, domaniIso, sabatoIso, domenicaIso].filter((v): v is string => !!v))];
    const perGiorno = new Map<string, typeof eventiConData>();
    for (const giornoIso of giorniRichiesti) {
      try {
        const { card: cardGiorno } = await eventiFetchFinestra(giornoIso, giornoIso, EVENTI_MAX_PAGINE_GIORNO_SINGOLO);
        perGiorno.set(giornoIso, eventiRisolviCard(cardGiorno, finestraLookup).risolte);
      } catch {
        perGiorno.set(giornoIso, []);
      }
    }
    oggi = perGiorno.get(oggiIso) ?? [];
    domani = domaniIso ? perGiorno.get(domaniIso) ?? [] : [];
    weekend = [...(sabatoIso ? perGiorno.get(sabatoIso) ?? [] : []), ...(perGiorno.get(domenicaIso) ?? [])];
  }

  await upsertSnapshot(supabase, id, "eventi", {
    oggi,
    domani,
    weekend,
    prossimi: eventiConData,
    finestra: { da: oggiIso, a: ultimaIso },
    aggiornato_al: new Date().toISOString(),
  });

  return {
    id,
    ok: true,
    dettaglio: `${eventiConData.length} eventi nella finestra ${oggiIso}→${ultimaIso}${scartate > 0 ? ` (${scartate} scartati)` : ""}${troncato ? " (combinata troncata, usate finestre giornaliere dedicate)" : ""}`,
  };
}

// =======================================================================
// AGRITURISMI — pagina CMS turismofvg.it/Agriturismi/Search (#mapdata)
// =======================================================================

const TURISMOFVG_MAX_NUOVE_SCHEDE_PER_ESECUZIONE = 8; // ridotto da 20

function estraiCampiAuxTexts($aux: cheerio.Cheerio<any>): Record<string, string> {
  const html = $aux.html() || "";
  const blocchi = html
    .replace(/<br\s*\/?>/gi, "<br>")
    .split(/<br><br>/i)
    .map((b) => b.trim())
    .filter(Boolean);

  const campi: Record<string, string> = {};
  for (const blocco of blocchi) {
    const $b = cheerio.load(`<div id="campo">${blocco}</div>`);
    const label = $b("strong").first().text().trim();
    if (!label) continue;

    const link = $b("a").first();
    let valore: string | null = null;
    if (link.length) {
      const href = link.attr("href") || "";
      valore = href.toLowerCase().startsWith("mailto:") ? href.slice(7).trim() : link.text().trim();
    } else {
      $b("strong").remove();
      valore = $b("#campo").text().trim();
    }
    if (valore) campi[label] = valore;
  }
  return campi;
}

type DettaglioTurismoFvg = {
  telefono: string | null;
  email: string | null;
  sito: string | null;
  indirizzo: string | null;
  titolare: string | null;
  cin: string | null;
  lat: number | null;
  lon: number | null;
  aggiornato_al?: string;
};

async function fetchIndiceTurismoFvg(segmentoCategoria: string) {
  const res = await fetchConRetry(`https://www.turismofvg.it/${segmentoCategoria}/Search`, {
    headers: { "User-Agent": USER_AGENT },
  });
  if (!res.ok) throw new Error(`Indice turismofvg.it/${segmentoCategoria} HTTP ${res.status}`);

  const $ = cheerio.load(await res.text());
  const raw = $("#mapdata").attr("value");
  if (!raw) throw new Error(`turismofvg.it/${segmentoCategoria}: campo #mapdata non trovato`);

  let voci: any[];
  try {
    voci = JSON.parse(raw);
  } catch {
    throw new Error(`turismofvg.it/${segmentoCategoria}: JSON in #mapdata non valido`);
  }
  if (!Array.isArray(voci)) throw new Error(`turismofvg.it/${segmentoCategoria}: formato #mapdata inatteso`);

  return voci
    .map((v) => ({
      id: v.Id != null ? String(v.Id) : null,
      nome: testo(v.Name),
      url: typeof v.Url === "string" ? v.Url : null,
      comune: testo(v.City),
      lat: typeof v.Latitude === "number" ? v.Latitude : null,
      lon: typeof v.Longitude === "number" ? v.Longitude : null,
    }))
    .filter((v): v is { id: string; nome: string; url: string; comune: string | null; lat: number | null; lon: number | null } =>
      Boolean(v.id && v.nome && v.url)
    );
}

async function fetchDettaglioTurismoFvg(urlAssoluto: string): Promise<DettaglioTurismoFvg> {
  const res = await fetchConRetry(urlAssoluto, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Scheda ${urlAssoluto} HTTP ${res.status}`);

  const $ = cheerio.load(await res.text());
  const $aux = $(".c-poi__auxtexts").first();
  const campi = $aux.length ? estraiCampiAuxTexts($aux) : {};

  const telefono = campi["Telefono"] || campi["Cellulare"] || null;
  const email = campi["Email"] || campi["E-mail"] || campi["Pec"] || null;
  const sito = campi["Sito web"] || campi["Sito"] || campi["Web"] || null;
  const indirizzo = campi["Indirizzo"] || null;
  const cap = campi["CAP"] || null;
  const titolare = campi["Titolare"] || null;
  const cin = campi["CIN"] || null;

  let lat: number | null = null;
  let lon: number | null = null;
  const hrefMappa = $(".c-poi_map").first().attr("href") || "";
  const mMappa = /loc:(-?\d+\.?\d*),(-?\d+\.?\d*)/.exec(hrefMappa);
  if (mMappa) {
    lat = Number(mMappa[1]);
    lon = Number(mMappa[2]);
  }

  return {
    telefono,
    email,
    sito,
    indirizzo: indirizzo ? (cap ? `${indirizzo}, ${cap}` : indirizzo) : null,
    titolare,
    cin,
    lat,
    lon,
  };
}

async function ingestTurismoFvgCategoria(
  supabase: SupabaseClient,
  tipoSlug: string,
  segmentoCategoria: string
): Promise<EsitoSottoFonte> {
  const idSnapshot = `turismofvg:${tipoSlug}`;
  const indice = await fetchIndiceTurismoFvg(segmentoCategoria); // throw qui = fonte irraggiungibile, nessuna scrittura

  const cacheEsistente = await leggiSnapshotEsistente(supabase, idSnapshot);
  const dettagliCache: Record<string, DettaglioTurismoFvg> = { ...(cacheEsistente?.dettagli || {}) };

  let nuoveScaricate = 0;
  let rimandate = 0;
  for (const voce of indice) {
    if (dettagliCache[voce.id]) continue;
    if (nuoveScaricate >= TURISMOFVG_MAX_NUOVE_SCHEDE_PER_ESECUZIONE) {
      rimandate++;
      continue;
    }
    try {
      const urlAssoluto = voce.url.startsWith("http")
        ? voce.url
        : `https://www.turismofvg.it${voce.url.startsWith("/") ? "" : "/"}${voce.url}`;
      const dettaglio = await fetchDettaglioTurismoFvg(urlAssoluto);
      dettagliCache[voce.id] = { ...dettaglio, aggiornato_al: new Date().toISOString() };
      nuoveScaricate++;
    } catch {
      // non salvata in cache: ritentata automaticamente alla prossima esecuzione
    }
  }

  const risultato = { indice, dettagli: dettagliCache, aggiornato_al: new Date().toISOString() };
  await upsertSnapshot(supabase, idSnapshot, "turismofvg", risultato);

  return {
    id: idSnapshot,
    ok: true,
    dettaglio: `${indice.length} in indice, ${Object.keys(dettagliCache).length} con dettaglio (${nuoveScaricate} nuove${rimandate > 0 ? `, ${rimandate} rimandate` : ""})`,
  };
}

// =======================================================================
// TFVGB — le altre 7 categorie di Strutture Ricettive (motore di
// prenotazione legacy turismofvg.it/TFVGB/..., paginazione con stato di
// sessione via cookie)
// =======================================================================

const TFVGB_MAX_PAGINE_INDICE_PER_ESECUZIONE = 4; // ridotto da 6
const TFVGB_MAX_NUOVE_SCHEDE_PER_ESECUZIONE = 5; // ridotto da 10

const TFVGB_CATEGORIE: Record<string, number[]> = {
  affittacamere: [1],
  bb: [5],
  campeggi: [6, 14],
  "alberghi-diffusi": [3],
  sociali: [15],
  marina: [8],
  rifugi: [13],
};

function estraiCookieSessione(res: Response): string {
  const set = typeof (res.headers as any).getSetCookie === "function" ? (res.headers as any).getSetCookie() : [];
  return set.map((c: string) => c.split(";")[0]).join("; ");
}

async function apriSessioneTfvgb(cat: number): Promise<{ cookie: string; html: string }> {
  const res = await fetchConRetry(`https://www.turismofvg.it/tfvgb/booking/search_fromurl?deciso=on&Cat=${cat}`, {
    headers: { "User-Agent": USER_AGENT },
  });
  if (!res.ok) throw new Error(`Apertura sessione Cat=${cat} HTTP ${res.status}`);
  const cookie = estraiCookieSessione(res);
  if (!cookie) throw new Error(`Apertura sessione Cat=${cat}: nessun cookie di sessione ricevuto`);
  return { cookie, html: await res.text() };
}

async function fetchPaginaTfvgb(cookie: string, pagina: number): Promise<string> {
  const res = await fetchConRetry(`https://www.turismofvg.it/TFVGB/Booking/Paginazione_New?pagina=${pagina}&ordine=0&asc=1`, {
    headers: { "User-Agent": USER_AGENT, Cookie: cookie },
  });
  if (!res.ok) throw new Error(`Pagina ${pagina} HTTP ${res.status}`);
  return await res.text();
}

function estraiVociListaTfvgb(html: string): { id: string; url: string }[] {
  const $ = cheerio.load(html);
  const trovate = new Map<string, { id: string; url: string }>();
  $('a[href*="/TFVGB/Strutture"], a[href*="/TFVGB/Struttura/"]').each((_, el) => {
    const href = $(el).attr("href") || "";
    const m = /\/TFVGB\/Strutture?\/\d+\/[^/?"'#]+/i.exec(href);
    if (!m) return;
    const idMatch = /\/(\d+)\//.exec(m[0]);
    const id = idMatch?.[1];
    if (!id || trovate.has(id)) return;
    const path = m[0].startsWith("/") ? m[0] : `/${m[0]}`;
    trovate.set(id, { id, url: `https://www.turismofvg.it${path}?sez=0` });
  });
  return [...trovate.values()];
}

function estraiTotalePagineTfvgb(html: string): number {
  let max = 1;
  const re = /[?&]pagina=(\d+)/gi;
  let m;
  while ((m = re.exec(html))) {
    const n = Number(m[1]);
    if (n > max) max = n;
  }
  return max;
}

type StatoPaginazioneTfvgb = { paginaSuccessiva: number; totalePagine: number | null; completo: boolean };

function estraiCampiIndirizzoTfvgb($indirizzo: cheerio.Cheerio<any>) {
  $indirizzo.find("h3").remove();
  const righe = ($indirizzo.html() || "")
    .split(/<br\s*\/?>/i)
    .map((r) => r.trim())
    .filter(Boolean);

  const campi: Record<string, string> = {};
  const indirizzoRighe: string[] = [];
  let vistoCampo = false;
  for (const riga of righe) {
    const $r = cheerio.load(`<div id="r">${riga}</div>`);
    const link = $r("a.link_web").first();
    if (link.length) {
      const href = (link.attr("href") || "").trim();
      if (href.toLowerCase().startsWith("mailto:")) {
        campi.emailDaLinkWeb = href.slice(7).trim();
      } else if (href) {
        campi.sito = href;
      }
      vistoCampo = true;
      continue;
    }
    const testoRiga = $r("#r").text().trim();
    if (!testoRiga) continue;
    if (/^Tel\.?\s/i.test(testoRiga)) {
      campi.telefono = testoRiga.replace(/^Tel\.?\s*/i, "").trim();
      vistoCampo = true;
    } else if (/^Cell\.?\s/i.test(testoRiga)) {
      campi.cellulare = testoRiga.replace(/^Cell\.?\s*/i, "").trim();
      vistoCampo = true;
    } else if (/^CIN\s/i.test(testoRiga)) {
      campi.cin = testoRiga.replace(/^CIN\s*/i, "").trim();
      vistoCampo = true;
    } else if (!vistoCampo) {
      indirizzoRighe.push(testoRiga);
    }
  }
  return { ...campi, indirizzo: indirizzoRighe.join(", ") || null };
}

async function fetchDettaglioTfvgb(urlAssoluto: string): Promise<DettaglioTurismoFvg & { nome: string | null; comune: string | null }> {
  const res = await fetchConRetry(urlAssoluto, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Scheda TFVGB ${urlAssoluto} HTTP ${res.status}`);

  const $ = cheerio.load(await res.text());
  const nome = $(".content-title-det h1").first().text().trim() || null;

  const $indirizzo = $(".indirizzo").first();
  const campi: Record<string, string | null> = $indirizzo.length ? estraiCampiIndirizzoTfvgb($indirizzo) : {};

  let comune: string | null = null;
  if (campi.indirizzo) {
    const m = /\d{5}\s+(.+)$/.exec(campi.indirizzo);
    if (m) comune = m[1].trim();
  }

  let email: string | null = null;
  const linkInfo = $('a.js-openformpopup[href*="InfoRequest/InfoAlloggi"]').first();
  if (linkInfo.length) {
    try {
      const params = new URL(linkInfo.attr("href")!, "https://www.turismofvg.it").searchParams;
      email = params.get("mailTo") || null;
      if (!comune) comune = params.get("localita") || null;
    } catch {
      // href malformato — email/comune restano null
    }
  }
  if (!email && campi.emailDaLinkWeb) email = campi.emailDaLinkWeb;

  return {
    nome,
    comune,
    telefono: campi.telefono || campi.cellulare || null,
    email,
    sito: campi.sito || null,
    indirizzo: campi.indirizzo || null,
    titolare: null,
    cin: campi.cin || null,
    lat: null,
    lon: null,
  };
}

async function aggiornaIndiceTfvgb(
  listaCat: number[],
  idUrlEsistenti: Record<string, string>,
  paginazioneEsistente: Record<string, StatoPaginazioneTfvgb>
) {
  const idUrl = { ...idUrlEsistenti };
  const paginazione = { ...paginazioneEsistente };

  for (const cat of listaCat) {
    const chiaveCat = String(cat);
    const stato: StatoPaginazioneTfvgb = paginazione[chiaveCat]
      ? { ...paginazione[chiaveCat] }
      : { paginaSuccessiva: 2, totalePagine: null, completo: false };

    let sessione;
    try {
      sessione = await apriSessioneTfvgb(cat);
    } catch {
      paginazione[chiaveCat] = stato;
      continue;
    }

    for (const v of estraiVociListaTfvgb(sessione.html)) idUrl[v.id] = v.url;
    const totalePagine = estraiTotalePagineTfvgb(sessione.html);

    if (stato.completo && stato.totalePagine === totalePagine) {
      stato.totalePagine = totalePagine;
      paginazione[chiaveCat] = stato;
      continue;
    }

    let pagina = stato.completo ? 2 : Math.min(stato.paginaSuccessiva, totalePagine + 1);
    let pagineLette = 0;
    while (pagina <= totalePagine && pagineLette < TFVGB_MAX_PAGINE_INDICE_PER_ESECUZIONE) {
      try {
        const html = await fetchPaginaTfvgb(sessione.cookie, pagina);
        for (const v of estraiVociListaTfvgb(html)) idUrl[v.id] = v.url;
        pagina++;
        pagineLette++;
      } catch {
        break;
      }
    }
    stato.totalePagine = totalePagine;
    stato.completo = pagina > totalePagine;
    stato.paginaSuccessiva = stato.completo ? 2 : pagina;
    paginazione[chiaveCat] = stato;
  }

  return { idUrl, paginazione };
}

async function ingestTfvgbCategoria(supabase: SupabaseClient, tipoSlug: string, listaCat: number[]): Promise<EsitoSottoFonte> {
  const idSnapshot = `turismofvg:${tipoSlug}`;
  const cacheEsistente = await leggiSnapshotEsistente(supabase, idSnapshot);

  const { idUrl, paginazione } = await aggiornaIndiceTfvgb(
    listaCat,
    cacheEsistente?.idUrl || {},
    cacheEsistente?.paginazione || {}
  );

  if (Object.keys(idUrl).length === 0 && Object.keys(cacheEsistente?.idUrl || {}).length === 0) {
    // Nessuna sessione aperta con successo per nessun Cat= e nessuna cache
    // pregressa: fonte davvero irraggiungibile, non scrivere nulla.
    throw new Error(`TFVGB ${tipoSlug}: nessuna sessione aperta con successo per Cat=[${listaCat.join(",")}]`);
  }

  const dettagliCache: Record<string, DettaglioTurismoFvg & { nome: string | null; comune: string | null }> = {
    ...(cacheEsistente?.dettagli || {}),
  };

  // Invalidazione una tantum già applicata in produzione dallo script
  // originale (28/08/2026, bug "sito" che in realtà era un'email) — non
  // riproposta qui: quelle schede sono già state corrette o scaricate
  // dopo quella data in Supabase, questa route parte dalla cache attuale.

  let nuoveScaricate = 0;
  let rimandate = 0;
  for (const id of Object.keys(idUrl)) {
    if (dettagliCache[id]) continue;
    if (nuoveScaricate >= TFVGB_MAX_NUOVE_SCHEDE_PER_ESECUZIONE) {
      rimandate++;
      continue;
    }
    try {
      const dettaglio = await fetchDettaglioTfvgb(idUrl[id]);
      dettagliCache[id] = { ...dettaglio, aggiornato_al: new Date().toISOString() } as any;
      nuoveScaricate++;
    } catch {
      // ritentata alla prossima esecuzione
    }
  }

  const indice = Object.entries(dettagliCache)
    .filter(([, d]) => d.nome && d.comune)
    .map(([id, d]) => ({ id, nome: d.nome, url: idUrl[id] ?? null, comune: d.comune, lat: d.lat, lon: d.lon }));

  const risultato = { indice, dettagli: dettagliCache, idUrl, paginazione, aggiornato_al: new Date().toISOString() };
  await upsertSnapshot(supabase, idSnapshot, "turismofvg", risultato);

  const indiceCompletato = listaCat.every((cat) => paginazione[String(cat)]?.completo);
  return {
    id: idSnapshot,
    ok: true,
    dettaglio: `${Object.keys(idUrl).length} id noti (${indiceCompletato ? "indice completo" : "indice in costruzione"}), ${Object.keys(dettagliCache).length} con dettaglio (${nuoveScaricate} nuove${rimandate > 0 ? `, ${rimandate} rimandate` : ""})`,
  };
}

// =======================================================================
// PISTE CICLABILI TURISMOFVG — 4 serie (R/P/C/M), indice + dettaglio
// JSON-LD Outdooractive
// =======================================================================

const TURISMOFVG_BIKE_SERIE: { chiave: string; lettera: string; url: string; idSnapshot: string }[] = [
  { chiave: "r", lettera: "R", url: "https://www.turismofvg.it/it/bike/percorsi-giornalieri-ad-anello", idSnapshot: "piste-ciclabili-turismofvg-r" },
  { chiave: "p", lettera: "P", url: "https://www.turismofvg.it/it/bike/percorsi-giornalieri-lineari", idSnapshot: "piste-ciclabili-turismofvg-p" },
  { chiave: "c", lettera: "C", url: "https://www.turismofvg.it/it/bike/ciclovie-e-altri-itinerari-a-tappe", idSnapshot: "piste-ciclabili-turismofvg-c" },
  { chiave: "m", lettera: "M", url: "https://www.turismofvg.it/it/bike/mountain-bike", idSnapshot: "piste-ciclabili-turismofvg-m" },
];
const TURISMOFVG_BIKE_MAX_NUOVE_SCHEDE_PER_ESECUZIONE = 5; // ridotto da 8

const TURISMOFVG_BIKE_DIFFICOLTA_IT: Record<string, string> = {
  easy: "facile",
  moderate: "media",
  difficult: "difficile",
  hard: "difficile",
  expert: "molto difficile",
};

function estraiCodiceRouteTurismoFvgBike(titoloConCodice: string | null): string | null {
  const m = /\(([A-Z][A-Z0-9]{2,})\)/.exec(titoloConCodice || "");
  return m ? m[1] : null;
}

async function fetchIndiceTurismoFvgBikeSerie(serie: (typeof TURISMOFVG_BIKE_SERIE)[number]) {
  const res = await fetchConRetry(serie.url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Elenco turismofvg.it/it/bike (serie ${serie.lettera}) HTTP ${res.status}`);

  const $ = cheerio.load(await res.text());
  const raw = $("input.js-ulmap__mapdata").attr("value");
  if (!raw) throw new Error(`turismofvg.it/it/bike (serie ${serie.lettera}): campo .js-ulmap__mapdata non trovato`);

  let voci: any[];
  try {
    voci = JSON.parse(raw);
  } catch {
    throw new Error(`turismofvg.it/it/bike (serie ${serie.lettera}): JSON in .js-ulmap__mapdata non valido`);
  }
  if (!Array.isArray(voci)) throw new Error(`turismofvg.it/it/bike (serie ${serie.lettera}): formato inatteso`);

  const comuniPerCodice = new Map<string, string[]>();
  $("a.o-card").each((_, el) => {
    const $el = $(el);
    const titolo = $el.find(".o-card__title").first().text().trim();
    const codice = estraiCodiceRouteTurismoFvgBike(titolo);
    if (!codice) return;
    const localita = $el.find(".o-card__locality").first().text().trim();
    if (!localita) return;
    const comuni = localita.split(",").map((c) => c.trim()).filter(Boolean);
    if (comuni.length > 0) comuniPerCodice.set(codice, comuni);
  });

  const indice: { id: number; codice: string; nome: string; url: string; comuni: string[] }[] = [];
  for (const v of voci) {
    const id = typeof v.Id === "number" ? v.Id : Number(v.Id);
    const titolo = testo(v.Title);
    const url = typeof v.Url === "string" ? v.Url : null;
    if (!id || !titolo || !url) continue;
    const codice = estraiCodiceRouteTurismoFvgBike(titolo);
    if (!codice || codice.charAt(0) !== serie.lettera) continue;
    const nome = titolo.replace(/\s*\([A-Z][A-Z0-9]{2,}\)\s*$/, "").trim();
    indice.push({
      id,
      codice,
      nome,
      url: url.startsWith("http") ? url : `https://www.turismofvg.it${url.startsWith("/") ? "" : "/"}${url}`,
      comuni: comuniPerCodice.get(codice) ?? [],
    });
  }
  return indice;
}

async function fetchDettaglioTurismoFvgBike(voce: {
  id: number;
  codice: string;
  nome: string;
  url: string;
  comuni: string[];
}): Promise<PercorsoTurismoFvgBike> {
  const res = await fetchConRetry(voce.url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Scheda ${voce.url} HTTP ${res.status}`);

  const $ = cheerio.load(await res.text());

  let datiTour: any = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (datiTour) return;
    let parsed: any;
    try {
      parsed = JSON.parse($(el).contents().text());
    } catch {
      return;
    }
    const tipo = parsed && parsed["@type"];
    if (Array.isArray(tipo) && tipo.includes("SportsActivityLocation")) datiTour = parsed;
  });
  if (!datiTour) throw new Error(`Scheda ${voce.url}: blocco JSON-LD del percorso non trovato`);

  const idOa = (() => {
    const m = /\/r\/(\d+)/.exec(datiTour["@id"] || "");
    return m ? Number(m[1]) : null;
  })();
  if (!idOa) throw new Error(`Scheda ${voce.url}: id Outdooractive non trovato in @id`);

  const amenity: Record<string, string | number | boolean> = {};
  const caratteristiche: string[] = [];
  for (const feat of Array.isArray(datiTour.amenityFeature) ? datiTour.amenityFeature : []) {
    if (!feat || typeof feat.name !== "string") continue;
    if (feat.value === true) caratteristiche.push(feat.name);
    else if (typeof feat.value === "number" || typeof feat.value === "string") amenity[feat.name] = feat.value;
  }

  const puntoNominato = (loc: any): PuntoNominato | null => {
    if (!loc || !loc.geo) return null;
    const lat = Number(loc.geo.latitude);
    const lon = Number(loc.geo.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { nome: testo(loc.name) ?? "", lat, lon };
  };
  const partenza = puntoNominato(datiTour.potentialAction?.fromLocation);
  const arrivo = puntoNominato(datiTour.potentialAction?.toLocation);
  const anello = Boolean(
    amenity["Percorso ad anello"] === true ||
      caratteristiche.includes("Percorso ad anello") ||
      (partenza && arrivo && partenza.nome === arrivo.nome)
  );

  const linee: [number, number][][] = [];
  const lineaRaw = typeof datiTour.geo?.line === "string" ? datiTour.geo.line.trim() : "";
  if (lineaRaw) {
    const numeri = lineaRaw.split(/\s+/).map(Number);
    const punti: [number, number][] = [];
    for (let i = 0; i + 1 < numeri.length; i += 2) {
      if (Number.isFinite(numeri[i]) && Number.isFinite(numeri[i + 1])) punti.push([numeri[i], numeri[i + 1]]);
    }
    if (punti.length >= 2) linee.push(punti);
  }

  const difficoltaHtml = $(".oax_abstractDifficulty").first().text().trim();
  const difficoltaJsonLd = typeof amenity["difficulty"] === "string" ? (amenity["difficulty"] as string) : null;
  const difficolta =
    difficoltaHtml || (difficoltaJsonLd && TURISMOFVG_BIKE_DIFFICOLTA_IT[difficoltaJsonLd]) || difficoltaJsonLd || null;

  const lunghezzaM =
    typeof datiTour.potentialAction?.distance?.value === "number" ? datiTour.potentialAction.distance.value : null;

  return {
    id: idOa,
    codice: voce.codice,
    nome: voce.nome,
    url: voce.url,
    comuni: voce.comuni,
    provincia: provinciaPrevalente(voce.comuni),
    lunghezzaM,
    dislivelloSalitaM: typeof amenity["elevation_ascent"] === "number" ? amenity["elevation_ascent"] : null,
    dislivelloDiscesaM: typeof amenity["elevation_descent"] === "number" ? amenity["elevation_descent"] : null,
    quotaMinM: typeof amenity["altitude_from"] === "number" ? amenity["altitude_from"] : null,
    quotaMaxM: typeof amenity["altitude_to"] === "number" ? amenity["altitude_to"] : null,
    durataMin: typeof amenity["duration"] === "number" ? amenity["duration"] : null,
    difficolta,
    anello,
    partenza,
    arrivo,
    linee,
    caratteristiche,
    gpxUrl: `https://www.outdooractive.com/it/download.tour.gpx?i=${idOa}&project=api-friuli-venezia-giulia`,
    kmlUrl: `https://www.outdooractive.com/it/kml_generate?i=${idOa}&playlist=1&project=api-friuli-venezia-giulia`,
    fitUrl: `https://www.outdooractive.com/it/download.tour.fit?i=${idOa}&playlist=1&project=api-friuli-venezia-giulia`,
    aggiornatoAl: new Date().toISOString(),
  };
}

async function ingestTurismoFvgBikeSerie(
  supabase: SupabaseClient,
  serie: (typeof TURISMOFVG_BIKE_SERIE)[number]
): Promise<EsitoSottoFonte> {
  const idSnapshot = serie.idSnapshot;
  const indice = await fetchIndiceTurismoFvgBikeSerie(serie); // throw qui = fonte irraggiungibile

  const cacheEsistente: SnapshotPisteCiclabiliTurismoFvg | null = await leggiSnapshotEsistente(supabase, idSnapshot);
  const dettagliCache: Record<number, PercorsoTurismoFvgBike> = { ...(cacheEsistente?.dettagli || {}) };

  let nuoveScaricate = 0;
  let rimandate = 0;
  for (const voce of indice) {
    if (dettagliCache[voce.id]) continue;
    if (nuoveScaricate >= TURISMOFVG_BIKE_MAX_NUOVE_SCHEDE_PER_ESECUZIONE) {
      rimandate++;
      continue;
    }
    try {
      dettagliCache[voce.id] = await fetchDettaglioTurismoFvgBike(voce);
      nuoveScaricate++;
    } catch {
      // ritentata alla prossima esecuzione
    }
  }

  const risultato: SnapshotPisteCiclabiliTurismoFvg = {
    indice,
    dettagli: dettagliCache,
    aggiornato_al: new Date().toISOString(),
  };
  await upsertSnapshot(supabase, idSnapshot, "turismofvg", risultato);

  return {
    id: idSnapshot,
    ok: true,
    dettaglio: `serie ${serie.lettera}: ${indice.length} in indice, ${Object.keys(dettagliCache).length} con dettaglio (${nuoveScaricate} nuove${rimandate > 0 ? `, ${rimandate} rimandate` : ""})`,
  };
}

// =======================================================================
// GET — esegue le 13 sotto-fonti in parallelo (Promise.allSettled, stesso
// principio di isolamento di main() in scripts/ingest-light.mjs: una
// fonte bloccata non deve mai impedire alle altre di aggiornarsi)
// =======================================================================

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "non autorizzato" }, { status: 401 });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return NextResponse.json({ error: "mancano SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY" }, { status: 500 });
  }
  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

  const compiti: Promise<EsitoSottoFonte>[] = [
    ingestEventi(supabase).catch((err) => {
      throw Object.assign(err instanceof Error ? err : new Error(String(err)), { idFallito: "eventi:turismofvg" });
    }),
    ingestTurismoFvgCategoria(supabase, "agriturismi", "Agriturismi").catch((err) => {
      throw Object.assign(err instanceof Error ? err : new Error(String(err)), { idFallito: "turismofvg:agriturismi" });
    }),
    ...Object.entries(TFVGB_CATEGORIE).map(([tipoSlug, listaCat]) =>
      ingestTfvgbCategoria(supabase, tipoSlug, listaCat).catch((err) => {
        throw Object.assign(err instanceof Error ? err : new Error(String(err)), { idFallito: `turismofvg:${tipoSlug}` });
      })
    ),
    ...TURISMOFVG_BIKE_SERIE.map((serie) =>
      ingestTurismoFvgBikeSerie(supabase, serie).catch((err) => {
        throw Object.assign(err instanceof Error ? err : new Error(String(err)), { idFallito: serie.idSnapshot });
      })
    ),
  ];

  const risultati = await Promise.allSettled(compiti);

  const riusciti: EsitoSottoFonte[] = [];
  const falliti: { id: string; errore: string }[] = [];
  for (const r of risultati) {
    if (r.status === "fulfilled") {
      riusciti.push(r.value);
    } else {
      const err = r.reason;
      falliti.push({
        id: (err && err.idFallito) || "sconosciuto",
        errore: err instanceof Error ? err.message : String(err),
      });
    }
  }

  console.log(
    `TurismoFVG: ${riusciti.length}/${risultati.length} sotto-fonti aggiornate, ${falliti.length} fallite`,
    falliti
  );

  return NextResponse.json({
    ok: falliti.length < risultati.length, // almeno una sotto-fonte aggiornata
    riusciti,
    falliti,
  });
}
