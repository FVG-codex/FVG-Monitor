"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import {
  valutaFreschezza,
  applicaEccezioneSciRisultati,
  SOGLIA_NUMERO_OBSOLETE_PER_AVVISO_SITO,
  type RigaSnapshot,
} from "@/lib/freschezza";

// Avviso pubblico di "dati non aggiornati" (02/01/2027) — v. commento
// esteso in lib/freschezza.ts (SOGLIA_NUMERO_OBSOLETE_PER_AVVISO_SITO)
// per il motivo della soglia e dell'origine di questa richiesta.
//
// Deliberatamente un componente a parte da AlertBannerLive (non una
// variante dello stesso componente): quello riguarda le allerte meteo
// della Protezione Civile, con livelli di gravità e colori propri
// (giallo/arancione/rosso) — mescolarli avrebbe reso ambiguo il colore
// del banner ("è un'allerta meteo o un problema del sito?"). Qui non
// esiste un "livello": o il numero di fonti obsolete supera la soglia,
// o il banner non compare affatto — niente bisogno di varianti.
//
// Stessa query pubblica (client anon, RLS già permette SELECT su
// `snapshots`) e stessa logica di valutazione usate da
// components/AdminDatiPage.tsx, per restare coerenti con quella pagina
// interna — compresa l'eccezione per "sci:risultati"
// (applicaEccezioneSciRisultati), altrimenti la bassa stagione sciistica
// da sola potrebbe far scattare il banner a torto.
//
// Nessun dettaglio tecnico mostrato qui (niente elenco di id/moduli):
// il pubblico del sito non ha bisogno di sapere QUALI fonti sono ferme,
// solo che alcuni dati potrebbero non essere aggiornati — l'elenco
// completo resta riservato a /admin/dati e all'email di avviso.
export function AvvisoDatiObsoleti() {
  const [numeroObsolete, setNumeroObsolete] = useState(0);
  const t = useTranslations("avvisoDati");

  useEffect(() => {
    let attivo = true;
    async function carica() {
      const { data, error } = await supabase.from("snapshots").select("id, module, zone, updated_at");
      if (!attivo || error || !data) return;
      const fonti = await applicaEccezioneSciRisultati(supabase, valutaFreschezza(data as RigaSnapshot[]));
      if (!attivo) return;
      setNumeroObsolete(fonti.filter((f) => f.obsoleta).length);
    }
    carica();
    // Stesso intervallo di ricontrollo di AlertBannerLive (10 minuti):
    // non serve un segnale in tempo reale, il banner serve solo a non
    // far sembrare il sito "rotto" durante un guasto già in corso da
    // ore — un ritardo di qualche minuto nel comparire/sparire non ha
    // conseguenze pratiche.
    const id = setInterval(carica, 10 * 60 * 1000);
    return () => {
      attivo = false;
      clearInterval(id);
    };
  }, []);

  if (numeroObsolete < SOGLIA_NUMERO_OBSOLETE_PER_AVVISO_SITO) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 font-cond text-[15px] border-b border-line">
      <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wide flex-shrink-0 bg-amber-700/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-400">
        {t("badgeLabel")}
      </span>
      <span className="text-ink-dim min-w-0">{t("messaggio")}</span>
    </div>
  );
}
