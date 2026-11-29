"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useLocale } from "next-intl";
import { TopHeader } from "@/components/TopHeader";
import { Footer } from "@/components/Footer";
import { Panel } from "@/components/Panel";
import { intlLocale } from "@/lib/intlLocale";
import {
  PUNTI_ACQUA_MARINA,
  PARAMETRI_STANDARD,
  ultimaVisitaFerma,
  type PuntoAcquaMarina,
} from "@/lib/acquemarino";

const AcqueMarinoCostiereMap = dynamic(
  () => import("@/components/AcqueMarinoCostiereMap").then((m) => m.AcqueMarinoCostiereMap),
  { ssr: false, loading: () => <p className="text-ink-faint text-sm font-mono">Caricamento mappa…</p> }
);

function formattaData(iso: string, locale: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric" });
}

// Centro/zoom calcolati dal baricentro dei punti selezionati (invece di
// una tabella fissa per provincia come CENTRO_PROVINCIA in
// ClinichePage.tsx/VeterinariPage.tsx): qui il raggruppamento non è per
// provincia FVG (il dataset copre solo GO/UD + mare aperto, non le 4
// province del resto del sito), quindi non esiste un centro "ufficiale"
// pronto da riusare.
function baricentro(punti: PuntoAcquaMarina[]): [number, number] {
  if (punti.length === 0) return [45.7, 13.3]; // fallback: costa goriziana, centro approssimativo dell'area coperta
  const lat = punti.reduce((s, p) => s + p.lat, 0) / punti.length;
  const lon = punti.reduce((s, p) => s + p.lon, 0) / punti.length;
  return [lat, lon];
}

// Ambiente → Qualità delle acque → Acque marino-costiere e di
// transizione (29/11/2026). Struttura di pagina ricalcata su
// ClinichePage.tsx (ricerca → elenco/mappa), ma con tab per COMUNE
// invece che per provincia (vedi lib/acquemarino.ts per il perché) e
// senza StatoApertoBadge/orari (non è una struttura con orario di
// apertura) — al suo posto, per ciascun punto: data dell'ultima visita
// (con segnalazione se ferma da anni) e gli ultimi valori dei 5
// parametri standard, o un messaggio dedicato se il punto non ne ha
// mai avuto nessuno.
export function AcqueMarinoCostierePage() {
  const [comuneSel, setComuneSel] = useState<string | null>(null);
  const [ricerca, setRicerca] = useState("");
  const t = useTranslations("acqueMarino");
  const tQualitaAcque = useTranslations("qualitaAcque");
  const tChrome = useTranslations("chrome");
  const locale = useLocale();

  const comuni = useMemo(() => {
    const conteggio = new Map<string, number>();
    for (const p of PUNTI_ACQUA_MARINA) conteggio.set(p.comune, (conteggio.get(p.comune) ?? 0) + 1);
    return Array.from(conteggio.entries()).sort((a, b) => a[0].localeCompare(b[0], "it"));
  }, []);

  const elenco = useMemo(() => {
    let lista = PUNTI_ACQUA_MARINA;
    if (comuneSel) lista = lista.filter((p) => p.comune === comuneSel);
    const q = ricerca.trim().toLowerCase();
    if (q) {
      lista = lista.filter(
        (p) =>
          p.corpoIdrico.toLowerCase().includes(q) ||
          p.comune.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q)
      );
    }
    return lista.slice().sort((a, b) => a.corpoIdrico.localeCompare(b.corpoIdrico, "it"));
  }, [comuneSel, ricerca]);

  const centroMappa = useMemo(() => baricentro(elenco), [elenco]);
  const zoomMappa = comuneSel ? 13 : 11;

  return (
    <>
      <TopHeader />
      <div className="isobar" />

      <main id="contenuto-principale" className="max-w-[1180px] mx-auto px-5 py-6">
        <a href="/qualita-acque" className="text-cool-ink text-xs font-mono hover:underline">
          ← {tQualitaAcque("titolo")}
        </a>
        <h1 className="font-cond font-bold text-2xl uppercase tracking-wide mb-1 mt-1">{t("titolo")}</h1>
        <p className="text-ink-faint text-xs font-mono mb-2 max-w-[760px]">{t("descrizione")}</p>
        <p className="text-ink-faint text-[11px] font-mono mb-4 max-w-[760px] italic">{t("disclaimerMetodo")}</p>

        <div className="flex gap-1.5 flex-wrap mb-3">
          <button
            onClick={() => setComuneSel(null)}
            aria-pressed={comuneSel === null}
            className={`px-3 py-1.5 rounded text-xs font-cond font-semibold uppercase tracking-wide transition-colors ${
              comuneSel === null ? "bg-cool text-on-accent" : "border border-line text-ink-dim hover:text-ink"
            }`}
          >
            {tChrome("tuttiIComuni", { count: PUNTI_ACQUA_MARINA.length })}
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

        <label className="block mb-4">
          <span className="sr-only">{t("cercaLabel")}</span>
          <input
            type="search"
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            placeholder={t("cercaPlaceholder")}
            className="w-full max-w-sm px-3 py-1.5 rounded text-sm bg-panel border border-line text-ink placeholder:text-ink-faint focus:outline-none focus:border-cool"
          />
        </label>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-px bg-line border border-line">
          <Panel title={tChrome("elenco", { count: elenco.length })}>
            {elenco.length === 0 ? (
              <p className="text-ink-faint text-sm font-mono">
                {t("nessunPuntoTrovato", {
                  luogo: comuneSel ? tChrome("aComune", { luogo: comuneSel }) : "",
                })}
              </p>
            ) : (
              <div className="max-h-[520px] overflow-y-auto flex flex-col">
                {elenco.map((p, i) => {
                  const ferma = ultimaVisitaFerma(p.ultimaVisitaGenerale);
                  return (
                    <div key={p.id} className={`py-3 ${i > 0 ? "border-t border-line" : ""}`}>
                      <div className="flex items-baseline justify-between gap-2 min-w-0">
                        <span className="text-sm font-semibold truncate">{p.corpoIdrico}</span>
                        <span className="font-mono text-[10px] text-ink-faint uppercase shrink-0">
                          {t(`matrice.${p.matrice}`)}
                        </span>
                      </div>
                      <div className="text-ink-dim text-xs mt-0.5">{p.comune}</div>
                      <div className="font-mono text-[10px] text-ink-faint mt-1">
                        {t("ultimaVisita")} {formattaData(p.ultimaVisitaGenerale, locale)}
                        {ferma && <span className="text-allerta-rossa-ink"> · {t("fermaDaTempo")}</span>}
                      </div>
                      {p.parametri.length === 0 ? (
                        <p className="text-ink-faint text-xs mt-1.5 italic">{t("nessunDatoStandard")}</p>
                      ) : (
                        <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5">
                          {PARAMETRI_STANDARD.map((chiave) => {
                            const v = p.parametri.find((x) => x.chiave === chiave);
                            if (!v) return null;
                            return (
                              <div key={chiave} className="text-xs flex justify-between gap-2">
                                <span className="text-ink-dim">{t(`parametri.${chiave}`)}</span>
                                <span className="font-mono text-ink-faint text-right">
                                  {v.valore} {v.unitaMisura}
                                  <span className="text-ink-faint/70"> ({formattaData(v.data, locale)})</span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel title={tChrome("mappa")}>
            <div
              role="region"
              aria-label={t("mappaAriaLabel", {
                luogo: comuneSel ? tChrome("aComune", { luogo: comuneSel }) : "",
              })}
              style={{ height: 520 }}
              className="rounded overflow-hidden"
            >
              <AcqueMarinoCostiereMap punti={elenco} centro={centroMappa} zoom={zoomMappa} locale={locale} />
            </div>
          </Panel>
        </div>
      </main>

      <Footer />
    </>
  );
}
