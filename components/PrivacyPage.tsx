import { getTranslations } from "next-intl/server";
import { TopHeader } from "@/components/TopHeader";
import { Footer } from "@/components/Footer";

// Pagina "Privacy Policy" (/privacy, 27/12/2026, richiesta dall'utente:
// "costruire una pagina con la policy della privacy del sito, inserirai
// il link in fondo dopo i contatti" — vedi Footer.tsx per il link).
//
// Testo fisso della pagina (come ChangelogPage.tsx/ContattiPage.tsx),
// tradotto in tutte e 5 le lingue — a differenza delle voci del
// changelog, qui è boilerplate legale che non cresce da solo, quindi
// segue la stessa convenzione delle altre pagine "di sito".
//
// Contenuti verificati contro il codice effettivo del sito al momento
// della stesura (non testo generico copiato da un template): cookie
// realmente impostati (fvg_auth, vedi lib/auth.ts; preferenza tema in
// localStorage, vedi ThemeToggle.tsx), Google Analytics realmente in
// uso (vedi components/GoogleAnalytics.tsx), Resend come fornitore
// dell'invio email del modulo contatti (vedi lib/mailer.ts, cambiato
// da SMTP/Tophost il 27/12/2026 nella stessa sessione).
//
// Scelte esplicite dell'utente (chieste prima di scrivere il testo):
// titolare del trattamento indicato con il solo indirizzo email di
// contatto (info@monitor.fvg.it), nessun nome legale pubblicato;
// conservazione dei messaggi del modulo contatti per 12 mesi.
//
// NON verificato/segnalato qui nella pagina (fuori dallo scopo di
// questa richiesta, ma annotato nel registro di progetto): il sito usa
// Google Analytics senza un banner di consenso cookie preventivo — per
// la piena conformità alla normativa italiana (Garante Privacy) su
// cookie non essenziali, servirebbe anche quello. Questa pagina
// descrive onestamente cosa fa il sito oggi, non dichiara una
// conformità che non c'è ancora.
export async function PrivacyPage() {
  const t = await getTranslations("privacyPage");
  const cookieLista = t.raw("cookieLista") as string[];
  const dirittiLista = t.raw("dirittiLista") as string[];

  return (
    <>
      <TopHeader />
      <div className="isobar" />

      <main id="contenuto-principale" className="max-w-[720px] mx-auto px-5 py-6">
        <h1 className="font-cond font-bold text-2xl uppercase tracking-wide mb-1">{t("titolo")}</h1>
        <p className="text-ink-faint text-xs font-mono mb-6">{t("ultimoAggiornamento")}</p>

        <p className="text-sm text-ink-dim mb-8">{t("intro")}</p>

        <section className="mb-7">
          <h2 className="font-cond font-semibold text-lg uppercase tracking-wide mb-2">
            {t("titolareTitolo")}
          </h2>
          <p className="text-sm text-ink-dim">{t("titolareCorpo")}</p>
        </section>

        <section className="mb-7">
          <h2 className="font-cond font-semibold text-lg uppercase tracking-wide mb-2">
            {t("datiContattoTitolo")}
          </h2>
          <p className="text-sm text-ink-dim">{t("datiContattoCorpo")}</p>
        </section>

        <section className="mb-7">
          <h2 className="font-cond font-semibold text-lg uppercase tracking-wide mb-2">
            {t("cookieTitolo")}
          </h2>
          <p className="text-sm text-ink-dim mb-2">{t("cookieIntro")}</p>
          <ul className="text-sm text-ink-dim flex flex-col gap-2 list-disc pl-5">
            {cookieLista.map((voce, i) => (
              <li key={i}>{voce}</li>
            ))}
          </ul>
        </section>

        <section className="mb-7">
          <h2 className="font-cond font-semibold text-lg uppercase tracking-wide mb-2">
            {t("datiTecniciTitolo")}
          </h2>
          <p className="text-sm text-ink-dim">{t("datiTecniciCorpo")}</p>
        </section>

        <section className="mb-7">
          <h2 className="font-cond font-semibold text-lg uppercase tracking-wide mb-2">
            {t("datiPubbliciTitolo")}
          </h2>
          <p className="text-sm text-ink-dim">{t("datiPubbliciCorpo")}</p>
        </section>

        <section className="mb-7">
          <h2 className="font-cond font-semibold text-lg uppercase tracking-wide mb-2">
            {t("dirittiTitolo")}
          </h2>
          <p className="text-sm text-ink-dim mb-2">{t("dirittiIntro")}</p>
          <ul className="text-sm text-ink-dim flex flex-col gap-2 list-disc pl-5 mb-2">
            {dirittiLista.map((voce, i) => (
              <li key={i}>{voce}</li>
            ))}
          </ul>
          <p className="text-sm text-ink-dim">{t("dirittiOutro")}</p>
        </section>

        <section className="mb-2">
          <h2 className="font-cond font-semibold text-lg uppercase tracking-wide mb-2">
            {t("modificheTitolo")}
          </h2>
          <p className="text-sm text-ink-dim">{t("modificheCorpo")}</p>
        </section>
      </main>

      <Footer />
    </>
  );
}
