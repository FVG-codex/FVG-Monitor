"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import { intlLocale } from "@/lib/intlLocale";

type Mese = { periodo: string; indice: number | null; variazioneAnnua: number | null };
type EconomiaPrezziData = { mesi: Mese[]; fonte: string; aggiornato_al: string };

function formattaVariazione(v: number, locale: string): string {
  return v.toLocaleString(intlLocale(locale), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }) + "%";
}

function etichettaMese(periodo: string, locale: string): string {
  const [anno, mese] = periodo.split("-").map(Number);
  return new Date(Date.UTC(anno, mese - 1, 1)).toLocaleDateString(intlLocale(locale), {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Pannello "Prezzi al consumo FVG" (31/12/2026) — terzo indicatore della
// sezione Economia, l'unico mensile (gli altri due, Disoccupazione e
// Occupazione, sono trimestrali): dataflow ISTAT SDMX
// 167_745_DF_DCSP_NIC1B2025_1 (NIC, base 2025=100), area ITD4. Vedi
// ingestEconomiaPrezzi() in scripts/ingest-light.mjs per la query e la
// verifica fatta contro un campione reale della risposta.
//
// Mostriamo la variazione tendenziale annua (stesso mese dell'anno
// precedente) come valore principale — è il numero che la stampa
// chiama "inflazione", più leggibile di un indice puro (2025=100) per
// chi non segue questi dati abitualmente. A differenza di
// disoccupazione/occupazione, qui la freccia di variazione (mese su
// mese) resta neutra (nessun verde/rosso): un'inflazione che accelera
// o rallenta non è un "bene"/"male" netto come un tasso di
// disoccupazione che sale o scende, quindi non diamo un giudizio di
// colore.
export function EconomiaPrezziPanel() {
  const [dati, setDati] = useState<EconomiaPrezziData | null>(null);
  const [stato, setStato] = useState<"loading" | "ready" | "error">("loading");
  const t = useTranslations("economia");
  const tChrome = useTranslations("chrome");
  const locale = useLocale();

  useEffect(() => {
    let attivo = true;
    async function carica() {
      const { data, error } = await supabase
        .from("snapshots")
        .select("data")
        .eq("id", "economia:prezzi-fvg")
        .single();
      if (!attivo) return;
      if (error || !data) {
        setStato("error");
        return;
      }
      setDati(data.data as EconomiaPrezziData);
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
  const mesiConVariazione = dati?.mesi.filter((m) => m.variazioneAnnua !== null) ?? [];
  if (stato === "error" || !dati || mesiConVariazione.length === 0) {
    return <p className="text-ink-faint text-sm font-mono">{tChrome("datiNonDisponibili")}</p>;
  }

  const ultimo = mesiConVariazione[mesiConVariazione.length - 1];
  const precedente = mesiConVariazione.length > 1 ? mesiConVariazione[mesiConVariazione.length - 2] : null;
  const delta = precedente && ultimo.variazioneAnnua !== null && precedente.variazioneAnnua !== null
    ? ultimo.variazioneAnnua - precedente.variazioneAnnua
    : null;

  const storico = mesiConVariazione.slice(-8).reverse();
  const massimo = Math.max(...storico.map((m) => Math.abs(m.variazioneAnnua ?? 0)), 0.1);

  return (
    <div>
      <div className="flex items-baseline gap-3 mb-1">
        <span className="font-cond font-bold text-4xl">{formattaVariazione(ultimo.variazioneAnnua as number, locale)}</span>
        {delta !== null && (
          <span className="font-mono text-xs text-ink-faint">
            {delta > 0 ? "▲" : delta < 0 ? "▼" : "="}{" "}
            {Math.abs(delta).toLocaleString(intlLocale(locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}{" "}
            {t("puntiMesePrecedente")}
          </span>
        )}
      </div>
      <p className="text-ink-faint text-xs font-mono mb-4">
        {t("prezziSottotitolo", { mese: etichettaMese(ultimo.periodo, locale) })}
      </p>

      <p className="font-cond font-semibold text-[11px] tracking-[0.09em] uppercase text-ink-dim mb-2">
        {t("ultimiMesi")}
      </p>
      <div>
        {storico.map((m, i) => (
          <div key={m.periodo} className={`flex items-center gap-2 py-1.5 ${i > 0 ? "border-t border-line" : ""}`}>
            <span className="font-mono text-[11px] text-ink-faint w-24 flex-shrink-0">
              {etichettaMese(m.periodo, locale)}
            </span>
            <div className="flex-1 bg-panel-alt rounded-sm h-2 overflow-hidden">
              <div
                className="h-full bg-cool"
                style={{ width: `${massimo > 0 ? (Math.abs(m.variazioneAnnua ?? 0) / massimo) * 100 : 0}%` }}
              />
            </div>
            <span className="font-mono text-xs w-12 text-right flex-shrink-0">
              {m.variazioneAnnua !== null ? formattaVariazione(m.variazioneAnnua, locale) : "—"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
