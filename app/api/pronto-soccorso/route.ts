// Proxy server-side per i tempi di attesa Pronto Soccorso — aggiunto il
// 16/12/2026 accanto a app/api/cron/pronto-soccorso/route.ts (stesso
// giorno), su richiesta dell'utente dopo aver scoperto che un fetch
// DIRETTO dal browser verso servizionline.sanita.fvg.it è escluso:
// l'endpoint non manda alcun header Access-Control-Allow-Origin
// (verificato dall'utente con un curl con Origin impostato, nessun
// header in risposta) — il browser scarterebbe la risposta anche
// quando la richiesta di rete va a buon fine, stesso identico sintomo
// già diagnosticato per ViaggiaTreno (vedi il commento esteso in
// app/api/treni/[tipo]/[stazione]/route.ts, stesso pattern di soluzione
// riusato qui).
//
// **Cosa cambia rispetto al Cron Job gemello**: quella route scrive lo
// snapshot una volta al giorno su un orario fisso; QUESTA route viene
// richiamata invece dal browser del visitatore stesso
// (components/ProntoSoccorsoPage.tsx, al caricamento della pagina e poi
// ogni 60 secondi mentre resta aperta — stesso principio di polling già
// usato da TreniPanel/lib/treni.ts) — nessun CRON_SECRET qui, è
// pensata per essere pubblica. Il dato mostrato in pagina è quindi
// aggiornato quanto lo è la fonte stessa (campo `dataAggiornamento`
// della risposta, dichiarato dalla Regione — non ancora osservato per
// davvero da questo progetto, essendo l'endpoint bloccato anche da
// questa sandbox), non più legato al ciclo di ingestione nostro.
//
// **Scrittura su Supabase come effetto collaterale, non come scopo
// primario**: ogni richiesta riuscita aggiorna comunque lo snapshot
// "pronto-soccorso" (stesso id del Cron Job), così /admin/dati e
// l'email di avviso (lib/freschezza.ts) continuano a vedere un segnale
// di freschezza guidato dal traffico reale del sito, con il Cron
// giornaliero come riserva per le ore senza visitatori. Un fallimento
// di questa scrittura non deve mai rompere la risposta alla pagina —
// avvolta in try/catch, loggata ma ignorata.
//
// **Nessuna disattivazione del Cron Job gemello**: resta attivo come
// riserva, stesso principio già scelto per guardie-mediche/route.ts.
//
// **Fallback su un fetch live fallito**: non un errore secco verso la
// pagina — si rilegge l'ultimo snapshot buono noto da Supabase (scritto
// dal Cron giornaliero o da una richiesta live precedente) e lo si
// restituisce così com'è. Nessun campo "stale" nuovo da gestire lato
// frontend: `datoObsoleto()` (lib/prontosoccorso.ts) confronta già il
// campo `dataAggiornamento` dentro il payload con l'orario corrente, e
// mostra da solo l'avviso "dato obsoleto" in pagina se quell'ultimo dato
// buono risulta troppo vecchio (soglia 30 minuti). Un errore vero viene
// restituito solo se anche Supabase non ha nulla da offrire (es. prima
// esecuzione in assoluto, prima di qualunque scrittura riuscita).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { SnapshotProntoSoccorso, DipartimentoPS } from "@/lib/prontosoccorso";

const PRONTO_SOCCORSO_URL = "https://servizionline.sanita.fvg.it/tempiAttesaService/tempiAttesaPs";

function testo(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

async function fetchProntoSoccorso(): Promise<SnapshotProntoSoccorso> {
  const res = await fetch(`${PRONTO_SOCCORSO_URL}?datetime=${Date.now()}`, {
    cache: "no-store",
    headers: { "User-Agent": "Mozilla/5.0 (compatible; FVGMonitorBot/1.0)", Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const payload = await res.json();
  if (!payload || !Array.isArray(payload.aziende)) {
    throw new Error("risposta Pronto Soccorso inattesa (chiave 'aziende' mancante)");
  }

  // Stessa identica normalizzazione di
  // app/api/cron/pronto-soccorso/route.ts — vedi quel file (o il
  // commento gemello in scripts/ingest-light.mjs) per i dettagli.
  const dipartimenti: DipartimentoPS[] = [];
  for (const azienda of payload.aziende) {
    for (const ps of azienda.prontoSoccorsi ?? []) {
      for (const dip of ps.dipartimenti ?? []) {
        dipartimenti.push({
          id: dip.id,
          nome: testo(dip.descrizione) ?? "",
          info: testo(dip.info),
          lat: typeof dip.latitudine === "number" ? dip.latitudine : null,
          lon: typeof dip.longitudine === "number" ? dip.longitudine : null,
          indirizzo: testo(dip.indirizzo),
          localita: testo(dip.localita),
          comune: testo(dip.comune),
          codiciColore: (dip.codiciColore ?? []).map((c: any) => ({
            id: c.id,
            descrizione: testo(c.descrizione) ?? "",
            rgb: c.rgb,
            priorita: c.priorita,
            situazionePazienti: {
              numeroPazienti: c.situazionePazienti?.numeroPazienti ?? 0,
              numeroPazientiInVisita: c.situazionePazienti?.numeroPazientiInVisita ?? 0,
              numeroPazientiInAttesa: c.situazionePazienti?.numeroPazientiInAttesa ?? 0,
              mediaAttesa: c.situazionePazienti?.mediaAttesa ?? "00:00",
            },
          })),
          totalePazienti: dip.numeroPazienti ?? 0,
        });
      }
    }
  }

  if (dipartimenti.length === 0) {
    throw new Error("nessun dipartimento Pronto Soccorso trovato nella risposta");
  }

  dipartimenti.sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? "", "it"));

  return {
    dataAggiornamento: typeof payload.dataAggiornamento === "number" ? payload.dataAggiornamento : Date.now(),
    dipartimenti,
  };
}

// Best-effort: non deve mai far fallire la risposta al visitatore. Usa
// la chiave service_role (server-side, mai esposta al browser) per poter
// scrivere, esattamente come le route Cron — ma qui il chiamante è una
// pagina pubblica, non Vercel, quindi nessun controllo CRON_SECRET.
async function aggiornaSnapshotBestEffort(dati: SnapshotProntoSoccorso) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceRoleKey) return; // non configurato: nessun problema, la pagina funziona comunque

  try {
    const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);
    const { error } = await supabase.from("snapshots").upsert({
      id: "pronto-soccorso",
      module: "pronto-soccorso",
      zone: null,
      data: dati,
      updated_at: new Date().toISOString(),
    });
    if (error) console.warn(`Pronto Soccorso (proxy live): scrittura snapshot fallita: ${error.message}`);
  } catch (err) {
    console.warn(`Pronto Soccorso (proxy live): scrittura snapshot fallita: ${(err as Error).message}`);
  }
}

async function leggiUltimoSnapshotNoto(): Promise<SnapshotProntoSoccorso | null> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceRoleKey) return null;

  try {
    const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);
    const { data, error } = await supabase.from("snapshots").select("data").eq("id", "pronto-soccorso").maybeSingle();
    if (error || !data) return null;
    return data.data as SnapshotProntoSoccorso;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const dati = await fetchProntoSoccorso();
    // Non si attende il risultato: la scrittura è un effetto
    // collaterale per /admin/dati, il visitatore non deve aspettarla.
    void aggiornaSnapshotBestEffort(dati);
    return NextResponse.json(dati);
  } catch (err) {
    const messaggio = err instanceof Error ? err.message : String(err);
    console.warn(`Pronto Soccorso (proxy live): fetch fallito, provo l'ultimo snapshot noto: ${messaggio}`);

    const ultimoNoto = await leggiUltimoSnapshotNoto();
    if (ultimoNoto) {
      return NextResponse.json(ultimoNoto);
    }
    return NextResponse.json({ error: messaggio }, { status: 502 });
  }
}
