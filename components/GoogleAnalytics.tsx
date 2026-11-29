"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

// Google Analytics (05/09/2026, id fornito dall'utente, GA4) — spostato
// qui da app/[locale]/layout.tsx il 29/11/2026 su richiesta dell'utente:
// "non voglio che la pagina admin sia coperta dalle statistiche".
//
// `next/script` con strategy="afterInteractive" resta il pattern
// raccomandato da Next.js per gtag.js (non blocca il rendering iniziale
// come un <script> semplice nel <head>, ma comunque abbastanza presto da
// tracciare la navigazione da subito) — invariato rispetto a prima, solo
// racchiuso in un Client Component a parte perché ESCLUDERE una pagina
// richiede di sapere il percorso corrente, cosa che un Server Component
// come il layout radice non ha senza leggere gli header della richiesta.
//
// `usePathname()` qui è quello di next/navigation (percorso GREZZO, col
// prefisso di lingua se presente), non quello di @/i18n/navigation
// (locale-aware): serve il percorso così com'è nell'URL per poter
// controllare il prefisso "/admin" a prescindere dalla lingua corrente
// (italiano senza prefisso, le altre 4 lingue con /en|/de|/sl|/hr) —
// stesso identico motivo già documentato in components/LoginPage.tsx per
// il parametro `next`.
const GA_MEASUREMENT_ID = "G-BJT393WSQT";

function paginaAdmin(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/") || /^\/(en|de|sl|hr)\/admin(\/|$)/.test(pathname);
}

export function GoogleAnalytics() {
  const pathname = usePathname();
  if (paginaAdmin(pathname)) return null;

  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`} strategy="afterInteractive" />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}');
        `}
      </Script>
    </>
  );
}
