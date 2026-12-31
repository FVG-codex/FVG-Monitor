"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import { intlLocale } from "@/lib/intlLocale";

type Trimestre = { periodo: string; valore: number };
type EconomiaOccupazioneData = { trimestri: Trimestre[]; fonte: string; aggiornato_al: string };

function formattaPercentuale(v: number, locale: string): string {
  return v.toLocaleString(intlLocale(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
}

// Pannello "Occupazione FVG" (31/12/2026) — stesso schema del pannello
// Disoccupazione (vedi EconomiaDisoccupazionePanel.tsx), dato ISTAT
// trimestrale "sorella" (dataflow SDMX 150_915, area ITD4), vedi
// ingestEconomiaOccupazione() in scripts/ingest-light.mjs per la query
// e la verifica fatta contro un campione reale della risposta.
//
// Unica differenza di rilievo rispetto al pannello Disoccupazione: qui
// un valore che SALE è una buona notizia (più occupazione), quindi i
// colori della freccia di variazione sono invertiti rispetto a quel
// pannello (▲ verde, ▼ rosso — lì è il contrario).
export function EconomiaOccupazionePanel() {
  const [dati, setDati] = useState<EconomiaOccupazioneData | null>(null);
  const [stato, setStato] = useState<"loading" | "ready" | "error">("loading");
  const t = useTranslations("economia");
  const tChrome = useTranslations("chrome");
  const locale = useLocale();

  function etichettaTrimestre(periodo: string): string {
    const [anno, trim] = periodo.split("-Q");
    return t("etichettaTrimestre", { trim, anno });
  }

  useEffect(() => {
    let attivo = true;
    async function carica() {
      const { data, error } = await supabase
        .from("snapshots")
        .select("data")
        .eq("id", "economia:occupazione-fvg")
        .single();
      if (!attivo) return;
      if (error || !data) {
        setStato("error");
        return;
      }
      setDati(data.data as EconomiaOccupazioneData);
      setStato("ready");
    }
    carica();
    const id = setInterval(carica, 15 * 60 * 1000);
    return () => {
      attivo = false;
      clearInterval(id);
    };
  }, []);

  if (stato === "loading") {
    return <p className="text-ink-faint text-sm font-mono">{tChrome("caricamento")}</p>;
  }
  if (stato === "error" || !dati || dati.trimestri.length === 0) {
    return <p className="text-ink-faint text-sm font-mono">{tChrome("datiNonDisponibili")}</p>;
  }

  const trimestri = dati.trimestri;
  const ultimo = trimestri[trimestri.length - 1];
  const precedente = trimestri.length > 1 ? trimestri[trimestri.length - 2] : null;
  const delta = precedente ? ultimo.valore - precedente.valore : null;

  const storico = trimestri.slice(-8).reverse();
  const massimo = Math.max(...storico.map((trim) => trim.valore));

  return (
    <div>
      <div className="flex items-baseline gap-3 mb-1">
        <span className="font-cond font-bold text-4xl">{formattaPercentuale(ultimo.valore, locale)}</span>
        {delta !== null && (
          <span
            className={`font-mono text-xs ${
              delta > 0 ? "text-allerta-verde-ink" : delta < 0 ? "text-allerta-rossa-ink" : "text-ink-faint"
            }`}
          >
            {delta > 0 ? "▲" : delta < 0 ? "▼" : "="}{" "}
            {Math.abs(delta).toLocaleString(intlLocale(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}{" "}
            {t("puntiTrimestrePrecedente")}
          </span>
        )}
      </div>
      <p className="text-ink-faint text-xs font-mono mb-4">
        {t("tassoOccupazioneSottotitolo", { trimestre: etichettaTrimestre(ultimo.periodo) })}
      </p>

      <p className="font-cond font-semibold text-[11px] tracking-[0.09em] uppercase text-ink-dim mb-2">
        {t("ultimiTrimestri")}
      </p>
      <div>
        {storico.map((trim, i) => (
          <div key={trim.periodo} className={`flex items-center gap-2 py-1.5 ${i > 0 ? "border-t border-line" : ""}`}>
            <span className="font-mono text-[11px] text-ink-faint w-24 flex-shrink-0">
              {etichettaTrimestre(trim.periodo)}
            </span>
            <div className="flex-1 bg-panel-alt rounded-sm h-2 overflow-hidden">
              <div
                className="h-full bg-cool"
                style={{ width: `${massimo > 0 ? (trim.valore / massimo) * 100 : 0}%` }}
              />
            </div>
            <span className="font-mono text-xs w-12 text-right flex-shrink-0">{formattaPercentuale(trim.valore, locale)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
