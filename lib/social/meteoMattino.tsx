// Modulo "Social" (18/11/2026) — post programmati "Il meteo di oggi"
// (meteoMattino, ogni mattina) e, dal 27/12/2026, "Domani in FVG"
// (meteoDomani, ogni sera): stesso generatore, cambia il giorno mostrato
// (vedi creaGeneratoreMeteo in fondo al file).
// (ogni mattina, orario in scripts/social-publish.mjs → PROGRAMMA).
//
// Dati usati, tutti già presenti su Supabase grazie a
// scripts/ingest-light.mjs:
// - snapshot "meteo:previsioni": bollettino OSMER ARPA FVG. Si usa la
//   scadenza "OGGI" (dal blocco "oggi" di meteo.fvg.it, vedi
//   fetchMeteoOggi()); se manca, la scadenza "DOMANI" del bollettino di
//   ieri, che al mattino copre proprio la giornata di oggi.
// - snapshot "aria:pm10": media giornaliera PM10 dell'ultimo giorno
//   misurato (di solito ieri) nei 4 capoluoghi.
//
// Nessun dato real-time di stazione (vincolo delle 24h, vedi commento
// sopra ingestMeteo()): solo previsioni e medie del giorno precedente.

import type { JSX } from "react";
import { COLORI, dataEstesa, giornoDopo, escapeHtml, leggiSnapshots, oreDa, troncaTesto } from "./comune";
import type { ContenutoSocial, GeneratoreSocial } from "./tipi";
import { EMOJI_METEO, GEO_BBOX, SAGOMA_BBOX, SAGOMA_FVG, SVG_METEO, type IconaMeteo } from "./risorseMappa";
import { classificaCondizione } from "@/lib/meteoCondizione";

type ZonaOsmer = { nome: string | null; cielo: string | null; pioggia: string | null; temporale: string | null; nebbia?: string | null; neve?: string | null };
type PerCitta = { cielo: string | null; pioggia: string | null; temporale: string | null; tmin: string | null; tmax: string | null };
type Scadenza = {
  giorno: "OGGI" | "DOMANI" | "DOPODOMANI" | string;
  data_validita: string | null;
  regione_testo: string | null;
  aggiornamento?: boolean;
  per_citta: Record<string, PerCitta>;
  /** Zone OSMER A1–A9 (aggiunto all'ingestione il 18/11/2026: gli snapshot precedenti non lo hanno). */
  per_zona?: Record<string, ZonaOsmer>;
};
type MeteoPrevisioni = { bollettino_emesso: string | null; scadenze: Scadenza[] };
type Pm10 = {
  data_misura: string;
  soglia_ugm3: number;
  per_provincia: Record<string, { media_giornaliera: number | null; superamento: boolean | null }>;
};

export type DatiMeteoMattino = {
  meteo: MeteoPrevisioni | null;
  meteoAggiornatoIl: string | null;
  pm10: Pm10 | null;
  pm10AggiornatoIl: string | null;
};

const PROVINCE = [
  ["trieste", "Trieste"],
  ["udine", "Udine"],
  ["gorizia", "Gorizia"],
  ["pordenone", "Pordenone"],
] as const;

// ---------------------------------------------------------------------
// Selezione dei dati della giornata
// ---------------------------------------------------------------------

/** true se la stringa (formato data qualsiasi) contiene il numero del giorno. */
function contieneGiorno(s: string | null | undefined, giorno: string): boolean {
  if (!s) return false;
  const g = Number(giorno.slice(8, 10));
  return new RegExp(`(^|\\D)0?${g}(\\D|$)`).test(s);
}

type Selezione = {
  testo: string;
  aggiornamento: boolean;
  pianura: { tmin: string | null; tmax: string | null };
  costa: { tmin: string | null; tmax: string | null };
  /** Icona per capoluogo, null se il bollettino non ha il dettaglio per zona. */
  icone: Partial<Record<PuntoMappa, IconaMeteo>> | null;
  /**
   * true SOLO per il post del mattino (31/12/2026, segnalato dall'utente:
   * "le previsioni della sera e quelle del mattino del giorno dopo sono
   * uguali"): il bollettino "di oggi" di meteo.fvg.it esce di solito
   * verso mezzogiorno, quindi alle 07:30 (orario del post "Il meteo di
   * oggi", vedi PROGRAMMA in scripts/social-publish.mjs) non è ancora
   * mai disponibile — ogni mattina, senza eccezioni, si ricade sulla
   * stessa scadenza "DOMANI" del bollettino di ieri sera già usata dal
   * post delle 19:30 ("Domani in FVG"). `true` quando è successo questo
   * (non un caso raro): il chiamante lo usa per scrivere un post più
   * corto invece di ripetere lo stesso paragrafo già pubblicato ieri
   * sera — vedi `contenuto()` sotto.
   */
  daIeriSera: boolean;
};

type Quando = "oggi" | "domani";

/**
 * Sceglie la scadenza del bollettino per `giorno` (il giorno MOSTRATO nel
 * post: oggi per meteo-mattino, domani per meteo-domani).
 * - oggi: la "OGGI" dall'HTML (testo aggiornato) se c'è, altrimenti la
 *   "DOMANI" del bollettino di ieri; zone dalla scadenza XML.
 * - domani: la scadenza XML con quella data. La sera è la "DOMANI" del
 *   bollettino di oggi (pubblicato verso le 11); se il bollettino di oggi
 *   non fosse ancora uscito, la "DOPODOMANI" di quello di ieri.
 */
function selezionaGiorno(meteo: MeteoPrevisioni | null, giorno: string, quando: Quando): Selezione | null {
  if (!meteo) return null;
  const oggi =
    quando === "oggi" ? meteo.scadenze.find((s) => s.giorno === "OGGI" && contieneGiorno(s.data_validita, giorno)) : undefined;
  const domaniDiIeri =
    quando === "oggi"
      ? meteo.scadenze.find((s) => s.giorno === "DOMANI" && contieneGiorno(s.data_validita, giorno))
      : meteo.scadenze.find((s) => s.giorno !== "OGGI" && contieneGiorno(s.data_validita, giorno));
  const s = oggi?.regione_testo ? oggi : domaniDiIeri;
  if (!s?.regione_testo) return null;

  // Il cielo per zona c'è solo nelle scadenze dell'XML OSMER (la "OGGI"
  // presa dall'HTML ha solo testo e temperature): al mattino è la scadenza
  // "DOMANI" del bollettino di ieri, che copre proprio la giornata di oggi.
  const conCielo = [oggi, domaniDiIeri].find((x) => x && CAPOLUOGHI.every((c) => descrizioneZona(x, c)?.cielo));
  let icone: Selezione["icone"] = null;
  if (conCielo) {
    icone = {};
    for (const punto of Object.keys(PUNTI_MAPPA) as PuntoMappa[]) {
      const z = descrizioneZona(conCielo, punto);
      // zone montane assenti negli snapshot precedenti al 18/11/2026: semplicemente non disegnate
      if (z?.cielo) icone[punto] = classificaCondizione(z);
    }
  }

  // udine = fascia pianura, trieste = fascia costa (vedi ingestMeteo())
  return {
    testo: s.regione_testo.replace(/^aggiornamento\s*:\s*/i, ""),
    aggiornamento: Boolean(s.aggiornamento),
    pianura: { tmin: s.per_citta.udine?.tmin ?? null, tmax: s.per_citta.udine?.tmax ?? null },
    costa: { tmin: s.per_citta.trieste?.tmin ?? null, tmax: s.per_citta.trieste?.tmax ?? null },
    icone,
    // Non basta controllare "abbiamo usato la scadenza DOMANI di ieri"
    // (s === domaniDiIeri): verificato dal vivo il 31/12/2026 che anche
    // quando il blocco "oggi" dell'HTML è già pubblicato (quindi s === oggi,
    // non il fallback), il suo testo libero può essere IDENTICO, parola
    // per parola, a quello della scadenza "DOMANI" già pubblicata ieri
    // sera — stesso identico bollettino OSMER, solo mostrato due volte in
    // due pagine diverse del sito sorgente. Confronto diretto sul testo:
    // cattura entrambi i casi.
    daIeriSera: quando === "oggi" && Boolean(domaniDiIeri?.regione_testo) && domaniDiIeri!.regione_testo === s.regione_testo,
  };
}

// ---------------------------------------------------------------------
// Mappa: capoluoghi e icone
// ---------------------------------------------------------------------

/**
 * Punti disegnati sulla mappa, con la zona OSMER da cui prendono il
 * cielo. Le due zone montane sono "Alpi Carniche" (A1) e "Alpi Giulie"
 * (A2): sulla card si chiamano Carnia e Tarvisiano, i nomi con cui sono
 * conosciute; l'icona sta sul centro abitato principale della zona.
 */
const PUNTI_MAPPA = {
  carnia: { nome: "Carnia", zona: "A1", lat: 46.5, lon: 12.92, etichetta: "sotto" },
  tarvisiano: { nome: "Tarvisiano", zona: "A2", lat: 46.47, lon: 13.5, etichetta: "sotto" },
  pordenone: { nome: "Pordenone", zona: "A5", lat: 45.956, lon: 12.66, etichetta: "sotto" },
  udine: { nome: "Udine", zona: "A6", lat: 46.063, lon: 13.235, etichetta: "sotto" },
  gorizia: { nome: "Gorizia", zona: "A7", lat: 45.941, lon: 13.622, etichetta: "sotto" },
  // Lignano e Trieste sono in fondo alla mappa: etichetta a sinistra per non finire sul testo
  lignano: { nome: "Lignano", zona: "A8", lat: 45.677, lon: 13.109, etichetta: "sinistra" },
  trieste: { nome: "Trieste", zona: "A9", lat: 45.65, lon: 13.777, etichetta: "sinistra" },
} as const satisfies Record<string, { nome: string; zona: string; lat: number; lon: number; etichetta: "sotto" | "sinistra" }>;
type PuntoMappa = keyof typeof PUNTI_MAPPA;
const CAPOLUOGHI = ["pordenone", "udine", "gorizia", "trieste"] as const;

/** Descrizione di una zona: da per_zona se c'è, altrimenti (solo capoluoghi) da per_citta. */
function descrizioneZona(s: Scadenza, punto: PuntoMappa): ZonaOsmer | PerCitta | undefined {
  return s.per_zona?.[PUNTI_MAPPA[punto].zona] ?? (punto in s.per_citta ? s.per_citta[punto] : undefined);
}

/**
 * Dalle descrizioni testuali OSMER (cielo / pioggia / temporale) a
 * un'icona. Il vocabolario OSMER non è documentato in modo formale: si
 * cercano parole chiave, dalla condizione più "forte" alla più debole.
 */
// La classificazione (ex `classificaIcona()`, chiamata sopra) è stata
// spostata il 29/12/2026 in `lib/meteoCondizione.ts`
// (`classificaCondizione()`), per essere riusabile anche da
// `lib/meteoDescrizione.ts` senza importare l'intero modulo "social"
// (SVG/mappa) in un componente client. Stessa identica logica.

/** Posizione in pixel di una coppia lat/lon dentro la mappa disegnata. */
function proietta(lat: number, lon: number, scala: number, origine: { x: number; y: number }) {
  const x = SAGOMA_BBOX.x0 + ((lon - GEO_BBOX.lon0) / (GEO_BBOX.lon1 - GEO_BBOX.lon0)) * (SAGOMA_BBOX.x1 - SAGOMA_BBOX.x0);
  const y = SAGOMA_BBOX.y0 + ((GEO_BBOX.lat1 - lat) / (GEO_BBOX.lat1 - GEO_BBOX.lat0)) * (SAGOMA_BBOX.y1 - SAGOMA_BBOX.y0);
  return { x: (x - origine.x) * scala, y: (y - origine.y) * scala };
}

/** Il path della sagoma (solo comandi M/L/Z assoluti) portato in pixel. */
function sagomaInPixel(scala: number, origine: { x: number; y: number }): string {
  return SAGOMA_FVG.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) =>
    `${((Number(x) - origine.x) * scala).toFixed(1)} ${((Number(y) - origine.y) * scala).toFixed(1)}`
  );
}

function rigaIcone(sel: Selezione): string | null {
  if (!sel.icone) return null;
  const icone = sel.icone;
  return (Object.keys(PUNTI_MAPPA) as PuntoMappa[])
    .filter((p) => icone[p])
    .map((p) => `${EMOJI_METEO[icone[p]!]} ${PUNTI_MAPPA[p].nome}`)
    .join(" · ");
}

/** "7" → "7°", "6/9" (intervallo OSMER) → "6–9°". */
function gradi(v: string | null): string {
  if (!v || v === "n.d.") return "–";
  return `${v.replace(/\s*°?\s*C?$/i, "").replace(/\s*\/\s*/, "–")}°`;
}

function èIntervallo(v: string | null): boolean {
  return Boolean(v && /\d\s*[/–-]\s*\d/.test(v));
}

function righePm10(pm10: Pm10 | null): { nome: string; valore: string; superamento: boolean }[] {
  if (!pm10) return [];
  return PROVINCE.filter(([k]) => pm10.per_provincia[k]?.media_giornaliera != null).map(([k, nome]) => ({
    nome,
    valore: String(Math.round(pm10.per_provincia[k].media_giornaliera as number)),
    superamento: Boolean(pm10.per_provincia[k].superamento),
  }));
}

// ---------------------------------------------------------------------
// Dati di esempio (?demo=1) — per vedere la card senza Supabase
// ---------------------------------------------------------------------

function datiDemo(giorno: string, quando: Quando = "oggi"): DatiMeteoMattino {
  const ora = new Date().toISOString();
  return {
    meteoAggiornatoIl: ora,
    pm10AggiornatoIl: ora,
    meteo: {
      bollettino_emesso: giorno,
      scadenze: [
        {
          giorno: quando === "oggi" ? "OGGI" : "DOMANI",
          data_validita: giorno,
          aggiornamento: false,
          regione_testo:
            "Cielo in prevalenza poco nuvoloso con qualche foschia al mattino in pianura. Nel pomeriggio aumento della nuvolosità sui monti, senza precipitazioni. Sulla costa soffierà Bora moderata, a tratti sostenuta a Trieste. Temperature in lieve calo rispetto a ieri.",
          per_citta: {
            pordenone: { cielo: "nuvoloso", pioggia: "debole", temporale: "assente", tmin: "2", tmax: "11" },
            udine: { cielo: "variabile", pioggia: "assente", temporale: "assente", tmin: "6/9", tmax: "10/13" },
            gorizia: { cielo: "poco nuvoloso", pioggia: "assente", temporale: "assente", tmin: "2", tmax: "11" },
            trieste: { cielo: "sereno", pioggia: "assente", temporale: "assente", tmin: "8/11", tmax: "12/14" },
          },
          per_zona: {
            A1: { nome: "Alpi Carniche", cielo: "nuvoloso", pioggia: "", temporale: "", nebbia: "" },
            A2: { nome: "Alpi Giulie", cielo: "coperto", pioggia: "neve debole", temporale: "", nebbia: "" },
            A5: { nome: "Pordenone", cielo: "nuvoloso", pioggia: "debole", temporale: "", nebbia: "foschia" },
            A6: { nome: "Udine", cielo: "variabile", pioggia: "", temporale: "", nebbia: "" },
            A7: { nome: "Gorizia", cielo: "poco nuvoloso", pioggia: "", temporale: "", nebbia: "" },
            A8: { nome: "Lignano", cielo: "poco nuvoloso", pioggia: "", temporale: "", nebbia: "foschia" },
            A9: { nome: "Trieste", cielo: "sereno", pioggia: "", temporale: "", nebbia: "" },
          },
        },
      ],
    },
    pm10: {
      data_misura: giorno,
      soglia_ugm3: 50,
      per_provincia: {
        trieste: { media_giornaliera: 21, superamento: false },
        udine: { media_giornaliera: 34, superamento: false },
        gorizia: { media_giornaliera: 29, superamento: false },
        pordenone: { media_giornaliera: 56, superamento: true },
      },
    },
  };
}

// ---------------------------------------------------------------------
// Card con la mappa della regione (18/11/2026, richiesta dell'utente)
// ---------------------------------------------------------------------

const etichettaStile = {
  display: "flex",
  fontFamily: "Barlow",
  fontWeight: 600,
  fontSize: "26px",
  letterSpacing: "0.12em",
  color: COLORI.inkDim,
} as const;

function intestazione() {
  return (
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
          backgroundColor: COLORI.cool,
          borderRadius: "8px",
          padding: "6px 16px",
        }}
      >
        METEO
      </div>
    </div>
  );
}

function cardConMappa(
  sel: Selezione,
  pm: { nome: string; valore: string; superamento: boolean }[],
  soglia: number,
  giorno: string,
  titolo: string
): JSX.Element {
  // Ritaglio della sagoma (unità del path) con un po' di margine per le etichette
  const origine = { x: SAGOMA_BBOX.x0 - 3, y: SAGOMA_BBOX.y0 - 2 };
  const larghezzaVB = SAGOMA_BBOX.x1 - SAGOMA_BBOX.x0 + 8;
  const altezzaVB = SAGOMA_BBOX.y1 - SAGOMA_BBOX.y0 + 4;
  const scala = 6.7;
  const W = Math.round(larghezzaVB * scala);
  const H = Math.round(altezzaVB * scala);
  const ICONA = 104;
  // senza la riga PM10 (post della sera) c'è spazio per un testo più lungo
  // Mattino senza bollettino "di oggi" ancora pubblicato (31/12/2026, vedi
  // `daIeriSera` sopra): stessa frase corta usata in `contenuto()`, non il
  // paragrafo intero già mostrato nella card di ieri sera.
  const testo = sel.daIeriSera
    ? "Previsioni confermate da ieri sera, nessuna novità sul fronte meteo."
    : troncaTesto(sel.testo, pm.length > 0 ? 230 : 330);

  const boxTemp = (etichetta: string, t: { tmin: string | null; tmax: string | null }) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        backgroundColor: COLORI.panel,
        border: `2px solid ${COLORI.line}`,
        borderRadius: "20px",
        padding: "22px 28px",
      }}
    >
      <div style={etichettaStile}>{etichetta}</div>
      {èIntervallo(t.tmin) || èIntervallo(t.tmax) ? (
        // OSMER spesso dà un intervallo per fascia ("6/9"): su due righe
        // non entra affiancato nel riquadro largo 300px (visto sulla prima
        // card reale del 18/12/2026)
        <div style={{ display: "flex", flexDirection: "column", marginTop: "6px", gap: "4px" }}>
          {[
            ["MIN", t.tmin, COLORI.cool],
            ["MAX", t.tmax, COLORI.warm],
          ].map(([nome, v, colore]) => (
            <div key={nome} style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", fontFamily: "Barlow", fontSize: "24px", color: COLORI.inkFaint }}>{nome}</div>
              <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "68px", lineHeight: 1.05, color: colore as string }}>
                {gradi(v)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginTop: "4px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Barlow", fontSize: "24px", color: COLORI.inkFaint }}>MIN</div>
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "80px", lineHeight: 1, color: COLORI.cool }}>{gradi(t.tmin)}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Barlow", fontSize: "24px", color: COLORI.inkFaint }}>MAX</div>
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "80px", lineHeight: 1, color: COLORI.warm }}>{gradi(t.tmax)}</div>
          </div>
        </div>
      )}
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
      {intestazione()}

      <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "100px", lineHeight: 1, marginTop: "44px" }}>{titolo}</div>
      <div style={{ display: "flex", alignItems: "center", gap: "20px", marginTop: "12px" }}>
        <div style={{ display: "flex", fontStyle: "italic", fontSize: "44px", color: COLORI.inkDim }}>{dataEstesa(giorno)}</div>
        {sel.aggiornamento && <div style={{ ...etichettaStile, color: COLORI.cool }}>· AGGIORNATO</div>}
      </div>

      {/* Mappa + temperature */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "18px" }}>
        <div style={{ display: "flex", position: "relative", width: `${W}px`, height: `${H}px` }}>
          {/* Sagoma convertita direttamente in pixel (stessa proiezione delle icone) */}
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0 }}>
            <path d={sagomaInPixel(scala, origine)} fill={COLORI.panelAlt} stroke={COLORI.cool} strokeWidth={2.6} strokeLinejoin="round" />
          </svg>
          {(Object.keys(PUNTI_MAPPA) as PuntoMappa[]).filter((c) => sel.icone![c]).map((c) => {
            const { nome, lat, lon, etichetta } = PUNTI_MAPPA[c] as { nome: string; lat: number; lon: number; etichetta: "sotto" | "sinistra" };
            const p = proietta(lat, lon, scala, origine);
            const aSinistra = etichetta === "sinistra";
            return (
              <div
                key={c}
                style={{
                  display: "flex",
                  flexDirection: aSinistra ? "row-reverse" : "column",
                  alignItems: "center",
                  position: "absolute",
                  // con l'etichetta a sinistra il riquadro termina a destra dell'icona
                  left: aSinistra ? `${p.x + ICONA / 2 - 260}px` : `${p.x - 90}px`,
                  top: aSinistra ? `${p.y - ICONA / 2}px` : `${p.y - ICONA / 2 - 10}px`,
                  width: aSinistra ? "260px" : "180px",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={SVG_METEO[sel.icone![c]!]} width={ICONA} height={ICONA} alt="" />
                <div
                  style={{
                    display: "flex",
                    fontFamily: "Barlow",
                    fontWeight: 600,
                    fontSize: "28px",
                    color: COLORI.ink,
                    backgroundColor: "rgba(14, 37, 41, 0.78)",
                    borderRadius: "8px",
                    padding: "0 10px",
                    marginTop: aSinistra ? "0" : "2px",
                    marginRight: aSinistra ? "4px" : "0",
                  }}
                >
                  {nome}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "22px", width: "300px" }}>
          {boxTemp("PIANURA", sel.pianura)}
          {boxTemp("COSTA", sel.costa)}
        </div>
      </div>

      {/* Testo del bollettino */}
      <div style={{ display: "flex", fontSize: "33px", lineHeight: 1.36, marginTop: "18px" }}>{testo}</div>

      {/* PM10 */}
      {pm.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", marginTop: "24px" }}>
          <div style={etichettaStile}>{`PM10 DI IERI · µg/m³ · LIMITE ${soglia}`}</div>
          <div style={{ display: "flex", gap: "14px", marginTop: "10px" }}>
            {pm.map((p) => (
              <div
                key={p.nome}
                style={{
                  display: "flex",
                  flex: 1,
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  backgroundColor: COLORI.panelAlt,
                  borderRadius: "14px",
                  padding: "8px 20px",
                  border: p.superamento ? `3px solid ${COLORI.arancione}` : `3px solid ${COLORI.panelAlt}`,
                }}
              >
                <div style={{ display: "flex", fontFamily: "Barlow", fontSize: "28px", color: COLORI.inkDim }}>{p.nome}</div>
                <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "38px", color: p.superamento ? COLORI.arancione : COLORI.ink }}>
                  {p.valore}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "flex", flex: 1 }} />
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", borderTop: `2px solid ${COLORI.line}`, paddingTop: "18px" }}>
        <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "38px", color: COLORI.cool }}>monitor.fvg.it</div>
        <div style={{ display: "flex", fontSize: "22px", color: COLORI.inkFaint }}>
          {pm.length > 0 ? "Fonti: OSMER – ARPA FVG · ARPA FVG · Emoji: Twemoji" : "Fonte: OSMER – ARPA FVG · Emoji: Twemoji"}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Generatore
// ---------------------------------------------------------------------

type OpzioniMeteo = {
  tipo: string;
  quando: Quando;
  /** Titolo grande della card. */
  titoloCard: string;
  /** Prima riga dei post, dopo l'emoji. */
  titoloPost: string;
  emoji: string;
  /** PM10 di ieri: solo nel post del mattino. */
  conPm10: boolean;
  hashtag: string;
};

function creaGeneratoreMeteo(o: OpzioniMeteo): GeneratoreSocial<DatiMeteoMattino> {
  /** `giorno` è il giorno del post (registro, orario); il giorno MOSTRATO può essere il successivo. */
  const giornoMostrato = (giorno: string) => (o.quando === "domani" ? giornoDopo(giorno) : giorno);
  return {
  tipo: o.tipo,

  async caricaDati({ demo, giorno }) {
    if (demo) return datiDemo(giornoMostrato(giorno), o.quando);
    const s = await leggiSnapshots(["meteo:previsioni", "aria:pm10"]);
    return {
      meteo: s["meteo:previsioni"]?.data ?? null,
      meteoAggiornatoIl: s["meteo:previsioni"]?.updated_at ?? null,
      pm10: s["aria:pm10"]?.data ?? null,
      pm10AggiornatoIl: s["aria:pm10"]?.updated_at ?? null,
    };
  },

  contenuto(dati, { giorno, urlSito }): ContenutoSocial {
    const mostrato = giornoMostrato(giorno);
    const sel = selezionaGiorno(dati.meteo, mostrato, o.quando);
    const vuoto = { telegram: "", facebook: "", instagram: "", whatsapp: "" };
    if (!sel) {
      return { tipo: this.tipo, giorno, pronto: false, motivo: `Previsioni OSMER per ${o.quando} non ancora disponibili`, testi: vuoto };
    }
    // 12 ore e non 6 (18/12/2026): il cron "ogni 15 minuti" di GitHub
    // Actions in pratica parte ogni 2-6 ore, e il bollettino OSMER cambia
    // comunque una volta al giorno. Oltre le 12 ore l'ingestione è ferma.
    if (oreDa(dati.meteoAggiornatoIl) > 12) {
      return { tipo: this.tipo, giorno, pronto: false, motivo: "Snapshot meteo più vecchio di 12 ore (ingestione ferma?)", testi: vuoto };
    }
    // PM10 facoltativo: se è vecchio (>48h) lo si omette invece di bloccare il post
    const pm = o.conPm10 && oreDa(dati.pm10AggiornatoIl) <= 48 ? righePm10(dati.pm10) : [];
    const soglia = dati.pm10?.soglia_ugm3 ?? 50;

    const data = dataEstesa(mostrato);
    const url = `${urlSito}/meteo`;
    const temp = [
      `🌡️ Pianura: min ${gradi(sel.pianura.tmin)} · max ${gradi(sel.pianura.tmax)}`,
      `🌊 Costa: min ${gradi(sel.costa.tmin)} · max ${gradi(sel.costa.tmax)}`,
    ];
    const rigaPm =
      pm.length > 0
        ? `💨 PM10 ieri (µg/m³, limite ${soglia}): ` + pm.map((p) => `${p.nome} ${p.valore}${p.superamento ? " ⚠️" : ""}`).join(" · ")
        : null;
    // ARPA FVG solo se c'è il PM10; il meteo è OSMER (servizio di ARPA FVG)
    const fonti = pm.length > 0 ? "Fonti: OSMER – ARPA FVG, ARPA FVG" : "Fonte: OSMER – ARPA FVG";
    const icone = rigaIcone(sel);

    // Post del mattino quando il bollettino "di oggi" non è ancora uscito
    // (31/12/2026, segnalato dall'utente: la sera prima si era già
    // pubblicata la stessa identica previsione — vedi `daIeriSera` sopra):
    // invece di ripetere lo stesso paragrafo, un recap più corto con
    // temperature/icone/PM10 SUBITO (quello che cambia davvero rispetto a
    // ieri sera — il PM10 in particolare è un dato nuovo, di ieri) e una
    // sola riga che segnala che la previsione testuale è la stessa già
    // diffusa ieri sera, invece del paragrafo intero duplicato.
    const corpo = sel.daIeriSera
      ? [...(icone ? [icone] : []), ...temp, ...(rigaPm ? [rigaPm] : []), "", "Previsioni confermate da ieri sera, nessuna novità sul fronte meteo."]
      : [troncaTesto(sel.testo, 520), "", ...(icone ? [icone] : []), ...temp, ...(rigaPm ? [rigaPm] : [])];

    const telegram = [
      `<b>${o.emoji} ${o.titoloPost}</b>`,
      `<i>${escapeHtml(data)}</i>`,
      "",
      ...corpo.map((riga) => escapeHtml(riga)),
      "",
      `👉 <a href="${url}">Tutti i dati su FVG Monitor</a>`,
      `<i>${fonti}</i>`,
    ].join("\n");

    const facebook = [`${o.emoji} ${o.titoloPost} — ${data}`, "", ...corpo, "", `👉 Tutti i dati: ${url}`, fonti].join("\n");

    const instagram = [
      `${o.emoji} ${o.titoloPost} — ${data}`,
      "",
      ...corpo,
      "",
      "👉 Tutti i dati su FVG Monitor: link in bio",
      fonti,
      "",
      o.hashtag,
    ].join("\n");

    const whatsapp = [`*${o.emoji} ${o.titoloPost}*`, `_${data}_`, "", ...corpo, "", `👉 ${url}`, `_${fonti}_`].join("\n");

    return { tipo: this.tipo, giorno, pronto: true, testi: { telegram, facebook, instagram, whatsapp } };
  },

  card(dati, { giorno: giornoPost }) {
    const giorno = giornoMostrato(giornoPost);
    const sel = selezionaGiorno(dati.meteo, giorno, o.quando);
    const pm = o.conPm10 ? righePm10(dati.pm10) : [];
    const soglia = dati.pm10?.soglia_ugm3 ?? 50;
    // Con il dettaglio per zona: card con la mappa. Altrimenti (es. solo il
    // testo "OGGI" dall'HTML) la versione solo testo + temperature.
    if (sel?.icone) return cardConMappa(sel, pm, soglia, giorno, o.titoloCard);
    const testo = !sel
      ? "Previsioni non ancora disponibili."
      : sel.daIeriSera
        ? "Previsioni confermate da ieri sera, nessuna novità sul fronte meteo."
        : troncaTesto(sel.testo, 330);

    const boxTemp = (etichetta: string, t: { tmin: string | null; tmax: string | null }) => (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          backgroundColor: COLORI.panel,
          border: `2px solid ${COLORI.line}`,
          borderRadius: "20px",
          padding: "26px 32px",
        }}
      >
        <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "30px", letterSpacing: "0.12em", color: COLORI.inkDim }}>
          {etichetta}
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: "34px", marginTop: "6px" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
            <div style={{ display: "flex", fontFamily: "Barlow", fontSize: "26px", color: COLORI.inkFaint }}>MIN</div>
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: èIntervallo(t.tmin) ? "60px" : "84px", color: COLORI.cool }}>
              {gradi(t.tmin)}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
            <div style={{ display: "flex", fontFamily: "Barlow", fontSize: "26px", color: COLORI.inkFaint }}>MAX</div>
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: èIntervallo(t.tmax) ? "60px" : "84px", color: COLORI.warm }}>
              {gradi(t.tmax)}
            </div>
          </div>
        </div>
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
          padding: "64px 72px 56px",
          fontFamily: "Newsreader",
          color: COLORI.ink,
        }}
      >
        {/* Intestazione */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div style={{ width: "20px", height: "20px", borderRadius: "999px", backgroundColor: COLORI.cool }} />
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "40px", letterSpacing: "0.08em" }}>
              FVG MONITOR
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontFamily: "Barlow",
              fontWeight: 600,
              fontSize: "28px",
              letterSpacing: "0.12em",
              color: COLORI.bg,
              backgroundColor: COLORI.cool,
              borderRadius: "8px",
              padding: "6px 16px",
            }}
          >
            METEO
          </div>
        </div>

        {/* Titolo */}
        <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "112px", lineHeight: 1, marginTop: "56px" }}>
          {o.titoloCard}
        </div>
        <div style={{ display: "flex", fontStyle: "italic", fontSize: "48px", color: COLORI.inkDim, marginTop: "14px" }}>
          {dataEstesa(giorno)}
        </div>
        <div style={{ display: "flex", width: "180px", height: "6px", backgroundColor: COLORI.cool, marginTop: "30px" }} />

        {/* Testo del bollettino */}
        <div style={{ display: "flex", flexDirection: "column", marginTop: "34px", minHeight: "330px" }}>
          {sel?.aggiornamento && (
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "26px", letterSpacing: "0.12em", color: COLORI.cool, marginBottom: "8px" }}>
              AGGIORNAMENTO
            </div>
          )}
          <div style={{ display: "flex", fontSize: "36px", lineHeight: 1.38 }}>{testo}</div>
        </div>

        {/* Temperature */}
        <div style={{ display: "flex", gap: "24px", marginTop: "24px" }}>
          {boxTemp("PIANURA", sel?.pianura ?? { tmin: null, tmax: null })}
          {boxTemp("COSTA", sel?.costa ?? { tmin: null, tmax: null })}
        </div>

        {/* PM10 */}
        {pm.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", marginTop: "30px" }}>
            <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "26px", letterSpacing: "0.12em", color: COLORI.inkDim }}>
              {`PM10 DI IERI · µg/m³ · LIMITE ${soglia}`}
            </div>
            <div style={{ display: "flex", gap: "14px", marginTop: "12px" }}>
              {pm.map((p) => (
                <div
                  key={p.nome}
                  style={{
                    display: "flex",
                    flex: 1,
                    alignItems: "baseline",
                    justifyContent: "space-between",
                    backgroundColor: COLORI.panelAlt,
                    borderRadius: "14px",
                    padding: "12px 20px",
                    border: p.superamento ? `3px solid ${COLORI.arancione}` : `3px solid ${COLORI.panelAlt}`,
                  }}
                >
                  <div style={{ display: "flex", fontFamily: "Barlow", fontSize: "28px", color: COLORI.inkDim }}>{p.nome}</div>
                  <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "40px", color: p.superamento ? COLORI.arancione : COLORI.ink }}>
                    {p.valore}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Piè di pagina */}
        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", borderTop: `2px solid ${COLORI.line}`, paddingTop: "22px" }}>
          <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "38px", color: COLORI.cool }}>monitor.fvg.it</div>
          <div style={{ display: "flex", fontSize: "24px", color: COLORI.inkFaint }}>
            {pm.length > 0 ? "Fonti: OSMER – ARPA FVG · ARPA FVG" : "Fonte: OSMER – ARPA FVG"}
          </div>
        </div>
      </div>
    );
  },
};
}

export const meteoMattino = creaGeneratoreMeteo({
  tipo: "meteo-mattino",
  quando: "oggi",
  titoloCard: "Il meteo di oggi",
  titoloPost: "Il meteo di oggi in FVG",
  emoji: "🌤️",
  conPm10: true,
  hashtag: "#FVG #FriuliVeneziaGiulia #meteo #meteoFVG #Trieste #Udine #Gorizia #Pordenone",
});

// "Domani in FVG" (27/12/2026): ogni sera, previsioni del giorno dopo.
// Il bollettino OSMER nuovo esce verso le 11, quindi la sera la mappa
// per zona c'è sempre. Niente PM10 (è il dato di ieri, fuori luogo).
export const meteoDomani = creaGeneratoreMeteo({
  tipo: "meteo-domani",
  quando: "domani",
  titoloCard: "Domani in FVG",
  titoloPost: "Domani in FVG",
  emoji: "🌙",
  conPm10: false,
  hashtag: "#FVG #FriuliVeneziaGiulia #meteo #meteoFVG #previsionimeteo #Trieste #Udine #Gorizia #Pordenone",
});
