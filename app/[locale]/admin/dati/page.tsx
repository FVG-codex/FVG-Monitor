// Pagina di amministrazione "stato dei dati" (29/11/2026, richiesto
// dall'utente) — vedi lib/freschezza.ts, components/AdminDatiPage.tsx e
// app/api/cron/controllo-obsolescenza/route.ts (stessa logica, due punti
// d'ingresso diversi: qui una pagina da guardare quando si vuole,
// l'altro un'email automatica quando c'è un problema).
//
// Controllo d'accesso ESPLICITO qui nella pagina (cookie `fvg_auth`
// verificato con isValidToken(), v. lib/auth.ts), non delegato al solo
// middleware: al momento in questo repository middleware.ts è nella
// variante "SENZA PASSWORD" (v. commento in testa a quel file) e non
// applica alcun controllo site-wide. Questa pagina mostra dati
// operativi del sito (non sensibili come credenziali, ma comunque non
// pensati per il pubblico) e resta protetta indipendentemente da quale
// delle due varianti di middleware sia attiva.
//
// Esclusa da sitemap (non elencata in ROUTE_PATHS, lib/seo.ts) e da
// robots.txt (app/robots.ts, "/admin/") — niente generateMetadata()
// con metadataPagina(): non è una pagina pubblica da indicizzare.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE, isValidToken } from "@/lib/auth";
import { routing } from "@/i18n/routing";
import { AdminDatiPage } from "@/components/AdminDatiPage";

export const metadata = {
  title: "Stato dei dati — amministrazione",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const cookieStore = await cookies();
  const autenticato = await isValidToken(cookieStore.get(AUTH_COOKIE)?.value);

  if (!autenticato) {
    // Prefisso manuale (non @/i18n/navigation): stesso motivo spiegato
    // in components/LoginPage.tsx per `next`, qui applicato anche alla
    // destinazione del redirect stesso — nessun prefisso per la lingua
    // di default ("it", localePrefix: "as-needed"), prefisso esplicito
    // per le altre.
    const prefisso = locale === routing.defaultLocale ? "" : `/${locale}`;
    redirect(`${prefisso}/login?next=${encodeURIComponent(`${prefisso}/admin/dati`)}`);
  }

  return <AdminDatiPage />;
}
