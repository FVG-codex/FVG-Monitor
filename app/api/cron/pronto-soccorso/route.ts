// Pronto Soccorso — tempi di attesa in tempo reale — spostato qui da
// scripts/ingest-light.mjs (GitHub Actions) il 16/12/2026, stesso
// schema di app/api/cron/carburanti/route.ts e
// app/api/cron/guardie-mediche/route.ts (stesso giorno, stessa diagnosi
// — v. anche claude/fvgmonitor-stato.md, sessione del 16/12/2026): la
// pagina /admin/dati segnalava questa fonte ferma dal 4 dicembre 2026,
// l'utente ha verificato con un curl reale dalla propria rete che
// l'endpoint risponde 200 con dati veri — stesso blocco lato server
// per IP datacenter/cloud già noto in questo progetto (Acegas,
// Carburanti). Vedi il commento esteso sopra ingestProntoSoccorso() in
// scripts/ingest-light.mjs e in cima a lib/prontosoccorso.ts per come è
// stato trovato l'endpoint e la forma completa della risposta grezza.
//
// **Limite reale di questa soluzione, da sapere prima di considerarla
// risolta**: questa è una route Vercel Cron, quindi con la stessa
// cadenza delle altre (giornaliera — v. vercel.json) — mentre i tempi
// di attesa di un Pronto Soccorso cambiano continuamente durante il
// giorno. Un aggiornamento al giorno (invece dei 15 minuti originali
// via GitHub Actions) riporta la fonte da "ferma da settimane" a
// "aggiornata", ma il dato mostrato in pagina resterà comunque quello
// dell'orario dell'esecuzione, non realmente "in tempo reale" come
// l'etichetta della sezione promette — una cadenza più frequente
// (es. oraria) richiede verificare se il piano Vercel del progetto la
// permette (i Cron Job "classici" come questi sono limitati a una sola
// esecuzione al giorno sul piano Hobby; il prodotto più recente
// "Schedules" di Vercel, ancora in beta al 16/12/2026, dichiara un
// minimo di 15 minuti anche su Hobby, ma userebbe un meccanismo
// diverso da vercel.json — non adottato qui senza una decisione
// esplicita dell'utente).
//
// **Nessuna disattivazione del job in scripts/ingest-light.mjs**: come
// per Guardie mediche, ingestProntoSoccorso() continua a girare ogni
// 15 minuti da GitHub Actions esattamente come oggi (nessun danno se
// resta bloccata, nessun conflitto se un giorno tornasse a funzionare —
// entrambe fanno un upsert completo sullo stesso id "pronto-soccorso").
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

import { NextRequest, NextResponse } from "next/server";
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

  // Appiattisce aziende → prontoSoccorsi → dipartimenti, identico a
  // ingestProntoSoccorso() in scripts/ingest-light.mjs: il
  // raggruppamento per azienda sanitaria non serve al frontend (vedi
  // lib/prontosoccorso.ts), solo le sedi fisiche (dipartimenti) contano.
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

  let dati: SnapshotProntoSoccorso;
  try {
    dati = await fetchProntoSoccorso();
  } catch (err) {
    const messaggio = err instanceof Error ? err.message : String(err);
    console.error(`Pronto Soccorso: errore, snapshot non toccato: ${messaggio}`);
    return NextResponse.json({ error: messaggio }, { status: 502 });
  }

  const { error: erroreScrittura } = await supabase.from("snapshots").upsert({
    id: "pronto-soccorso",
    module: "pronto-soccorso",
    zone: null,
    data: dati,
    updated_at: new Date().toISOString(),
  });
  if (erroreScrittura) {
    return NextResponse.json({ error: `scrittura snapshot fallita: ${erroreScrittura.message}` }, { status: 500 });
  }

  console.log(`Pronto Soccorso: aggiornate ${dati.dipartimenti.length} sedi`);
  return NextResponse.json({ ok: true, sedi: dati.dipartimenti.length });
}
