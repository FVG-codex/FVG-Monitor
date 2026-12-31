"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { TopHeader } from "@/components/TopHeader";
import { Footer } from "@/components/Footer";
import { Panel } from "@/components/Panel";
import { supabase } from "@/lib/supabase";
import { PROVINCE_LIST, type ProvinciaSlug } from "@/lib/province";
import {
  type SnapshotFarmacie,
  type VoceFarmacia,
  diTurnoOggi,
  diTurnoDomani,
  apertaOggi,
  formattaFascia,
  statoApertura,
  adessoEuropeRome,
  prossimaDomenicaEuropeRome,
  domaniIso,
  conOrariDelGiorno,
} from "@/lib/farmacie";
import { StatoApertoBadge } from "@/components/StatoApertoBadge";
import { intlLocale } from "@/lib/intlLocale";

const FarmacieMap = dynamic(() => import("@/components/FarmacieMap").then((m) => m.FarmacieMap), {
  ssr: false,
  loading: () => <p className="text-ink-faint text-sm font-mono">Caricamento mappa…</p>,
});

function formattaData(iso: string, locale: string): string {
  // iso è "YYYY-MM-DD" (data pura, senza ora) — new Date() la interpreta
  // come UTC mezzanotte, corretto per una data senza componente oraria.
  const d = new Date(iso);
  return d.toLocaleDateString(intlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Un unico componente per tutte e tre le pagine (/farmacie-tutte,
// /farmacie-di-turno, /farmacie-domenica), stessa snapshot Supabase
// filtrata client-side — vedi nota in lib/farmacie.ts. `variante` cambia
// QUALI farmacie compaiono (e, solo per "domenica", SE compaiono già o
// no — vedi sotto) ma non come vengono mostrate: ogni farmacia elenca
// comunque tutte le proprie fasce di oggi (normali + turno), etichettate.
//
// "domenica" (20/12/2026, richiesto dall'utente): a differenza delle
// altre due varianti, qui il dato richiesto potrebbe non esistere ancora
// — il dataset regionale copre solo "oggi + un po' di domani" (vedi nota
// in prossimaDomenicaEuropeRome(), lib/farmacie.ts), quindi da lunedì a
// venerdì (e per buona parte del sabato) l'elenco della domenica
// successiva non è pubblicato da nessuna parte, nemmeno sui sistemi
// della Regione. Niente dati inventati o "presi in prestito" dalla
// domenica scorsa (la rotazione cambia di settimana in settimana): si
// confronta la data della snapshot (quando l'ingestione ha girato
// l'ultima volta) con la prossima domenica attesa, e se non coincidono
// si mostra un avviso onesto invece dell'elenco. Appena la Regione
// pubblica il dato reale (la sera prima o la notte stessa, osservato
// empiricamente), la snapshot normale si aggiorna come sempre ogni 15
// minuti e l'elenco compare da solo, senza bisogno di altri interventi.
export type VarianteFarmacie = "tutte" | "turno" | "domenica";

// "Oggi"/"Domani" (31/12/2026, richiesto dall'utente): solo per
// variante "turno" — le altre due varianti non hanno un selettore
// giorno, `giorno` resta sempre "oggi" per loro. Vedi la nota su
// orariDomani in lib/farmacie.ts per i limiti di completezza del dato
// "domani" (scarso per buona parte della giornata, si completa da
// solo) — comunicati in UI sotto, non nascosti.
type Giorno = "oggi" | "domani";

function passaFiltro(variante: VarianteFarmacie, giorno: Giorno, f: VoceFarmacia): boolean {
  if (variante === "turno") return giorno === "domani" ? diTurnoDomani(f) : diTurnoOggi(f);
  if (variante === "domenica") return apertaOggi(f);
  return true;
}

export function FarmaciePage({ variante }: { variante: VarianteFarmacie }) {
  const [dati, setDati] = useState<SnapshotFarmacie | null>(null);
  const [stato, setStato] = useState<"loading" | "ready" | "error">("loading");
  const [tab, setTab] = useState<ProvinciaSlug>("trieste");
  // Comune selezionato dentro la provincia corrente — `null` = "Tutti i
  // comuni" (26/08/2026, richiesto dall'utente: un secondo livello di
  // tastini, stessa grafica di quelli provincia, per filtrare per
  // comune dopo aver scelto la provincia). Resettato ad ogni cambio
  // provincia — vedi selezionaProvincia() sotto — perché l'elenco comuni
  // è specifico della provincia.
  const [comuneSel, setComuneSel] = useState<string | null>(null);
  const [ricerca, setRicerca] = useState("");
  // Solo per variante "turno" (vedi tipo Giorno sopra) — default "oggi".
  const [giorno, setGiorno] = useState<Giorno>("oggi");
  const t = useTranslations("farmacie");
  const tChrome = useTranslations("chrome");
  const locale = useLocale();

  function selezionaProvincia(p: ProvinciaSlug) {
    setTab(p);
    setComuneSel(null);
  }
  // "Aperta ora"/"Chiusa ora" (26/08/2026): calcolato lato client, non
  // dalla snapshot (che si aggiorna ogni 15 min ma contiene solo gli
  // orari, non uno stato aperto/chiuso). Aggiornato ogni 30 secondi,
  // indipendente dal polling dati sopra — vedi statoApertura() in
  // lib/farmacie.ts per il perché del fuso Europe/Rome esplicito.
  const [adesso, setAdesso] = useState(() => adessoEuropeRome());

  useEffect(() => {
    let attivo = true;
    async function carica() {
      const { data, error } = await supabase.from("snapshots").select("data").eq("id", "farmacie").single();
      if (!attivo) return;
      if (error || !data) {
        setStato("error");
        return;
      }
      setDati(data.data as SnapshotFarmacie);
      setStato("ready");
    }
    carica();
    const id = setInterval(carica, 15 * 60 * 1000);
    return () => {
      attivo = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setAdesso(adessoEuropeRome()), 30 * 1000);
    return () => clearInterval(id);
  }, []);

  // Solo per variante "domenica": quale domenica stiamo cercando (oggi
  // stessa se oggi è già domenica) e se la snapshot ha già quella data —
  // vedi nota architetturale sopra e in lib/farmacie.ts.
  const domenicaTarget = useMemo(() => prossimaDomenicaEuropeRome(adesso.slice(0, 10)), [adesso]);
  const domenicaDisponibile = variante !== "domenica" || dati?.data === domenicaTarget;

  const provincia = dati?.per_provincia[tab];
  const tutteLaProvincia = provincia?.farmacie ?? [];

  // Farmacie della provincia corrente, filtrate solo per variante (non
  // ancora per comune/ricerca) — è la base sia dell'elenco comuni sotto
  // sia del filtro finale, e il suo conteggio è quello mostrato da
  // "Tutti i comuni".
  const baseProvincia = useMemo(
    () => tutteLaProvincia.filter((f) => passaFiltro(variante, giorno, f)),
    [tutteLaProvincia, variante, giorno]
  );

  // Comuni presenti nella provincia corrente, con conteggio, in ordine
  // alfabetico — calcolato su baseProvincia (non su farmacie già
  // filtrate da ricerca/comune) così i tastini restano stabili mentre si
  // digita nella ricerca, stesso principio dei conteggi provincia sopra.
  const comuni = useMemo(() => {
    const conteggio = new Map<string, number>();
    for (const f of baseProvincia) {
      const c = f.comune ?? "Comune non specificato";
      conteggio.set(c, (conteggio.get(c) ?? 0) + 1);
    }
    return Array.from(conteggio.entries()).sort((a, b) => a[0].localeCompare(b[0], "it"));
  }, [baseProvincia]);

  const farmacie = useMemo(() => {
    let lista = baseProvincia;
    if (comuneSel) lista = lista.filter((f) => (f.comune ?? "Comune non specificato") === comuneSel);
    const q = ricerca.trim().toLowerCase();
    if (q) lista = lista.filter((f) => f.nome.toLowerCase().includes(q) || (f.comune ?? "").toLowerCase().includes(q));
    return lista;
  }, [baseProvincia, comuneSel, ricerca]);

  // Farmacie pronte per la visualizzazione (elenco + mappa): per
  // variante "turno" con giorno "domani", le fasce mostrate sono quelle
  // di domani (orariDomani), non quelle di oggi — vedi conOrariDelGiorno()
  // in lib/farmacie.ts, che riusa lo stesso campo `orariOggi` letto da
  // tutto il resto del rendering (nessuna duplicazione di UI per i due
  // giorni).
  const farmacieVisualizzate = useMemo(
    () => conOrariDelGiorno(farmacie, variante === "turno" ? giorno : "oggi"),
    [farmacie, variante, giorno]
  );

  // Conteggio per i tab provincia: coerente col filtro di variante (e,
  // per "turno", col giorno selezionato), non il totale grezzo della
  // snapshot (altrimenti "Trieste (94)" nella pagina Turno mostrerebbe
  // il totale di TUTTE le farmacie di Trieste, non solo quelle di
  // turno).
  function conteggioProvincia(p: ProvinciaSlug): number {
    const lista = dati?.per_provincia[p]?.farmacie ?? [];
    return lista.filter((f) => passaFiltro(variante, giorno, f)).length;
  }

  const nomeProvincia = PROVINCE_LIST.find((p) => p.slug === tab)?.nome ?? tab;
  const centroProvincia: Record<ProvinciaSlug, [number, number]> = {
    trieste: [45.65, 13.78],
    udine: [46.06, 13.24],
    gorizia: [45.94, 13.62],
    pordenone: [45.96, 12.66],
  };

  const titolo = variante === "turno" ? t("titoloTurno") : variante === "domenica" ? t("titoloDomenica") : t("titoloTutte");
  const descrizione =
    variante === "turno"
      ? giorno === "domani"
        ? t("descrizioneTurnoDomani")
        : t("descrizioneTurno")
      : variante === "domenica"
        ? t("descrizioneDomenica")
        : t("descrizioneTutte");
  // Per "domenica" il paragrafo base usa la data della DOMENICA mostrata
  // (domenicaTarget), non quella della snapshot (`dati.data`) — le due
  // coincidono quando il dato è disponibile, ma quando non lo è ancora
  // vogliamo comunque mostrare la domenica corretta nel testo, non la
  // data di oggi. Per "turno" con giorno "domani", analogamente, si
  // mostra la data di domani (calcolata da domaniIso()), non quella
  // della snapshot.
  const dataParagrafo =
    variante === "domenica"
      ? domenicaTarget
      : variante === "turno" && giorno === "domani" && dati?.data
        ? domaniIso(dati.data)
        : dati?.data;

  return (
    <>
      <TopHeader />
      <div className="isobar" />

      <main id="contenuto-principale" className="max-w-[1180px] mx-auto px-5 py-6">
        <h1 className="font-cond font-bold text-2xl uppercase tracking-wide mb-1">{titolo}</h1>
        <p className="text-ink-faint text-xs font-mono mb-4">
          {t("paragrafoBase", {
            descrizione,
            data: dataParagrafo ? ` — ${formattaData(dataParagrafo, locale)}` : "",
          })}
          {variante === "turno"
            ? giorno === "domani"
              ? t("noteTurnoDomani")
              : t("noteTurno")
            : variante === "domenica"
              ? t("noteDomenica")
              : t("noteTutte")}
        </p>

        {stato === "loading" && <p className="text-ink-faint text-sm font-mono">{t("caricamentoFarmacie")}</p>}
        {stato === "error" && <p className="text-ink-faint text-sm font-mono">{t("nonDisponibili")}</p>}

        {/* Variante "domenica", dato non ancora pubblicato dalla Regione
            (vedi nota architetturale sopra): nessun tastino/mappa/elenco,
            solo l'avviso onesto con la data corretta della domenica
            attesa — niente dati inventati o presi dalla domenica scorsa. */}
        {stato === "ready" && dati && !domenicaDisponibile && (
          <p className="text-ink-faint text-sm font-mono max-w-prose">
            {t("nonAncoraPubblicato", { data: formattaData(domenicaTarget, locale) })}
          </p>
        )}

        {stato === "ready" && dati && domenicaDisponibile && (
          <>
            {/* Selettore Oggi/Domani (31/12/2026) — solo variante
                "turno". L'avviso che segue è SEMPRE visibile quando è
                selezionato "Domani" (non solo a elenco vuoto): il dato
                di domani si completa in modo progressivo nel corso
                della giornata, quindi anche un elenco non vuoto
                potrebbe non essere ancora completo — vedi nota su
                orariDomani in lib/farmacie.ts. */}
            {variante === "turno" && (
              <div className="flex gap-1.5 flex-wrap mb-3">
                <button
                  onClick={() => setGiorno("oggi")}
                  aria-pressed={giorno === "oggi"}
                  className={`px-3 py-1.5 rounded text-xs font-cond font-semibold uppercase tracking-wide transition-colors ${
                    giorno === "oggi" ? "bg-cool text-on-accent" : "border border-line text-ink-dim hover:text-ink"
                  }`}
                >
                  {t("oggi")}
                </button>
                <button
                  onClick={() => setGiorno("domani")}
                  aria-pressed={giorno === "domani"}
                  className={`px-3 py-1.5 rounded text-xs font-cond font-semibold uppercase tracking-wide transition-colors ${
                    giorno === "domani" ? "bg-cool text-on-accent" : "border border-line text-ink-dim hover:text-ink"
                  }`}
                >
                  {t("domani")}
                </button>
              </div>
            )}
            {variante === "turno" && giorno === "domani" && (
              <p className="text-ink-faint text-xs font-mono mb-3 max-w-prose">{t("notaDomani")}</p>
            )}

            <div className="flex gap-1.5 flex-wrap mb-3">
              {PROVINCE_LIST.map((p) => (
                <button
                  key={p.slug}
                  onClick={() => selezionaProvincia(p.slug)}
                  aria-pressed={tab === p.slug}
                  className={`px-3 py-1.5 rounded text-xs font-cond font-semibold uppercase tracking-wide transition-colors ${
                    tab === p.slug ? "bg-cool text-on-accent" : "border border-line text-ink-dim hover:text-ink"
                  }`}
                >
                  {p.nome} ({conteggioProvincia(p.slug)})
                </button>
              ))}
            </div>

            {comuni.length > 0 && (
              <div className="flex gap-1.5 flex-wrap mb-3">
                <button
                  onClick={() => setComuneSel(null)}
                  aria-pressed={comuneSel === null}
                  className={`px-3 py-1.5 rounded text-xs font-cond font-semibold uppercase tracking-wide transition-colors ${
                    comuneSel === null ? "bg-cool text-on-accent" : "border border-line text-ink-dim hover:text-ink"
                  }`}
                >
                  {tChrome("tuttiIComuni", { count: baseProvincia.length })}
                </button>
                {comuni.map(([c, n]) => (
                  <button
                    key={c}
                    onClick={() => setComuneSel(c)}
                    aria-pressed={comuneSel === c}
                    className={`px-3 py-1.5 rounded text-xs font-cond font-semibold uppercase tracking-wide transition-colors ${
                      comuneSel === c ? "bg-cool text-on-accent" : "border border-line text-ink-dim hover:text-ink"
                    }`}
                  >
                    {c} ({n})
                  </button>
                ))}
              </div>
            )}

            <label className="block mb-4">
              <span className="sr-only">{tChrome("cercaNomeComuneLabel")}</span>
              <input
                type="search"
                value={ricerca}
                onChange={(e) => setRicerca(e.target.value)}
                placeholder={tChrome("cercaNomeComunePlaceholder")}
                className="w-full max-w-sm px-3 py-1.5 rounded text-sm bg-panel border border-line text-ink placeholder:text-ink-faint focus:outline-none focus:border-cool"
              />
            </label>

            {/* Elenco prima della Mappa (27/08/2026, richiesto dall'utente):
                su schermi stretti (grid-cols-1) l'ordine nel markup è
                anche l'ordine visivo verticale — con la mappa prima, il
                suo riquadro si trovava subito sotto il menù ad amburger
                e lo copriva quando aperto (vedi anche il fix di
                contenimento z-index Leaflet in app/globals.css, causa
                principale del problema — questo scambio è comunque
                un miglioramento a sé, l'elenco testuale è il contenuto
                più immediato). Su schermi larghi (lg:grid-cols-2)
                l'unico effetto è Elenco a sinistra, Mappa a destra. */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-px bg-line border border-line">
              <Panel title={tChrome("elenco", { count: farmacie.length })}>
                {farmacie.length === 0 ? (
                  <p className="text-ink-faint text-sm font-mono">
                    {(() => {
                      const luogo = comuneSel
                        ? tChrome("aComune", { luogo: comuneSel })
                        : tChrome("inProvinciaDi", { provincia: nomeProvincia });
                      if (variante === "turno") {
                        return giorno === "domani" ? t("nessunaDiTurnoDomani", { luogo }) : t("nessunaDiTurno", { luogo });
                      }
                      if (variante === "domenica") return t("nessunaDomenica", { luogo });
                      return t("nessunaTrovata", { luogo });
                    })()}
                  </p>
                ) : (
                  <div className="max-h-[460px] overflow-y-auto flex flex-col">
                    {farmacieVisualizzate.map((f, i) => (
                      <div key={`${f.nome}-${i}`} className={`py-3 ${i > 0 ? "border-t border-line" : ""}`}>
                        <div className="flex items-baseline justify-between gap-2 min-w-0">
                          <span className="text-sm font-semibold truncate">{f.nome}</span>
                          <StatoApertoBadge stato={statoApertura(f, adesso)} />
                        </div>
                        <div className="text-ink-dim text-xs mt-0.5">
                          {f.indirizzo}
                          {f.indirizzo && f.comune ? ", " : ""}
                          {f.comune}
                        </div>
                        {f.telefono && (
                          <div className="text-ink-faint text-xs mt-0.5">
                            {tChrome("telEtichetta", { telefono: f.telefono })}
                          </div>
                        )}
                        <div className="font-mono text-[10px] text-ink-dim mt-1">
                          {f.orariOggi.length === 0 ? (
                            <div>{t("orarioNonDisponibile")}</div>
                          ) : (
                            f.orariOggi.map((o, oi) => <div key={oi}>{formattaFascia(o)}</div>)
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>

              <Panel title={tChrome("mappa")}>
                <div
                  role="region"
                  aria-label={t("mappaAriaLabel", {
                    luogo: comuneSel
                      ? tChrome("aComune", { luogo: comuneSel })
                      : tChrome("inProvinciaDi", { provincia: nomeProvincia }),
                  })}
                  style={{ height: 460 }}
                  className="rounded overflow-hidden"
                >
                  <FarmacieMap farmacie={farmacieVisualizzate} centro={centroProvincia[tab]} adesso={adesso} />
                </div>
              </Panel>
            </div>
          </>
        )}
      </main>

      <Footer />
    </>
  );
}
