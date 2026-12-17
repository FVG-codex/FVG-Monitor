// Controllo giornaliero di obsolescenza dei dati (29/11/2026, richiesto
// dall'utente: "creare una sezione di amministrazione che mi ricordi da
// quanto tempo i vari dati non sono aggiornati e che mi mandi delle mail
// [...] quando un dato è obsoleto") — vedi lib/freschezza.ts per la
// logica di calcolo (condivisa con components/AdminDatiPage.tsx) e
// lib/mailer.ts per l'invio dell'email.
//
// Stesso schema di autenticazione/configurazione di
// app/api/cron/rifiuti-acegas/route.ts (CRON_SECRET + client Supabase
// con la chiave service_role, non quella anon): qui serve solo in
// LETTURA (nessuna scrittura su `snapshots`), ma si usa comunque la
// chiave service_role per coerenza con gli altri due Cron Job e per non
// dipendere dalle policy RLS pensate per il client pubblico.
//
// Applica anche applicaEccezioneSciRisultati() (17/12/2026, v. commento
// esteso in lib/freschezza.ts) PRIMA di decidere se inviare l'email: così
// un falso allarme di bassa stagione su "sci:risultati" non genera più
// un avviso via email, non solo non compare più come "obsoleto" nella
// pagina /admin/dati.
//
// **Quando invia l'email**: SOLO se almeno una fonte risulta obsolta
// (scelta esplicita dell'utente: "Solo se c'è un problema" — niente
// digest quotidiano di "tutto ok"). Se la tabella `snapshots` è
// irraggiungibile, la route risponde con errore 500 ma NON invia alcuna
// email: un errore di lettura non è la stessa cosa di un dato obsoleto,
// e un invio basato su dati parziali/assenti darebbe falsi allarmi.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { valutaFreschezza, applicaEccezioneSciRisultati, type RigaSnapshot } from "@/lib/freschezza";
import { inviaAvvisoObsolescenza, ConfigurazioneMailMancante } from "@/lib/mailer";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "non autorizzato" }, { status: 401 });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return NextResponse.json({ error: "mancano SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY" }, { status: 500 });
  }
  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

  const { data, error } = await supabase.from("snapshots").select("id, module, zone, updated_at");
  if (error) {
    return NextResponse.json({ error: `lettura snapshots fallita: ${error.message}` }, { status: 500 });
  }

  const righe = (data ?? []) as RigaSnapshot[];
  const stato = await applicaEccezioneSciRisultati(supabase, valutaFreschezza(righe));
  const obsolete = stato.filter((s) => s.obsoleta);

  let emailInviata = false;
  let erroreEmail: string | null = null;
  if (obsolete.length > 0) {
    try {
      await inviaAvvisoObsolescenza(obsolete);
      emailInviata = true;
    } catch (err) {
      // Stessa filosofia di app/api/contatti/route.ts: un errore
      // nell'invio dell'email non deve far sembrare che il controllo
      // stesso sia fallito — lo segnaliamo nella risposta JSON (visibile
      // nei log di Vercel Cron) invece di restituire un 500 generico.
      erroreEmail =
        err instanceof ConfigurazioneMailMancante
          ? `configurazione SMTP mancante: ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);
      console.warn(`Controllo obsolescenza: invio email fallito: ${erroreEmail}`);
    }
  }

  return NextResponse.json({
    ok: true,
    fontiTotali: righe.length,
    fontiObsolete: obsolete.length,
    emailInviata,
    erroreEmail,
    dettaglioObsolete: obsolete.map((o) => ({ id: o.id, zone: o.zone, oreTrascorse: Math.round(o.oreTrascorse * 10) / 10 })),
  });
}
