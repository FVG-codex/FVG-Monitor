import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { TopHeader } from "@/components/TopHeader";
import { Footer } from "@/components/Footer";

// Ambiente → Qualità delle acque (29/11/2026, richiesto dall'utente tra
// i filoni ancora aperti del sondaggio dati.friuliveneziagiulia.it del
// 26-27/08/2026) — stesso pattern di sotto-hub già usato per Servizi
// (ServiziPage.tsx, anch'esso dentro Ambiente) e per Strutture
// ricettive sotto Turismo: raggruppa i 3 dataset "Acque di
// classificazione" della Regione, uno per tipo di corpo idrico, attivati
// uno alla volta come deciso con l'utente (stesso metodo già usato per
// le province di Dentisti/Veterinari/Cliniche: un campione reale alla
// volta prima di scrivere codice). "Acque marino-costiere e di
// transizione" è il primo attivato (vedi AcqueMarinoCostierePage.tsx/
// lib/acquemarino.ts); gli altri 2 restano pagine segnaposto
// (InArrivoPage.tsx, stesso componente già usato per Cliniche/Dentisti/
// Galleria prima di avere dati reali).
const SEZIONI = [
  {
    key: "marinoCostiere",
    href: "/acque-marino-costiere",
    icona: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path
          d="M4 18c4-4 8-4 12 0s8 4 12 0 8-4 12 0 8 4 12 0"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M4 28c4-4 8-4 12 0s8 4 12 0 8-4 12 0 8 4 12 0"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="14" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="30" cy="24" r="1.6" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    key: "interne",
    href: "/acque-interne",
    icona: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path
          d="M6 36c6-14 10-22 18-22s12 8 18 22"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M4 36h40" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    key: "sotterranee",
    href: "/acque-sotterranee",
    icona: (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M24 6v14" strokeLinecap="round" />
        <path
          d="M8 20h32l-3 20a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3L8 20z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M14 28c3 2 6 2 10 0s7-2 10 0" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

export async function QualitaAcquePage() {
  const t = await getTranslations("qualitaAcque");
  return (
    <>
      <TopHeader />
      <div className="isobar" />

      <main id="contenuto-principale" className="max-w-[1180px] mx-auto px-5 py-6">
        <h1 className="font-cond font-bold text-2xl uppercase tracking-wide mb-1">{t("titolo")}</h1>
        <p className="text-ink-faint text-xs font-mono mb-6">{t("descrizione")}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {SEZIONI.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="border border-line rounded p-5 bg-panel hover:border-cool transition-colors flex flex-col gap-3"
            >
              <span className="text-cool-ink">{s.icona}</span>
              <div>
                <div className="font-cond font-bold text-lg uppercase tracking-wide">
                  {t(`sezioni.${s.key}.nome`)}
                </div>
                <div className="text-ink-faint text-xs mt-1">{t(`sezioni.${s.key}.descrizione`)}</div>
              </div>
            </Link>
          ))}
        </div>
      </main>

      <Footer />
    </>
  );
}
