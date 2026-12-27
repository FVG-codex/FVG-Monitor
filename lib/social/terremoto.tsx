// Modulo "Social" (27/12/2026) — post "a evento": terremoti.
//
// Primo post non programmato: scripts/social-publish.mjs (voce EVENTI)
// chiede ogni ~10 minuti /api/social/terremoto/eventi, che interroga
// DIRETTAMENTE l'INGV (FDSN Event Web Service). Non si usa lo snapshot
// "terremoti:fvg" di Supabase: l'ingestione su GitHub Actions in pratica
// gira ogni 2-6 ore, troppo lenta per una notizia come una scossa.
// Stesso riquadro geografico di ingestTerremoti() (INGV_BBOX): FVG più
// le zone vicine di Veneto, Slovenia e Austria, da cui le scosse si
// avvertono anche in regione.
//
// La magnitudo INGV dei primi minuti è una stima preliminare e può essere
// rivista: i testi lo dicono esplicitamente. Un post già pubblicato non
// viene aggiornato se poi la magnitudo cambia.

import { COLORI, FUSO, escapeHtml, giornoLocale } from "./comune";
import { GEO_BBOX, SAGOMA_BBOX, SAGOMA_FVG } from "./risorseMappa";
import type { ContenutoSocial, EventoSocial, GeneratoreSocial } from "./tipi";

/** Come INGV_BBOX in scripts/ingest-light.mjs. */
const BBOX = { minLat: 45.3, maxLat: 46.9, minLon: 12.2, maxLon: 14.0 } as const;
const INGV = "https://webservices.ingv.it/fdsnws/event/1/query";
const SEGNALAZIONE_INGV = "https://www.haisentitoilterremoto.it";

export type Terremoto = {
  id: string;
  /** ISO UTC con "Z". */
  quando: string;
  magnitudo: number;
  tipoMagnitudo: string;
  luogo: string;
  lat: number;
  lon: number;
  profonditaKm: number;
};

export type DatiTerremoto = { evento: Terremoto | null };

// ---------------------------------------------------------------------
// INGV
// ---------------------------------------------------------------------

/** INGV restituisce orari UTC senza fuso ("2026-12-27T13:45:12.34"). */
function isoUtc(t: string): string {
  return /Z$|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`;
}

function daFeature(f: any): Terremoto {
  return {
    id: String(f.properties.eventId),
    quando: new Date(isoUtc(f.properties.time)).toISOString(),
    magnitudo: Number(f.properties.mag),
    tipoMagnitudo: String(f.properties.magType ?? ""),
    luogo: String(f.properties.place ?? "").trim(),
    lat: f.geometry.coordinates[1],
    lon: f.geometry.coordinates[0],
    profonditaKm: f.geometry.coordinates[2],
  };
}

async function interrogaIngv(parametri: Record<string, string>): Promise<Terremoto[]> {
  const url = `${INGV}?${new URLSearchParams({ format: "geojson", ...parametri })}`;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  // FDSN: 204 = nessun evento
  if (res.status === 204) return [];
  if (!res.ok) throw new Error(`INGV HTTP ${res.status}`);
  const geojson = await res.json();
  return (geojson.features ?? []).map(daFeature);
}

const DEMO: Terremoto = {
  id: "demo",
  quando: new Date(Date.now() - 25 * 60_000).toISOString(),
  magnitudo: 3.4,
  tipoMagnitudo: "ML",
  luogo: "3 km NE Tolmezzo (UD)",
  lat: 46.42,
  lon: 13.05,
  profonditaKm: 8.2,
};

// ---------------------------------------------------------------------
// Formattazione
// ---------------------------------------------------------------------

function orario(iso: string): string {
  return new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/** "oggi", "ieri" o "venerdì 25 dicembre", rispetto a ora in Italia. */
function giornoRelativo(iso: string): string {
  const g = giornoLocale(new Date(iso));
  const oggi = giornoLocale();
  const ieri = giornoLocale(new Date(Date.now() - 24 * 3_600_000));
  if (g === oggi) return "oggi";
  if (g === ieri) return "ieri";
  return new Intl.DateTimeFormat("it-IT", { timeZone: FUSO, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
}

function mag(m: number): string {
  return m.toFixed(1).replace(".", ",");
}

function profondita(km: number): string {
  return `${Math.round(km)} km`;
}

/** Colore e emoji per magnitudo. */
function livello(m: number): { colore: string; emoji: string } {
  if (m >= 4) return { colore: COLORI.warm, emoji: "🔴" };
  if (m >= 3) return { colore: COLORI.arancione, emoji: "🟠" };
  return { colore: COLORI.cool, emoji: "🟡" };
}

// ---------------------------------------------------------------------
// Mappa con l'epicentro
// ---------------------------------------------------------------------

/** lon/lat → unità del path della sagoma (stessa taratura di meteoMattino). */
function inUnita(lat: number, lon: number) {
  return {
    x: SAGOMA_BBOX.x0 + ((lon - GEO_BBOX.lon0) / (GEO_BBOX.lon1 - GEO_BBOX.lon0)) * (SAGOMA_BBOX.x1 - SAGOMA_BBOX.x0),
    y: SAGOMA_BBOX.y0 + ((GEO_BBOX.lat1 - lat) / (GEO_BBOX.lat1 - GEO_BBOX.lat0)) * (SAGOMA_BBOX.y1 - SAGOMA_BBOX.y0),
  };
}

// Inquadratura larga quanto tutta la card: il riquadro INGV (l'epicentro è
// sempre visibile, anche in Slovenia, Austria o Veneto) più margini a est
// e a ovest per le etichette dei territori vicini, che altrimenti
// cadrebbero sulla sagoma. Un epicentro ai bordi estremi del riquadro
// INGV (lat < 45.38) viene tenuto dentro la mappa.
const VISTA = { minLat: 45.38, maxLat: 46.85, minLon: 11.6, maxLon: 14.7 } as const;
const ANGOLO_NO = inUnita(VISTA.maxLat, VISTA.minLon);
const ANGOLO_SE = inUnita(VISTA.minLat, VISTA.maxLon);
const SCALA = 5.5;
const MAPPA_W = Math.round((ANGOLO_SE.x - ANGOLO_NO.x) * SCALA);
const MAPPA_H = Math.round((ANGOLO_SE.y - ANGOLO_NO.y) * SCALA);

function inPixel(lat: number, lon: number) {
  const u = inUnita(lat, lon);
  return { x: (u.x - ANGOLO_NO.x) * SCALA, y: (u.y - ANGOLO_NO.y) * SCALA };
}

function sagomaInPixel(): string {
  return SAGOMA_FVG.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) =>
    `${((Number(x) - ANGOLO_NO.x) * SCALA).toFixed(1)} ${((Number(y) - ANGOLO_NO.y) * SCALA).toFixed(1)}`
  );
}

const ETICHETTE_ZONE = [
  { testo: "AUSTRIA", lat: 46.77, lon: 13.1 },
  { testo: "SLOVENIA", lat: 46.0, lon: 14.25 },
  { testo: "VENETO", lat: 45.98, lon: 11.95 },
  { testo: "MARE ADRIATICO", lat: 45.47, lon: 12.85 },
];

// ---------------------------------------------------------------------
// Generatore
// ---------------------------------------------------------------------

export const terremoto: GeneratoreSocial<DatiTerremoto> = {
  tipo: "terremoto",

  async elencaEventi({ demo, finestraOre, minimo }): Promise<EventoSocial[]> {
    const eventi = demo
      ? [DEMO]
      : await interrogaIngv({
          starttime: new Date(Date.now() - finestraOre * 3_600_000).toISOString().slice(0, 19),
          minlatitude: String(BBOX.minLat),
          maxlatitude: String(BBOX.maxLat),
          minlongitude: String(BBOX.minLon),
          maxlongitude: String(BBOX.maxLon),
          minmagnitude: String(minimo),
          orderby: "time",
        });
    return eventi
      .filter((e) => e.magnitudo >= minimo)
      .map((e) => ({ id: e.id, quando: e.quando, intensita: e.magnitudo, descrizione: `M ${mag(e.magnitudo)} ${e.luogo}` }));
  },

  async caricaDati({ demo, evento }) {
    if (demo || evento === "demo") return { evento: DEMO };
    if (!evento || !/^\d+$/.test(evento)) return { evento: null };
    const [e] = await interrogaIngv({ eventid: evento });
    return { evento: e ?? null };
  },

  contenuto(dati, { giorno, urlSito }): ContenutoSocial {
    const e = dati.evento;
    const vuoto = { telegram: "", facebook: "", instagram: "", whatsapp: "" };
    if (!e) return { tipo: this.tipo, giorno, pronto: false, motivo: "Evento non trovato all'INGV", testi: vuoto };

    const { emoji } = livello(e.magnitudo);
    const titolo = `${emoji} Terremoto M ${mag(e.magnitudo)} — ${e.luogo}`;
    const quando = `${giornoRelativo(e.quando)} alle ${orario(e.quando)}`;
    const quandoMaiuscolo = quando.charAt(0).toUpperCase() + quando.slice(1);
    const dettagli = `Profondità ${profondita(e.profonditaKm)} · magnitudo ${e.tipoMagnitudo} ${mag(e.magnitudo)}, stima preliminare INGV che può essere rivista.`;
    const segnala = `Hai sentito la scossa? Segnalalo all'INGV: ${SEGNALAZIONE_INGV}`;
    const url = `${urlSito}/terremoti`;

    const telegram = [
      `<b>${escapeHtml(titolo)}</b>`,
      `<i>${escapeHtml(quandoMaiuscolo)}</i>`,
      "",
      escapeHtml(dettagli),
      "",
      `📣 Hai sentito la scossa? <a href="${SEGNALAZIONE_INGV}">Segnalalo all'INGV</a>`,
      `👉 <a href="${url}">Mappa e ultimi terremoti su FVG Monitor</a>`,
      `<i>Fonte: INGV</i>`,
    ].join("\n");

    const facebook = [titolo, quandoMaiuscolo, "", dettagli, "", `📣 ${segnala}`, `👉 Mappa e ultimi terremoti: ${url}`, "Fonte: INGV"].join("\n");

    const instagram = [
      titolo,
      quandoMaiuscolo,
      "",
      dettagli,
      "",
      "📣 Hai sentito la scossa? Segnalalo all'INGV su haisentitoilterremoto.it",
      "👉 Mappa e ultimi terremoti su FVG Monitor: link in bio",
      "Fonte: INGV",
      "",
      "#terremoto #FVG #FriuliVeneziaGiulia #INGV #sisma",
    ].join("\n");

    const whatsapp = [`*${titolo}*`, `_${quandoMaiuscolo}_`, "", dettagli, "", `📣 ${segnala}`, `👉 ${url}`, "_Fonte: INGV_"].join("\n");

    return { tipo: this.tipo, giorno, pronto: true, testi: { telegram, facebook, instagram, whatsapp } };
  },

  card(dati) {
    const e = dati.evento ?? DEMO;
    const { colore } = livello(e.magnitudo);
    const grezzo = inPixel(e.lat, e.lon);
    const p = { x: Math.max(20, Math.min(MAPPA_W - 20, grezzo.x)), y: Math.max(20, Math.min(MAPPA_H - 20, grezzo.y)) };
    const r = 9 + e.magnitudo * 4;
    const quando = `${giornoRelativo(e.quando)} alle ${orario(e.quando)}`;

    const blocco = (etichetta: string, valore: string, grande = false) => (
      <div style={{ display: "flex", flexDirection: "column", marginBottom: "8px" }}>
        <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "26px", letterSpacing: "0.12em", color: COLORI.inkDim }}>{etichetta}</div>
        <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: grande ? "54px" : "46px", lineHeight: 1.1, color: COLORI.ink }}>{valore}</div>
      </div>
    );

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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div style={{ width: "20px", height: "20px", borderRadius: "999px", backgroundColor: COLORI.cool }} />
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "40px", letterSpacing: "0.08em" }}>FVG MONITOR</div>
          </div>
          <div
            style={{
              display: "flex",
              fontFamily: "Barlow",
              fontWeight: 600,
              fontSize: "28px",
              letterSpacing: "0.12em",
              color: COLORI.bg,
              backgroundColor: colore,
              borderRadius: "8px",
              padding: "6px 16px",
            }}
          >
            TERREMOTO
          </div>
        </div>

        {/* Titolo */}
        <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "84px", lineHeight: 1, marginTop: "36px" }}>Scossa di terremoto</div>
        <div style={{ display: "flex", fontStyle: "italic", fontSize: "42px", color: COLORI.inkDim, marginTop: "10px" }}>{e.luogo}</div>

        {/* Mappa con l'epicentro */}
        <div style={{ display: "flex", position: "relative", width: `${MAPPA_W}px`, height: `${MAPPA_H}px`, marginTop: "26px", borderRadius: "18px", backgroundColor: COLORI.panel }}>
          <svg width={MAPPA_W} height={MAPPA_H} viewBox={`0 0 ${MAPPA_W} ${MAPPA_H}`} style={{ position: "absolute", left: 0, top: 0 }}>
            <path d={sagomaInPixel()} fill={COLORI.panelAlt} stroke={COLORI.cool} strokeWidth={2.4} strokeLinejoin="round" />
            <circle cx={p.x} cy={p.y} r={r * 2.6} fill={colore} fillOpacity={0.12} />
            <circle cx={p.x} cy={p.y} r={r * 1.7} fill={colore} fillOpacity={0.24} />
            <circle cx={p.x} cy={p.y} r={r} fill={colore} stroke={COLORI.bg} strokeWidth={3} />
          </svg>
          {ETICHETTE_ZONE.map((z) => {
            const q = inPixel(z.lat, z.lon);
            return (
              <div
                key={z.testo}
                style={{
                  display: "flex",
                  position: "absolute",
                  left: `${Math.max(10, Math.min(MAPPA_W - 210, q.x - 105))}px`,
                  top: `${q.y - 14}px`,
                  width: "200px",
                  justifyContent: "center",
                  fontFamily: "Barlow",
                  fontWeight: 600,
                  fontSize: "22px",
                  letterSpacing: "0.14em",
                  color: COLORI.inkFaint,
                }}
              >
                {z.testo}
              </div>
            );
          })}
        </div>

        {/* Dati */}
        <div style={{ display: "flex", alignItems: "flex-end", gap: "48px", marginTop: "26px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "26px", letterSpacing: "0.12em", color: COLORI.inkDim }}>MAGNITUDO</div>
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "150px", lineHeight: 0.92, color: colore }}>{mag(e.magnitudo)}</div>
          </div>
          {blocco("QUANDO", quando.charAt(0).toUpperCase() + quando.slice(1), true)}
          {blocco("PROFONDITÀ", profondita(e.profonditaKm), true)}
        </div>

        <div style={{ display: "flex", fontSize: "29px", lineHeight: 1.35, marginTop: "18px", color: COLORI.inkDim }}>
          Stima preliminare INGV, può essere rivista. Hai sentito la scossa? Segnalalo su haisentitoilterremoto.it
        </div>

        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", borderTop: `2px solid ${COLORI.line}`, paddingTop: "18px" }}>
          <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "38px", color: COLORI.cool }}>monitor.fvg.it</div>
          <div style={{ display: "flex", fontSize: "22px", color: COLORI.inkFaint }}>Fonte: INGV · Istituto Nazionale di Geofisica e Vulcanologia</div>
        </div>
      </div>
    );
  },
};
