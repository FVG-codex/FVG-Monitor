// Guardie mediche (Continuità Assistenziale) — spostato qui da
// scripts/ingest-light.mjs (GitHub Actions) il 16/12/2026, stesso
// schema già usato per app/api/cron/carburanti/route.ts e
// app/api/cron/rifiuti-acegas/route.ts: vedi il commento esteso sopra
// ingestGuardieMediche() in quello script per i dettagli dello schema
// della fonte (chiave "dati", mappa fallback comuni fuori standard,
// orari/telefono unici per tutta la regione), e
// claude/fvgmonitor-stato.md (sessione del 16/12/2026) per la diagnosi
// completa.
//
// **Il problema che questa route risolve**: la pagina /admin/dati
// (vedi lib/freschezza.ts) ha segnalato questa fonte ferma dal 4
// dicembre 2026. L'utente ha verificato con un curl reale dalla propria
// rete che l'endpoint risponde 200 con dati veri — stesso identico
// pattern già diagnosticato per Acegas/Carburanti: un blocco lato
// server rivolto a IP di tipo datacenter/cloud (GitHub Actions),
// indipendente da come è costruita la richiesta. Questa route esiste
// per scoprire se l'infrastruttura Vercel ne è esente (non garantito,
// stesso avvertimento già scritto per le altre due route).
//
// **Nessuna disattivazione del job in scripts/ingest-light.mjs**: a
// differenza di Carburanti (diventato un no-op lì, v. commento in
// quella funzione), qui si lascia che ingestGuardieMediche() continui a
// girare ogni 15 minuti da GitHub Actions esattamente come oggi — se
// resta bloccata non scrive nulla (comportamento invariato, nessun
// danno: Promise.allSettled in main() isola i job falliti l'uno
// dall'altro), e se in futuro quel blocco dovesse sparire da solo
// tornerebbe a scrivere dati ancora più freschi di questa route
// giornaliera. Entrambe scrivono un upsert completo (non un
// read-modify-write) sullo stesso id "guardiemediche": nessun conflitto
// possibile, vince semplicemente l'ultima scrittura riuscita.
//
// **Cadenza giornaliera, non ogni 15 minuti**: i dati di questa fonte
// (sedi/orari del servizio di Continuità Assistenziale) cambiano
// raramente — un aggiornamento al giorno è ampiamente sufficiente,
// a differenza di Pronto Soccorso (vedi quella route, stesso giorno,
// per una fonte dove invece la cadenza giornaliera È un limite reale).
//
// **Semplificazione deliberata rispetto a testo()/decodeEntitaHtml() di
// scripts/ingest-light.mjs**: qui la fonte è un endpoint JSON
// strutturato di un ente regionale (non testo scremato da pagine HTML
// come le Notizie), quindi è estremamente improbabile che contenga
// entità HTML da decodificare (es. "&#8217;") — si usa perciò una
// normalizzazione più semplice (solo spazi/trim), stesso principio già
// scelto in rifiuti-acegas/route.ts per clean()/stripHtml().
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { GuardieMedicheProvincia, OrariGuardiaMedica } from "@/lib/guardiemediche";
import type { ProvinciaSlug } from "@/lib/province";

// APID spostato in variabile d'ambiente (02/01/2027) — stesso motivo e
// stessa variabile di scripts/ingest-light.mjs (GUARDIE_MEDICHE_APID),
// vedi il commento esteso lì. Prima era scritto in chiaro qui, leggibile
// da chiunque clonasse il repository pubblico.
function guardieMedicheUrl(): string | null {
  const apid = process.env.GUARDIE_MEDICHE_APID;
  return apid ? `https://sapi.sanita.fvg.it/amp/guardiemediche?APID=${apid}` : null;
}

// Stessa mappa/fallback di scripts/ingest-light.mjs — v. il commento
// esteso lì sopra ingestGuardieMediche() per il perché di queste 2
// eccezioni (comune espresso come nome di località invece di un vero
// codice ISTAT).
const PROVINCIA_DA_PREFISSO_ISTAT: Record<string, ProvinciaSlug> = {
  "030": "udine",
  "031": "gorizia",
  "032": "trieste",
  "093": "pordenone",
};
const FALLBACK_PER_NOME: Record<string, ProvinciaSlug> = {
  "Duino Aurisina": "trieste",
  "Palmanova-frazione Jalmicco": "udine",
};

function testo(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

function provinciaDaComune(comune: any): ProvinciaSlug | null {
  if (!comune || typeof comune !== "object") return null;
  const id = comune.id !== undefined && comune.id !== null ? String(comune.id) : null;
  if (id && /^\d{6}$/.test(id)) {
    const provincia = PROVINCIA_DA_PREFISSO_ISTAT[id.slice(0, 3)];
    if (provincia) return provincia;
  }
  const nome = testo(comune.comune);
  if (nome && FALLBACK_PER_NOME[nome]) return FALLBACK_PER_NOME[nome];
  return null;
}

type DatiGuardieMediche = {
  orari: OrariGuardiaMedica;
  per_provincia: Partial<Record<ProvinciaSlug, GuardieMedicheProvincia>>;
};

async function fetchGuardieMediche(url: string): Promise<DatiGuardieMediche> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { "User-Agent": "Mozilla/5.0 (compatible; FVGMonitorBot/1.0)", Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const payload = await res.json();
  // Chiave contenitore "dati" (non "data"), v. commento in
  // scripts/ingest-light.mjs — si tiene comunque un array nudo/"data"
  // come fallback per lo stesso motivo documentato lì.
  const righe: any[] | null = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.dati)
      ? payload.dati
      : Array.isArray(payload?.data)
        ? payload.data
        : null;
  if (!righe || righe.length === 0) {
    throw new Error("dataset guardie mediche vuoto o in formato inatteso");
  }

  let orari: OrariGuardiaMedica | null = null;
  const perProvincia: Partial<Record<ProvinciaSlug, GuardieMedicheProvincia>> = {};

  for (const r of righe) {
    const provincia = provinciaDaComune(r.comune);
    const nomeComune = testo(r.comune?.comune);
    if (!provincia || !nomeComune) continue;

    if (!orari) {
      orari = {
        feriale: testo(r.feriale),
        prefestivo: testo(r.prefestivo),
        festivo: testo(r.festivo),
        telefono: testo(r.telefono),
      };
    }

    const comuniCompresi = Array.isArray(r.comuniCompresi)
      ? (r.comuniCompresi.map((c: any) => testo(c?.comune)).filter((n: string | null) => n !== null) as string[])
      : null;

    if (!perProvincia[provincia]) perProvincia[provincia] = { totale: 0, sedi: [] };
    const p = perProvincia[provincia]!;
    p.totale++;
    p.sedi.push({
      azienda: testo(r.azienda),
      distretto: testo(r.distretto),
      via: testo(r.via),
      presso: testo(r.presso),
      comune: nomeComune,
      comuniCompresi: comuniCompresi && comuniCompresi.length > 0 ? comuniCompresi : null,
      lat: r.latitudine ? Number(r.latitudine) : null,
      lon: r.longitudine ? Number(r.longitudine) : null,
    });
  }

  for (const p of Object.values(perProvincia)) {
    p!.sedi.sort((a, b) => a.comune.localeCompare(b.comune, "it") || (a.azienda ?? "").localeCompare(b.azienda ?? "", "it"));
  }

  if (!orari || Object.keys(perProvincia).length === 0) {
    throw new Error("nessuna sede guardia medica utilizzabile trovata");
  }

  return { orari, per_provincia: perProvincia };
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

  const url = guardieMedicheUrl();
  if (!url) {
    return NextResponse.json({ error: "manca GUARDIE_MEDICHE_APID" }, { status: 500 });
  }

  let dati: DatiGuardieMediche;
  try {
    dati = await fetchGuardieMediche(url);
  } catch (err) {
    const messaggio = err instanceof Error ? err.message : String(err);
    console.error(`Guardie mediche: errore, snapshot non toccato: ${messaggio}`);
    return NextResponse.json({ error: messaggio }, { status: 502 });
  }

  const { error: erroreScrittura } = await supabase.from("snapshots").upsert({
    id: "guardiemediche",
    module: "guardiemediche",
    zone: null,
    data: dati,
    updated_at: new Date().toISOString(),
  });
  if (erroreScrittura) {
    return NextResponse.json({ error: `scrittura snapshot fallita: ${erroreScrittura.message}` }, { status: 500 });
  }

  const totaleSedi = Object.values(dati.per_provincia).reduce((n, p) => n + (p?.totale ?? 0), 0);
  console.log(`Guardie mediche: aggiornate ${totaleSedi} sedi totali`);
  return NextResponse.json({ ok: true, totaleSedi });
}
