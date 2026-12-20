"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { type SnapshotGuardieMediche } from "@/lib/guardiemediche";

// Homepage → riepilogo Guardie Mediche (20/12/2026, richiesto
// dall'utente al posto del pannello Voli rimosso: stesso ambito "serve
// aiuto ora" delle Farmacie, per completare la riga lasciata libera —
// vedi nota in page.tsx). Stesso pattern compatto di
// BlsdHomeRiepilogo.tsx: solo un conteggio + link alla pagina dedicata
// /guardie-mediche, niente elenco/mappa qui.
//
// A differenza di Farmacie (dove l'orario cambia ogni giorno), qui
// orario e telefono sono UNICI per tutta la regione e non cambiano mai
// (vedi nota in lib/guardiemediche.ts, verificato su tutti i 35 record
// della fonte) — mostrare il telefono 116117 qui è più utile di un
// secondo conteggio, è l'azione immediata per chi apre questo pannello.
export function GuardieMedicheHomeRiepilogo() {
  const [dati, setDati] = useState<SnapshotGuardieMediche | null>(null);
  const [stato, setStato] = useState<"loading" | "ready" | "error">("loading");
  const t = useTranslations("home");
  const tChrome = useTranslations("chrome");

  useEffect(() => {
    let attivo = true;
    async function carica() {
      const { data, error } = await supabase.from("snapshots").select("data").eq("id", "guardiemediche").single();
      if (!attivo) return;
      if (error || !data) {
        setStato("error");
        return;
      }
      setDati(data.data as SnapshotGuardieMediche);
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
    return <p className="text-ink-faint text-sm font-mono">{t("guardieMediche.caricamento")}</p>;
  }
  if (stato === "error" || !dati) {
    return <p className="text-ink-faint text-sm font-mono">{t("guardieMediche.nonDisponibili")}</p>;
  }

  const totale = Object.values(dati.per_provincia).reduce((acc, p) => acc + (p?.totale ?? 0), 0);

  return (
    <div>
      <p className="font-cond font-bold text-3xl leading-none">{totale}</p>
      <p className="text-ink-faint text-xs font-mono mb-2">{t("guardieMediche.sottotitolo")}</p>
      {dati.orari.telefono && (
        <p className="font-cond font-bold text-lg text-cool-ink mb-2">
          {tChrome("telEtichetta", { telefono: dati.orari.telefono })}
        </p>
      )}
      <Link href="/guardie-mediche" className="text-xs font-mono text-cool-ink hover:underline">
        {t("guardieMediche.vaiAllaPagina")} →
      </Link>
    </div>
  );
}
