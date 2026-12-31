// Modulo "Social" (31/12/2026) — post "Farmacie di turno" la domenica e
// nei giorni festivi alle 9:00: carosello con le card divise per
// provincia (Trieste, Gorizia, Udine, Pordenone; le province con molte
// farmacie occupano più card).
//
// Fonte: dataset regionale delle farmacie su dati.friuliveneziagiulia.it
// (lo stesso di ingestFarmacie() in scripts/ingest-light.mjs), letto
// DIRETTAMENTE dalla route e non dallo snapshot Supabase: il dataset si
// aggiorna verso l'1 di notte e contiene solo i turni del giorno in corso
// (verificato il 31/12/2026: 87 fasce di turno per oggi, 4 per domani),
// mentre l'ingestione su GitHub gira ogni 2-6 ore. Per lo stesso motivo
// il post non può uscire la sera prima: i turni della domenica il sabato
// sera non ci sono ancora.
//
// Una farmacia è "di turno" se ha almeno una fascia di tipo "turno" che
// inizia oggi (stessa regola di ingestFarmacie e di diTurnoOggi()). Gli
// orari del dataset sono già in ora locale: si leggono come stringhe.

import type { ProvinciaSlug } from "@/lib/province";
import { COLORI, dataEstesa, escapeHtml } from "./comune";
import { domenicaOFestivo, festivita } from "./festivi";
import type { ContenutoSocial, GeneratoreSocial } from "./tipi";

const DATASET = "https://www.dati.friuliveneziagiulia.it/resource/jbxd-m6xe.json?$limit=1000";
const PROVINCIA_DA_ISTAT: Record<string, ProvinciaSlug> = { "30": "udine", "31": "gorizia", "32": "trieste", "93": "pordenone" };
const PROVINCE_ORDINE: { slug: ProvinciaSlug; nome: string }[] = [
  { slug: "trieste", nome: "Trieste" },
  { slug: "gorizia", nome: "Gorizia" },
  { slug: "udine", nome: "Udine" },
  { slug: "pordenone", nome: "Pordenone" },
];

/** Farmacie per card; Instagram accetta al massimo 10 immagini per carosello. */
const PER_CARD = 7;
const MAX_CARD = 10;

type Farmacia = {
  nome: string;
  comune: string;
  indirizzo: string;
  telefono: string;
  /** Fasce di turno di oggi, es. ["8:30–12:30", "15:30–19:30"] o ["20:00–8:30 notte"]. */
  turni: string[];
};

export type DatiFarmacie = {
  /** null = oggi non è domenica né festivo (nessuna richiesta al dataset). */
  perProvincia: Partial<Record<ProvinciaSlug, Farmacia[]>> | null;
  giorno: string;
};

function ora(iso: string): string {
  return iso.slice(11, 16).replace(/^0/, "");
}

/**
 * Testo pulito. Il dataset ha alcune righe con le lettere accentate
 * "rotte" (UTF-8 letto come Latin-1: "LibertÃ " invece di "Libertà",
 * 26 righe su 417 il 31/12/2026): le si ricostruisce.
 */
function testo(v: unknown): string {
  if (typeof v !== "string") return "";
  let t = v;
  if (/Ã.|Â/.test(t) && [...t].every((c) => c.charCodeAt(0) < 256)) {
    try {
      t = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(t, (c) => c.charCodeAt(0)));
    } catch {
      // non era davvero UTF-8 letto male: si tiene il testo com'è
    }
  }
  return t.replace(/\s+/g, " ").trim();
}

/** "VIA ROMA 12" → "Via Roma 12" (il dataset ha molti campi in maiuscolo). */
function leggibile(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s'(-])(\p{L})/gu, (_, p: string, l: string) => p + l.toUpperCase());
}

/** Unisce le fasce contigue (8:30–12:30 + 12:30–15:30 → 8:30–15:30). */
function unisciFasce(fasce: { da: string; a: string }[]): { da: string; a: string }[] {
  const out: { da: string; a: string }[] = [];
  for (const f of fasce) {
    const ultima = out[out.length - 1];
    if (ultima && ultima.a && ultima.a.slice(0, 16) >= f.da.slice(0, 16)) {
      if (f.a > ultima.a) ultima.a = f.a;
    } else {
      out.push({ ...f });
    }
  }
  return out;
}

/** "8:30–12:30", "15:30–19:30"; una fascia che finisce domani: "19:30–8:00 notte", o "dalle 8:30, anche di notte" se copre tutta la giornata. */
function formattaOrari(fasce: { da: string; a: string }[], giorno: string): string[] {
  return fasce.map((f) => {
    const notte = f.a && f.a.slice(0, 10) !== giorno;
    if (notte && f.da.slice(11, 16) === "00:00") return "aperta 24 ore su 24";
    if (notte && f.da.slice(11, 13) < "12") return `dalle ${ora(f.da)}, anche di notte`;
    if (notte) return `${ora(f.da)}–${ora(f.a)} notte`;
    return `${ora(f.da)}–${f.a ? ora(f.a) : "?"}`;
  });
}

/** Il dataset a volte ripete il comune all'inizio dell'indirizzo ("Gemona del Friuli Piazza Garibaldi 3"). */
function senzaComune(indirizzo: string, comune: string): string {
  return comune && indirizzo.toLowerCase().startsWith(comune.toLowerCase() + " ") ? indirizzo.slice(comune.length + 1) : indirizzo;
}

async function leggiDataset(giorno: string): Promise<Partial<Record<ProvinciaSlug, Farmacia[]>>> {
  const res = await fetch(DATASET, { cache: "no-store", signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`Dataset farmacie HTTP ${res.status}`);
  return elaboraRighe((await res.json()) as Record<string, unknown>[], giorno);
}

/** Dalle righe del dataset alle farmacie di turno di `giorno`, per provincia (esportata per i test). */
export function elaboraRighe(righe: Record<string, unknown>[], giorno: string): Partial<Record<ProvinciaSlug, Farmacia[]>> {
  const out: Partial<Record<ProvinciaSlug, Farmacia[]>> = {};
  for (const r of righe) {
    const prov = PROVINCIA_DA_ISTAT[String(r.idcomune ?? "").slice(0, 2)];
    const nome = testo(r.insegna) || testo(r.ragionesociale);
    if (!prov || !nome) continue;
    // Fasce di oggi, normali e di turno. Nel dataset il "turno" copre le ore
    // fuori dall'orario ordinario (pausa pranzo, sera, notte): verificato il
    // 31/12/2026, es. turno 00:00–8:30 + 12:30–15:30 + 19:30–8:00 del giorno
    // dopo. La fascia che inizia a mezzanotte è la coda del turno di ieri
    // sera: non conta, altrimenti comparirebbero anche le farmacie che hanno
    // chiuso alle 8:30 di stamattina.
    const fasce: { da: string; a: string; turno: boolean }[] = [];
    for (let i = 0; i <= 16; i++) {
      const da = r[`orari_${i}_da`];
      const a = r[`orari_${i}_a`];
      const tipo = r[`orari_${i}_tipo`];
      // la coda del turno di ieri: inizia a mezzanotte e finisce stamattina
      const codaDiIeri = typeof da === "string" && da.slice(11, 16) === "00:00" && typeof a === "string" && a.slice(0, 10) === giorno;
      if ((tipo === "turno" || tipo === "normale") && typeof da === "string" && da.slice(0, 10) === giorno && !codaDiIeri) {
        fasce.push({ da, a: typeof a === "string" ? a : "", turno: tipo === "turno" });
      }
    }
    if (!fasce.some((f) => f.turno)) continue;
    fasce.sort((x, y) => x.da.localeCompare(y.da));
    (out[prov] ??= []).push({
      // molte insegne sono solo un nome ("Italia", "Dr. Palma")
      nome: /^farm/i.test(nome) ? leggibile(nome) : `Farmacia ${leggibile(nome)}`,
      comune: leggibile(testo(r.comune)),
      indirizzo: senzaComune(leggibile(testo(r.indirizzo)), leggibile(testo(r.comune))),
      telefono: testo(r.telefono),
      turni: formattaOrari(unisciFasce(fasce), giorno),
    });
  }
  for (const lista of Object.values(out)) {
    lista!.sort((a, b) => a.comune.localeCompare(b.comune, "it") || a.nome.localeCompare(b.nome, "it"));
  }
  return out;
}

type Card = { id: string; provincia: string; farmacie: Farmacia[]; parte: number; parti: number; totaleProvincia: number };

/** Card in ordine: le province con più di PER_CARD farmacie si dividono in più card. */
function componiCard(perProvincia: Partial<Record<ProvinciaSlug, Farmacia[]>>): { card: Card[]; escluse: number } {
  const card: Card[] = [];
  for (const p of PROVINCE_ORDINE) {
    const lista = perProvincia[p.slug] ?? [];
    const parti = Math.ceil(lista.length / PER_CARD);
    for (let i = 0; i < parti; i++) {
      card.push({ id: `${p.slug}-${i + 1}`, provincia: p.nome, farmacie: lista.slice(i * PER_CARD, (i + 1) * PER_CARD), parte: i + 1, parti, totaleProvincia: lista.length });
    }
  }
  // oltre il limite di Instagram: le farmacie in eccesso restano nel testo/link
  const tenute = card.slice(0, MAX_CARD);
  const escluse = card.slice(MAX_CARD).reduce((n, c) => n + c.farmacie.length, 0);
  return { card: tenute, escluse };
}

function tronca(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

const DEMO: Partial<Record<ProvinciaSlug, Farmacia[]>> = {
  trieste: [
    { nome: "Farmacia Al Cammello", comune: "Trieste", indirizzo: "Viale XX Settembre 4", telefono: "040 000000", turni: ["8:30–20:00"] },
    { nome: "Farmacia Alla Salute", comune: "Trieste", indirizzo: "Via Giulia 1", telefono: "040 000001", turni: ["20:00–8:30 notte"] },
    { nome: "Farmacia Comunale", comune: "Muggia", indirizzo: "Piazza Marconi 2", telefono: "040 000002", turni: ["9:00–12:30"] },
  ],
  gorizia: [
    { nome: "Farmacia Centrale", comune: "Gorizia", indirizzo: "Corso Italia 10", telefono: "0481 000000", turni: ["8:30–12:30", "15:30–19:30"] },
    { nome: "Farmacia San Rocco", comune: "Monfalcone", indirizzo: "Via Roma 5", telefono: "0481 000001", turni: ["8:30–20:00"] },
  ],
  udine: Array.from({ length: 11 }, (_, i) => ({
    nome: `Farmacia di prova ${i + 1}`,
    comune: ["Udine", "Cividale del Friuli", "Codroipo", "Gemona del Friuli", "Latisana", "Tolmezzo", "San Daniele del Friuli", "Palmanova", "Tarvisio", "Lignano Sabbiadoro", "Cervignano del Friuli"][i],
    indirizzo: `Via Esempio ${i + 1}`,
    telefono: `0432 00000${i}`,
    turni: i % 3 === 0 ? ["8:30–12:30", "15:30–19:30"] : ["9:00–12:30"],
  })),
  pordenone: [
    { nome: "Farmacia Comunale 1", comune: "Pordenone", indirizzo: "Viale Grigoletti 3", telefono: "0434 000000", turni: ["8:30–20:00"] },
    { nome: "Farmacia Sacile", comune: "Sacile", indirizzo: "Piazza del Popolo 1", telefono: "0434 000001", turni: ["9:00–12:30"] },
  ],
};

export const farmacieTurno: GeneratoreSocial<DatiFarmacie> = {
  tipo: "farmacie-turno",

  async caricaDati({ demo, giorno, anteprima }) {
    if (demo) return { perProvincia: DEMO, giorno };
    // nei giorni feriali nessuna richiesta al dataset: il post non esce
    // (in anteprima sì, con i turni di oggi, per poterlo provare)
    if (!anteprima && !domenicaOFestivo(giorno)) return { perProvincia: null, giorno };
    return { perProvincia: await leggiDataset(giorno), giorno };
  },

  contenuto(dati, { giorno, urlSito }): ContenutoSocial {
    const vuoto = { telegram: "", facebook: "", instagram: "", whatsapp: "" };
    if (!dati.perProvincia) {
      return { tipo: this.tipo, giorno, pronto: false, salta: true, motivo: "Oggi non è domenica né festivo", testi: vuoto };
    }
    const { card, escluse } = componiCard(dati.perProvincia);
    if (card.length === 0) {
      return { tipo: this.tipo, giorno, pronto: false, motivo: "Nessuna farmacia di turno per oggi nel dataset regionale (non ancora aggiornato?)", testi: vuoto };
    }

    const festa = festivita(giorno);
    const data = dataEstesa(giorno);
    const sottotitolo = festa ? `${data} · ${festa}` : data;
    const url = `${urlSito}/farmacie-di-turno`;
    const conteggi = PROVINCE_ORDINE.filter((p) => dati.perProvincia![p.slug]?.length)
      .map((p) => `${p.nome} ${dati.perProvincia![p.slug]!.length}`)
      .join(" · ");
    const totale = Object.values(dati.perProvincia).reduce((n, l) => n + (l?.length ?? 0), 0);
    const avviso = "Gli orari sono quelli comunicati alla Regione: prima di andare, una telefonata è sempre consigliata.";
    const fonte = "Fonte: Regione FVG – dati.friuliveneziagiulia.it";
    const altri = escluse > 0 ? ` (${escluse} non stanno nelle immagini: elenco completo al link)` : "";

    const telegram = [
      `<b>💊 Farmacie di turno oggi in FVG</b>`,
      `<i>${escapeHtml(sottotitolo)}</i>`,
      "",
      `${totale} farmacie aperte: ${escapeHtml(conteggi)}${escapeHtml(altri)}`,
      "",
      escapeHtml(avviso),
      "",
      `👉 <a href="${url}">Elenco completo, indirizzi e mappa su FVG Monitor</a>`,
      `<i>${escapeHtml(fonte)}</i>`,
    ].join("\n");
    const corpo = [`${totale} farmacie aperte: ${conteggi}${altri}`, "", "Scorri le immagini per l'elenco di ogni provincia, con orari e telefono.", "", avviso];
    const facebook = [`💊 Farmacie di turno oggi in FVG — ${sottotitolo}`, "", ...corpo, "", `👉 Elenco completo e mappa: ${url}`, fonte].join("\n");
    const instagram = [
      `💊 Farmacie di turno oggi in FVG — ${sottotitolo}`,
      "",
      ...corpo,
      "",
      "👉 Elenco completo e mappa su FVG Monitor: link in bio",
      fonte,
      "",
      "#farmaciediturno #farmacie #FVG #FriuliVeneziaGiulia #Trieste #Udine #Gorizia #Pordenone",
    ].join("\n");
    const whatsapp = [`*💊 Farmacie di turno oggi in FVG*`, `_${sottotitolo}_`, "", ...corpo, "", `👉 ${url}`, `_${fonte}_`].join("\n");

    return { tipo: this.tipo, giorno, pronto: true, testi: { telegram, facebook, instagram, whatsapp }, immagini: card.map((c) => c.id) };
  },

  card(dati, { giorno, card: idCard }) {
    const { card } = componiCard(dati.perProvincia ?? {});
    const c = card.find((x) => x.id === idCard) ?? card[0];
    const indice = c ? card.indexOf(c) + 1 : 1;
    const festa = festivita(giorno);
    const farmacie = c?.farmacie ?? [];

    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: COLORI.bg,
          padding: "60px 72px 52px",
          fontFamily: "Newsreader",
          color: COLORI.ink,
        }}
      >
        {/* Intestazione */}
        <div style={{ display: "flex", flexShrink: 0, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div style={{ width: "20px", height: "20px", borderRadius: "999px", backgroundColor: COLORI.cool }} />
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "40px", letterSpacing: "0.08em" }}>FVG MONITOR</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            {card.length > 1 && <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "28px", color: COLORI.inkDim }}>{`${indice}/${card.length}`}</div>}
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "28px", letterSpacing: "0.12em", color: COLORI.bg, backgroundColor: COLORI.cool, borderRadius: "8px", padding: "6px 16px" }}>
              FARMACIE
            </div>
          </div>
        </div>

        {/* Titolo */}
        <div style={{ display: "flex", flexShrink: 0, fontFamily: "Barlow", fontWeight: 700, fontSize: "88px", lineHeight: 1, marginTop: "38px" }}>Farmacie di turno</div>
        <div style={{ display: "flex", flexShrink: 0, alignItems: "baseline", gap: "16px", marginTop: "12px" }}>
          <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "50px", color: COLORI.cool }}>
            {c ? `Provincia di ${c.provincia}${c.parti > 1 ? ` (${c.parte}/${c.parti})` : ""}` : "FVG"}
          </div>
        </div>
        <div style={{ display: "flex", flexShrink: 0, fontStyle: "italic", fontSize: "36px", color: COLORI.inkDim, marginTop: "6px" }}>
          {festa ? `${dataEstesa(giorno)} · ${festa}` : dataEstesa(giorno)}
        </div>

        {/* Elenco */}
        <div style={{ display: "flex", flexDirection: "column", marginTop: "26px", borderTop: `2px solid ${COLORI.line}` }}>
          {farmacie.map((f, i) => (
            <div
              key={`${f.nome}-${i}`}
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "24px", padding: "14px 4px", borderBottom: `2px solid ${COLORI.line}` }}
            >
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "34px", lineHeight: 1.1 }}>{tronca(f.comune, 26)}</div>
                <div style={{ display: "flex", fontSize: "24px", color: COLORI.inkDim, marginTop: "2px" }}>{tronca([f.nome, f.indirizzo].filter(Boolean).join(" · "), 50)}</div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
                <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "32px", lineHeight: 1.1, color: COLORI.warm }}>{f.turni.join(" · ")}</div>
                {f.telefono && <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "26px", color: COLORI.ink, marginTop: "2px" }}>{`Tel. ${f.telefono}`}</div>}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", flexShrink: 0, fontSize: "24px", color: COLORI.inkFaint, marginBottom: "14px" }}>
          Orari comunicati alla Regione: prima di andare, meglio telefonare.
        </div>
        <div style={{ display: "flex", flexShrink: 0, alignItems: "flex-end", justifyContent: "space-between", borderTop: `2px solid ${COLORI.line}`, paddingTop: "18px" }}>
          <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "38px", color: COLORI.cool }}>monitor.fvg.it</div>
          <div style={{ display: "flex", fontSize: "22px", color: COLORI.inkFaint }}>Fonte: Regione FVG – dati.friuliveneziagiulia.it</div>
        </div>
      </div>
    );
  },
};
