// Modulo "Social" (28/12/2026) — post programmato "Eventi di oggi",
// ogni giorno a mezzogiorno: un CAROSELLO con una card per provincia
// (Trieste, Gorizia, Udine, Pordenone), dagli eventi di turismofvg.it che
// l'ingestione salva nello snapshot "eventi:turismofvg" (campo `oggi`).
//
// - La provincia si ricava dal campo `luogo` (il comune) con
//   provinciaDaComune() di lib/comuniFvg.ts, più qualche località che non
//   è un comune (es. Piancavallo). Gli eventi con un luogo non riconosciuto
//   restano fuori dalle card ma sono contati nel totale del testo.
// - Le province senza eventi non hanno la card. Con una sola provincia il
//   post è una foto singola, con nessuna il post salta (pronto: false).
// - Niente immagini degli eventi: sono foto promozionali di terzi. Le card
//   riportano solo titolo, ora, luogo e categoria (fatti), con la fonte.

import { provinciaDaComune } from "@/lib/comuniFvg";
import type { ProvinciaSlug } from "@/lib/province";
import { COLORI, dataEstesa, escapeHtml, leggiSnapshots, oreDa } from "./comune";
import type { ContenutoSocial, GeneratoreSocial } from "./tipi";

type Evento = {
  titolo: string;
  luogo: string;
  orario: string;
  categoria: string;
  link: string;
  dataIso: string;
};

export type DatiEventiOggi = {
  eventi: Evento[] | null;
  /** Primo giorno della finestra dell'ultima ingestione: deve essere oggi. */
  finestraDa: string | null;
  aggiornatoIl: string | null;
};

const PROVINCE_ORDINE: { slug: ProvinciaSlug; nome: string }[] = [
  { slug: "trieste", nome: "Trieste" },
  { slug: "gorizia", nome: "Gorizia" },
  { slug: "udine", nome: "Udine" },
  { slug: "pordenone", nome: "Pordenone" },
];

/** Località usate da turismofvg.it che non sono comuni (frazioni, poli sciistici). */
const LOCALITA: Record<string, ProvinciaSlug> = {
  piancavallo: "pordenone",
  "sella nevea": "udine",
  zoncolan: "udine",
  "monte zoncolan": "udine",
  "lignano pineta": "udine",
  "lignano riviera": "udine",
  "grado pineta": "gorizia",
  "portopiccolo": "trieste",
  "sistiana": "trieste",
  "barcola": "trieste",
};

function provinciaEvento(luogo: string): ProvinciaSlug | null {
  const pulito = luogo.replace(/\s*\([A-Z]{2}\)\s*$/, "").trim();
  return provinciaDaComune(pulito) ?? LOCALITA[pulito.toLowerCase()] ?? null;
}

/** Prima gli eventi con un orario (in ordine di ora), poi gli altri. */
function ordina(eventi: Evento[]): Evento[] {
  const ora = (e: Evento) => (/^\d{1,2}[:.]\d{2}/.test(e.orario) ? e.orario.replace(".", ":").padStart(5, "0") : "99:99");
  return [...eventi].sort((a, b) => ora(a).localeCompare(ora(b)) || a.titolo.localeCompare(b.titolo, "it"));
}

function perProvincia(eventi: Evento[]) {
  const gruppi = new Map<ProvinciaSlug, Evento[]>();
  let nonRiconosciuti = 0;
  for (const e of eventi) {
    const p = provinciaEvento(e.luogo);
    if (!p) {
      nonRiconosciuti++;
      continue;
    }
    gruppi.set(p, [...(gruppi.get(p) ?? []), e]);
  }
  const province = PROVINCE_ORDINE.filter((p) => (gruppi.get(p.slug)?.length ?? 0) > 0).map((p) => ({
    ...p,
    eventi: ordina(gruppi.get(p.slug)!),
  }));
  return { province, nonRiconosciuti };
}

function tronca(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, t.lastIndexOf(" ", max - 1) > max * 0.6 ? t.lastIndexOf(" ", max - 1) : max - 1) + "…";
}

/** Titoli di turismofvg spesso in MAIUSCOLO: li riporta a una forma leggibile. */
function titoloLeggibile(t: string): string {
  const lettere = t.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (lettere.length > 6 && lettere === lettere.toUpperCase()) {
    return t.charAt(0) + t.slice(1).toLowerCase();
  }
  return t;
}

const DEMO: Evento[] = [
  { titolo: "Concerto di fine anno", luogo: "Trieste", orario: "20:30", categoria: "Musica", link: "#", dataIso: "" },
  { titolo: "Mercatino di Natale", luogo: "Trieste", orario: "", categoria: "Mercatini", link: "#", dataIso: "" },
  { titolo: "Visita guidata al Castello", luogo: "Gorizia", orario: "10:30", categoria: "Visite guidate", link: "#", dataIso: "" },
  { titolo: "Presepe vivente", luogo: "Grado", orario: "17:00", categoria: "Tradizioni", link: "#", dataIso: "" },
  { titolo: "Coyote vs. Acme", luogo: "Lignano Sabbiadoro", orario: "17:00", categoria: "Cinema", link: "#", dataIso: "" },
  { titolo: "Cocambo Archeo Time tour", luogo: "Aquileia", orario: "", categoria: "Enogastronomia", link: "#", dataIso: "" },
  { titolo: "Shen Yun", luogo: "Udine", orario: "20:00", categoria: "Spettacoli teatrali", link: "#", dataIso: "" },
  { titolo: "Fiaccolata sulla neve", luogo: "Sappada", orario: "18:00", categoria: "Sport", link: "#", dataIso: "" },
  { titolo: "Mostra dei presepi", luogo: "Gemona del Friuli", orario: "", categoria: "Mostre", link: "#", dataIso: "" },
  { titolo: "Ciaspolata al chiaro di luna", luogo: "Forni di Sopra", orario: "19:30", categoria: "Escursioni", link: "#", dataIso: "" },
  { titolo: "Laboratorio per bambini", luogo: "Tolmezzo", orario: "15:00", categoria: "Bambini", link: "#", dataIso: "" },
  { titolo: "GospeLive 2026 - Nathan Mitchell Voices of Inspiration", luogo: "Piancavallo", orario: "21:00", categoria: "Musica", link: "#", dataIso: "" },
  { titolo: "Tombola di Natale", luogo: "Pordenone", orario: "16:00", categoria: "Tradizioni", link: "#", dataIso: "" },
  // titoli lunghi e senza orario, come la prima card reale del 28/12/2026
  { titolo: "60° Anniversario della posa della prima pietra del paese di Vajont", luogo: "Vajont", orario: "", categoria: "Interesse locale", link: "#", dataIso: "" },
  { titolo: "FantaLibro: il cantico delle creature.", luogo: "Piancavallo", orario: "", categoria: "Family", link: "#", dataIso: "" },
  { titolo: "Fine Anno in musica", luogo: "Azzano Decimo", orario: "", categoria: "Musica", link: "#", dataIso: "" },
  { titolo: "La magia del Natale: Natale a Pordenone 2026 - Ciao Musica!", luogo: "Pordenone", orario: "", categoria: "Musica", link: "#", dataIso: "" },
  { titolo: "La Magia del Natale. Natale a Pordenone 2026 - Natale con le Renne", luogo: "Pordenone", orario: "", categoria: "Spettacoli teatrali", link: "#", dataIso: "" },
];

// Quanti eventi per card (28/12/2026, dopo la prima card reale): al massimo
// 5, e meno se i titoli sono lunghi. Con 6 eventi dai titoli su due righe
// l'elenco non entrava nella card e satori comprimeva l'intestazione,
// sovrapponendo "Provincia di …" al titolo. Si stima l'altezza di ogni
// riga dal numero di righe del titolo e ci si ferma prima di superare lo
// spazio disponibile.
const MAX_EVENTI_PER_CARD = 5;
const MIN_EVENTI_PER_CARD = 3;
const SPAZIO_ELENCO_PX = 760;

/** Righe stimate del titolo (Barlow condensed 38px su ~690px: ~44 caratteri per riga). */
function righeTitolo(titolo: string, conOra: boolean): number {
  const perRiga = conOra ? 40 : 48;
  return Math.min(2, Math.max(1, Math.ceil(titolo.length / perRiga)));
}

function sceltaEventi(eventi: Evento[], conOra: boolean): Evento[] {
  const scelti: Evento[] = [];
  let altezza = 0;
  for (const e of eventi) {
    if (scelti.length >= MAX_EVENTI_PER_CARD) break;
    // padding 36 + titolo 43 px per riga + luogo/categoria 35 + spazio fra le righe 18
    const h = 36 + righeTitolo(tronca(titoloLeggibile(e.titolo), 70), conOra) * 43 + 35 + 18;
    if (scelti.length >= MIN_EVENTI_PER_CARD && altezza + h > SPAZIO_ELENCO_PX) break;
    scelti.push(e);
    altezza += h;
  }
  return scelti;
}

export const eventiOggi: GeneratoreSocial<DatiEventiOggi> = {
  tipo: "eventi-oggi",

  async caricaDati({ demo, giorno }) {
    if (demo) return { eventi: DEMO.map((e) => ({ ...e, dataIso: giorno })), finestraDa: giorno, aggiornatoIl: new Date().toISOString() };
    const s = await leggiSnapshots(["eventi:turismofvg"]);
    const snap = s["eventi:turismofvg"];
    return {
      eventi: snap?.data?.oggi ?? null,
      finestraDa: snap?.data?.finestra?.da ?? null,
      aggiornatoIl: snap?.updated_at ?? null,
    };
  },

  contenuto(dati, { giorno, urlSito }): ContenutoSocial {
    const vuoto = { telegram: "", facebook: "", instagram: "", whatsapp: "" };
    // lo snapshot deve essere di oggi: "oggi" di un'ingestione di ieri sarebbe ieri
    if (!dati.eventi || dati.finestraDa !== giorno) {
      return { tipo: this.tipo, giorno, pronto: false, motivo: "Eventi di oggi non ancora acquisiti (snapshot di un altro giorno)", testi: vuoto };
    }
    if (oreDa(dati.aggiornatoIl) > 18) {
      return { tipo: this.tipo, giorno, pronto: false, motivo: "Snapshot eventi più vecchio di 18 ore", testi: vuoto };
    }
    const { province, nonRiconosciuti } = perProvincia(dati.eventi);
    if (province.length === 0) {
      return { tipo: this.tipo, giorno, pronto: false, motivo: "Nessun evento oggi nelle 4 province", testi: vuoto };
    }

    const data = dataEstesa(giorno);
    const url = `${urlSito}/eventi`;
    const totale = dati.eventi.length;
    const conteggi = province.map((p) => `${p.nome} ${p.eventi.length}`).join(" · ");
    // un evento in evidenza per provincia, il primo con un orario
    const evidenza = province.map((p) => ({ p, e: p.eventi.find((e) => e.orario) ?? p.eventi[0] }));
    const riga = (e: Evento) => `${e.orario ? `${e.orario} ` : ""}${titoloLeggibile(e.titolo)} — ${e.luogo}`;
    const fonte = "Fonte: turismoFVG";
    const altri = nonRiconosciuti > 0 ? ` (più ${nonRiconosciuti} in altre località)` : "";

    const telegram = [
      `<b>🎭 Eventi di oggi in FVG</b>`,
      `<i>${escapeHtml(data)}</i>`,
      "",
      `${totale} eventi in programma${escapeHtml(altri)}: ${escapeHtml(conteggi)}`,
      "",
      ...evidenza.map(({ p, e }) => `📍 <b>${p.nome}</b>: ${e.link && e.link !== "#" ? `<a href="${e.link}">${escapeHtml(riga(e))}</a>` : escapeHtml(riga(e))}`),
      "",
      `👉 <a href="${url}">Tutti gli eventi su FVG Monitor</a>`,
      `<i>${fonte}</i>`,
    ].join("\n");

    const corpo = [
      `${totale} eventi in programma${altri}: ${conteggi}`,
      "",
      "Da non perdere:",
      ...evidenza.map(({ p, e }) => `📍 ${p.nome}: ${riga(e)}`),
    ];

    const facebook = [`🎭 Eventi di oggi in FVG — ${data}`, "", ...corpo, "", "Scorri le immagini per gli eventi di ogni provincia.", `👉 Tutti gli eventi: ${url}`, fonte].join("\n");
    const instagram = [
      `🎭 Eventi di oggi in FVG — ${data}`,
      "",
      ...corpo,
      "",
      "Scorri per gli eventi di ogni provincia ➡️",
      "👉 Tutti gli eventi su FVG Monitor: link in bio",
      fonte,
      "",
      "#eventiFVG #FVG #FriuliVeneziaGiulia #cosafareoggi #Trieste #Udine #Gorizia #Pordenone",
    ].join("\n");
    const whatsapp = [`*🎭 Eventi di oggi in FVG*`, `_${data}_`, "", ...corpo, "", `👉 ${url}`, `_${fonte}_`].join("\n");

    return {
      tipo: this.tipo,
      giorno,
      pronto: true,
      testi: { telegram, facebook, instagram, whatsapp },
      immagini: province.map((p) => p.slug),
    };
  },

  card(dati, { giorno, card }) {
    const { province } = perProvincia(dati.eventi ?? []);
    const prov = province.find((p) => p.slug === card) ?? province[0];
    const eventi = prov?.eventi ?? [];
    // colonna dell'ora solo se almeno un evento della card ce l'ha
    const conOra = eventi.slice(0, MAX_EVENTI_PER_CARD).some((e) => e.orario);
    const visibili = sceltaEventi(eventi, conOra);
    const resto = eventi.length - visibili.length;
    const indice = prov ? province.indexOf(prov) + 1 : 1;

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
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            {province.length > 1 && (
              <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 600, fontSize: "28px", color: COLORI.inkDim }}>
                {`${indice}/${province.length}`}
              </div>
            )}
            <div
              style={{
                display: "flex",
                fontFamily: "Barlow",
                fontWeight: 600,
                fontSize: "28px",
                letterSpacing: "0.12em",
                color: COLORI.bg,
                backgroundColor: COLORI.warm,
                borderRadius: "8px",
                padding: "6px 16px",
              }}
            >
              EVENTI
            </div>
          </div>
        </div>

        {/* Titolo */}
        <div style={{ display: "flex", flexShrink: 0, fontFamily: "Barlow", fontWeight: 700, fontSize: "96px", lineHeight: 1, marginTop: "40px" }}>Eventi di oggi</div>
        <div style={{ display: "flex", flexShrink: 0, alignItems: "baseline", gap: "18px", marginTop: "14px" }}>
          <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "54px", color: COLORI.cool }}>{prov ? `Provincia di ${prov.nome}` : "FVG"}</div>
          <div style={{ display: "flex", fontStyle: "italic", fontSize: "38px", color: COLORI.inkDim }}>{dataEstesa(giorno)}</div>
        </div>
        <div style={{ display: "flex", flexShrink: 0, width: "180px", height: "6px", backgroundColor: COLORI.warm, marginTop: "26px" }} />

        {/* Elenco */}
        <div style={{ display: "flex", flexDirection: "column", marginTop: "30px", gap: "18px" }}>
          {visibili.map((e, i) => (
            <div
              key={`${e.link}-${i}`}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "26px",
                backgroundColor: COLORI.panel,
                border: `2px solid ${COLORI.line}`,
                borderRadius: "18px",
                padding: "18px 26px",
              }}
            >
              {conOra && (
                <div style={{ display: "flex", width: "112px", flexShrink: 0, fontFamily: "Barlow", fontWeight: 700, fontSize: "40px", lineHeight: 1.1, color: e.orario ? COLORI.warm : COLORI.inkFaint }}>
                  {e.orario ? e.orario.replace(".", ":") : "—"}
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "38px", lineHeight: 1.12 }}>{tronca(titoloLeggibile(e.titolo), 70)}</div>
                <div style={{ display: "flex", fontSize: "27px", color: COLORI.inkDim, marginTop: "4px" }}>
                  {tronca([e.luogo, e.categoria].filter(Boolean).join(" · "), 52)}
                </div>
              </div>
            </div>
          ))}
        </div>

        {resto > 0 && (
          <div style={{ display: "flex", fontSize: "32px", color: COLORI.inkDim, marginTop: "22px" }}>
            {`e altri ${resto} ${resto === 1 ? "evento" : "eventi"} su monitor.fvg.it/eventi`}
          </div>
        )}

        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", flexShrink: 0, alignItems: "flex-end", justifyContent: "space-between", borderTop: `2px solid ${COLORI.line}`, paddingTop: "18px" }}>
          <div style={{ display: "flex", fontFamily: "Barlow", fontWeight: 700, fontSize: "38px", color: COLORI.cool }}>monitor.fvg.it</div>
          <div style={{ display: "flex", fontSize: "24px", color: COLORI.inkFaint }}>Fonte: turismoFVG</div>
        </div>
      </div>
    );
  },
};
