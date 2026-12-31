import { getTranslations } from "next-intl/server";
import { TopHeader } from "@/components/TopHeader";
import { Footer } from "@/components/Footer";
import { Panel } from "@/components/Panel";
import { EconomiaDisoccupazionePanel } from "@/components/EconomiaDisoccupazionePanel";
import { EconomiaOccupazionePanel } from "@/components/EconomiaOccupazionePanel";
import { EconomiaPrezziPanel } from "@/components/EconomiaPrezziPanel";

// Sezione "Economia" — prima consegna 10/09/2026. Nasce da una
// ricognizione richiesta dall'utente sulla categoria "Economia e
// Finanze" del portale open data regionale (esclusa: quasi solo bilanci
// comunali) e un approfondimento su ISTAT/Unioncamere/Camere di
// Commercio: solo l'API SDMX di ISTAT ha prodotto un dato utilizzabile
// e verificato con dati reali (vedi commento su ingestEconomiaDisoccupazione()
// in scripts/ingest-light.mjs).
//
// 31/12/2026 — aggiunti Occupazione (trimestrale, stessa famiglia API
// della disoccupazione) e Prezzi al consumo/inflazione (mensile, prima
// fonte non trimestrale di questa sezione): vedi ingestEconomiaOccupazione()
// e ingestEconomiaPrezzi() in scripts/ingest-light.mjs. Restano candidati
// futuri non ancora verificati: PIL regionale (solo annuale, con 1-2
// anni di ritardo — ISTAT "Conti economici territoriali") e commercio
// estero regionale (trimestrale, export/import per settore e paese).
export async function EconomiaPage() {
  const t = await getTranslations("economia");
  const tNav = await getTranslations("nav");
  return (
    <>
      <TopHeader />
      <div className="isobar" />

      <main id="contenuto-principale" className="max-w-[1180px] mx-auto px-5 py-6">
        <h1 className="font-cond font-bold text-2xl uppercase tracking-wide mb-1">{tNav("economia")}</h1>
        <p className="text-ink-faint text-xs font-mono mb-6">{t("descrizione")}</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-line border border-line">
          <Panel title={t("disoccupazione")} linkLabel={t("istatLink")} linkHref="https://esploradati.istat.it/">
            <EconomiaDisoccupazionePanel />
          </Panel>
          <Panel title={t("occupazione")} linkLabel={t("istatLink")} linkHref="https://esploradati.istat.it/">
            <EconomiaOccupazionePanel />
          </Panel>
          <Panel title={t("prezzi")} linkLabel={t("istatLink")} linkHref="https://esploradati.istat.it/">
            <EconomiaPrezziPanel />
          </Panel>
        </div>
      </main>

      <Footer />
    </>
  );
}
