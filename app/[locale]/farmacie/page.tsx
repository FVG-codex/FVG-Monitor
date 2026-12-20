import Link from "next/link";
import { TopHeader } from "@/components/TopHeader";
import { Footer } from "@/components/Footer";

import { metadataPagina } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return metadataPagina({ pathname: "/farmacie", locale });
}

// Stesso pattern hub di app/sport/page.tsx e app/strutture-ricettive/page.tsx
// (26/08/2026, richiesto dall'utente): card statiche, nessun fetch dati
// qui — le due pagine figlie leggono la stessa snapshot Supabase
// "farmacie" filtrandola in modo diverso, vedi lib/farmacie.ts.
const SEZIONI = [
  {
    nome: "Tutte le farmacie",
    href: "/farmacie-tutte",
    descrizione: "Elenco completo con orari di oggi e contatti",
    icona: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="8" y="8" width="32" height="32" rx="3" />
        <path d="M24 16v16M16 24h16" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    nome: "Farmacie di turno",
    href: "/farmacie-di-turno",
    descrizione: "Solo le farmacie con apertura straordinaria oggi",
    icona: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="24" cy="24" r="17" />
        <path d="M24 14v10l7 5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  // Aggiunta il 20/12/2026, richiesta dall'utente: a differenza delle
  // due sopra, qui l'elenco mostrato è SEMPRE quello della prossima
  // domenica (oggi compresa se oggi è già domenica), non di oggi —
  // vedi la nota architetturale in FarmaciePage.tsx per il perché
  // dell'avviso "non ancora pubblicato" nei giorni in cui quel dato non
  // esiste ancora presso la Regione.
  {
    nome: "Farmacie aperte domenica",
    href: "/farmacie-domenica",
    descrizione: "Chi è aperto la prossima domenica, aggiornato ogni settimana",
    icona: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="8" y="10" width="32" height="28" rx="3" />
        <path d="M8 18h32M16 6v8M32 6v8" strokeLinecap="round" />
        <circle cx="24" cy="28" r="4" />
      </svg>
    ),
  },
];

export default function FarmacieHubPage() {
  return (
    <>
      <TopHeader />
      <div className="isobar" />

      <main id="contenuto-principale" className="max-w-[1180px] mx-auto px-5 py-6">
        <a href="/sanita" className="text-cool-ink text-xs font-mono hover:underline">
          ← Sanità
        </a>
        <h1 className="font-cond font-bold text-2xl uppercase tracking-wide mb-1 mt-1">Farmacie</h1>
        <p className="text-ink-faint text-xs font-mono mb-6">
          Farmacie del Friuli Venezia Giulia — fonte: Regione Autonoma FVG (dati.friuliveneziagiulia.it)
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {SEZIONI.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="border border-line rounded p-5 bg-panel hover:border-cool transition-colors flex flex-col gap-3"
            >
              <span className="text-cool-ink">{s.icona}</span>
              <div>
                <div className="font-cond font-bold text-lg uppercase tracking-wide">{s.nome}</div>
                <div className="text-ink-faint text-xs mt-1">{s.descrizione}</div>
              </div>
            </Link>
          ))}
        </div>
      </main>

      <Footer />
    </>
  );
}
