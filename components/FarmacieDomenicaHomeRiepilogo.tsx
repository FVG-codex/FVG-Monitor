"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { type SnapshotFarmacie, apertaOggi, adessoEuropeRome, prossimaDomenicaEuropeRome } from "@/lib/farmacie";
import { intlLocale } from "@/lib/intlLocale";

function formattaDataBreve(iso: string, locale: string): string {
  // iso è "YYYY-MM-DD" (data pura, senza ora) — new Date() la interpreta
  // come UTC mezzanotte, corretto per una data senza componente oraria
  // (stessa convenzione di formattaData() in FarmaciePage.tsx).
  const d = new Date(iso);
  return d.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "long", timeZone: "UTC" });
}

// Homepage → riepilogo "Farmacie aperte domenica" (20/12/2026,
// richiesto dall'utente al posto del pannello Voli rimosso — vedi nota
// in page.tsx) — DIVERSO dal pannello "Farmacie di turno" già esistente
// in fondo pagina (FarmacieTurnoHomeRiepilogo.tsx, non toccato): quello
// mostra sempre i dati di OGGI, questo qui promuove la nuova
// sotto-sezione /farmacie-domenica (sempre la prossima domenica).
//
// Stesso identico confronto snapshot/domenica-target di
// FarmacieDomenicaPage... la pagina dedicata (vedi la nota architetturale
// in FarmaciePage.tsx e prossimaDomenicaEuropeRome() in lib/farmacie.ts
// per il perché): il dataset regionale copre solo "oggi + un po' di
// domani", quindi da lunedì a sabato l'elenco della domenica successiva
// non esiste ancora da nessuna parte — qui in forma compatta, stesso
// avviso onesto invece di un numero, mai un dato inventato o preso in
// prestito dalla domenica scorsa.
export function FarmacieDomenicaHomeRiepilogo() {
  const [dati, setDati] = useState<SnapshotFarmacie | null>(null);
  const [stato, setStato] = useState<"loading" | "ready" | "error">("loading");
  const t = useTranslations("home");
  const locale = useLocale();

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
    const id = setInterval(carica, 15 * 60 * 1000); // stesso intervallo di FarmaciePage.tsx
    return () => {
      attivo = false;
      clearInterval(id);
    };
  }, []);

  if (stato === "loading") {
    return <p className="text-ink-faint text-sm font-mono">{t("farmacieDomenica.caricamento")}</p>;
  }
  if (stato === "error" || !dati) {
    return <p className="text-ink-faint text-sm font-mono">{t("farmacieDomenica.nonDisponibili")}</p>;
  }

  const domenicaTarget = prossimaDomenicaEuropeRome(adessoEuropeRome().slice(0, 10));
  const disponibile = dati.data === domenicaTarget;
  const dataFormattata = formattaDataBreve(domenicaTarget, locale);
  const totale = disponibile
    ? Object.values(dati.per_provincia).reduce((acc, p) => acc + (p ? p.farmacie.filter(apertaOggi).length : 0), 0)
    : null;

  return (
    <div>
      {disponibile ? (
        <>
          <p className="font-cond font-bold text-3xl leading-none">{totale}</p>
          <p className="text-ink-faint text-xs font-mono mb-2">{t("farmacieDomenica.sottotitolo", { data: dataFormattata })}</p>
        </>
      ) : (
        <p className="text-ink-dim text-sm mb-2">
          {t("farmacieDomenica.nonAncoraPubblicatoBreve", { data: dataFormattata })}
        </p>
      )}
      <Link href="/farmacie-domenica" className="text-xs font-mono text-cool-ink hover:underline">
        {t("farmacieDomenica.vaiAllaPagina")} →
      </Link>
    </div>
  );
}
