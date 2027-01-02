import type { SupabaseClient } from "@supabase/supabase-js";

// Monitoraggio della "freschezza" dei dati (29/11/2026, richiesto
// dall'utente: "creare una sezione di amministrazione che mi ricordi da
// quanto tempo i vari dati non sono aggiornati e che mi mandi delle mail
// [...] quando un dato è obsoleto") — usato sia dalla pagina
// /admin/dati (components/AdminDatiPage.tsx) sia dal Vercel Cron Job
// app/api/cron/controllo-obsolescenza/route.ts, così la logica di calcolo
// vive in un solo posto.
//
// **Cosa copre e cosa NON copre**: ogni riga della tabella Supabase
// `snapshots` riceve un `updated_at` fresco a ogni scrittura riuscita,
// sia da scripts/ingest-light.mjs (GitHub Actions, ogni 15 minuti) sia
// dai Vercel Cron Job giornalieri (carburanti, rifiuti-acegas) — vedi
// upsertSnapshot()/upsertConRetry() nel primo file. Questo copre TUTTI i
// dati "in diretta" del sito (meteo, traffico, mare, notizie, rifiuti,
// carburanti, colonnine, ecc. — qualunque cosa compaia nella tabella
// `snapshots`).
//
// NON copre invece i dataset "statici", condensati una tantum da un file
// fornito dall'utente e importati direttamente nel bundle Next.js (stesso
// pattern di lib/sitiinquinati.ts, lib/cliniche.ts, lib/dentisti.ts,
// lib/veterinari.ts, lib/strutture-ricettive.ts e ora anche
// lib/acquemarino.ts): questi dati non passano MAI dalla tabella
// `snapshots`, quindi il sito in esecuzione non ha alcun segnale a runtime
// su quando sono stati preparati — nessuna query a Supabase può scoprirlo.
// Per questi la "data di validità" esiste solo nel nome del file CSV/nella
// memoria di chi li ha generati, non nel codice: non c'è modo di
// monitorarli automaticamente senza cambiare il loro modello (es.
// aggiungere anche per loro una riga in `snapshots` con un `updated_at`
// manuale, cosa che l'utente può chiedere in futuro se vorrà estendere
// anche a questi la stessa sorveglianza). La pagina di amministrazione
// elenca esplicitamente questi dataset come "non monitorabili" invece di
// ometterli in silenzio, per non dare l'impressione che siano stati
// controllati e trovati a posto.

export type RigaSnapshot = {
  id: string;
  module: string | null;
  zone: string | null;
  updated_at: string;
};

export type StatoFonte = RigaSnapshot & {
  sogliaOre: number;
  oreTrascorse: number;
  obsoleta: boolean;
  // Annotazione opzionale, usata solo dal controllo su misura per
  // "sci:risultati" qui sotto (applicaEccezioneSciRisultati) per spiegare
  // perché una fonte con molte ore/giorni trascorsi è comunque (o non è)
  // da considerare obsoleta.
  nota?: string;
};

// Soglia di default: il ciclo normale è ogni 15 minuti (GitHub Actions,
// scripts/ingest-light.mjs) — 4 ore è un margine ampio che assorbe un
// run saltato o un'interruzione temporanea del workflow senza generare
// falsi allarmi, ma segnala comunque in giornata un blocco prolungato.
export const SOGLIA_ORE_DEFAULT = 4;

// Eccezioni per id di snapshot scritti SOLO da un Vercel Cron Job
// giornaliero, senza alcun aggiornamento ogni 15 minuti da
// scripts/ingest-light.mjs a fare da rete di sicurezza — per questi la
// soglia di 4 ore scatterebbe ogni singolo giorno a sproposito. Verificato
// leggendo scripts/ingest-light.mjs (main()) e i due route Vercel Cron
// esistenti il 29/11/2026:
// - "carburanti": ingestCarburanti() in scripts/ingest-light.mjs è ormai
//   un no-op (spostato su Vercel Cron l'8/10/2026, v. commento in quella
//   funzione) — l'UNICO scrittore di questo id è
//   app/api/cron/carburanti/route.ts, una volta al giorno (08:00 UTC).
// - "rifiuti" NON è qui elencato apposta: pur avendo anche lui un Vercel
//   Cron giornaliero (rifiuti-acegas/route.ts), quello fa un
//   read-modify-write sulla SOLA riga "trieste" di uno snapshot condiviso
//   che scripts/ingest-light.mjs continua comunque a riscrivere per intero
//   ogni 15 minuti (ingestRifiuti(), v. riga con
//   upsertSnapshot("rifiuti", "ambiente", null, ...)) — quindi la soglia
//   di default resta quella giusta anche per questo id.
// - "guardiemediche"/"pronto-soccorso" (16/12/2026): aggiunte qui per un
//   motivo diverso dalle altre due — non perché i rispettivi job in
//   scripts/ingest-light.mjs siano stati disattivati (restano attivi,
//   v. commento nelle due nuove route in app/api/cron/), ma perché quei
//   job risultano bloccati da GitHub Actions dal 4/12/2026 (stesso
//   blocco per IP datacenter già noto in questo progetto — v. sessione
//   dedicata). Finché quel blocco resta, l'UNICO scrittore reale è il
//   nuovo Vercel Cron giornaliero: senza questa eccezione la pagina
//   /admin/dati (e l'email di avviso) segnalerebbero "obsoleta" ogni
//   giorno tra un'esecuzione e l'altra. Se in futuro il blocco dovesse
//   sparire da solo, questi due id tornerebbero ad aggiornarsi ogni 15
//   minuti come prima — una soglia più larga del necessario in quel
//   caso non farebbe comunque scattare falsi allarmi.
// "turismofvg:*"/"piste-ciclabili-turismofvg-*"/"eventi:turismofvg"
// (17/12/2026): stesso motivo di guardiemediche/pronto-soccorso qui sopra
// — i job equivalenti in scripts/ingest-light.mjs restano attivi ma
// bloccati da GitHub Actions per lo stesso dominio (www.turismofvg.it),
// e l'unico scrittore reale per ora è il nuovo Vercel Cron giornaliero
// app/api/cron/turismofvg/route.ts. "piste-ciclabili-geocoding" NON è
// qui elencato apposta: quella fonte interroga Nominatim (OSM), non
// turismofvg.it, causa radice diversa non coperta da questa route.
export const SOGLIE_ORE_PER_ID: Record<string, number> = {
  carburanti: 36, // margine ampio sopra le 24 ore del ciclo giornaliero
  guardiemediche: 36,
  "pronto-soccorso": 36,
  "turismofvg:agriturismi": 36,
  "turismofvg:affittacamere": 36,
  "turismofvg:bb": 36,
  "turismofvg:campeggi": 36,
  "turismofvg:alberghi-diffusi": 36,
  "turismofvg:sociali": 36,
  "turismofvg:marina": 36,
  "turismofvg:rifugi": 36,
  "piste-ciclabili-turismofvg-r": 36,
  "piste-ciclabili-turismofvg-p": 36,
  "piste-ciclabili-turismofvg-c": 36,
  "piste-ciclabili-turismofvg-m": 36,
  "eventi:turismofvg": 36,
};

export function sogliaOrePer(id: string): number {
  return SOGLIE_ORE_PER_ID[id] ?? SOGLIA_ORE_DEFAULT;
}

// Avviso pubblico di "dati non aggiornati" (02/01/2027, richiesto
// dall'utente dopo un guasto reale del certificato TLS di
// dati.friuliveneziagiulia.it che ha reso obsolete ~100 fonti su 117 in
// un colpo solo: "vorrei che apparisse un messaggio sul sito quando
// questo succede") — v. components/AvvisoDatiObsoleti.tsx, montato da
// components/TopHeader.tsx così compare su tutte le pagine del sito,
// non solo in homepage (a differenza di AlertBannerLive, che resta
// solo lì).
//
// Soglia deliberatamente più alta della semplice "almeno una fonte
// obsoleta" usata da /admin/dati e dall'email di avviso: anche in
// condizioni normali, senza nessun guasto in corso, qualche fonte
// risulta sempre ferma da più del previsto per motivi noti e già
// documentati a parte (es. mare:lignano, maree-osservate:lignano,
// fiume:trieste, economia:*, meteo:pazzi-* — dataset con cadenza di
// aggiornamento propria, più lenta della soglia generica di 4 ore) —
// verificato il 02/01/2027: circa 7-8 fonti risultavano già obsolete
// anche PRIMA che iniziasse il guasto del certificato. Un banner
// pubblico che scattasse già a "1 fonte obsoleta" comparirebbe quindi
// quasi sempre, perdendo ogni valore segnaletico. Questa soglia separa
// il rumore di fondo noto da un guasto diffuso vero (quello del
// 02/01/2027 ne ha toccate ~100 in un colpo) — costante isolata qui,
// non nel componente, per poterla ritoccare in un solo posto se in
// futuro cambiasse il numero di fonti monitorate o il rumore di fondo
// "normale".
export const SOGLIA_NUMERO_OBSOLETE_PER_AVVISO_SITO = 15;

export function valutaFreschezza(righe: RigaSnapshot[], adesso: Date = new Date()): StatoFonte[] {
  return righe
    .map((r) => {
      const sogliaOre = sogliaOrePer(r.id);
      const oreTrascorse = (adesso.getTime() - new Date(r.updated_at).getTime()) / (1000 * 60 * 60);
      return { ...r, sogliaOre, oreTrascorse, obsoleta: oreTrascorse > sogliaOre };
    })
    // Più vecchie in cima: così sia l'email di avviso sia la tabella in
    // /admin/dati mostrano subito i problemi più seri.
    .sort((a, b) => b.oreTrascorse - a.oreTrascorse);
}

// Dataset statici noti (v. commento in testa al file) — elencati qui a
// mano, non derivabili da alcuna query, proprio perché non lasciano
// traccia a runtime. Usato solo per mostrarli in /admin/dati come "non
// monitorabile" invece di tacerli.
// -----------------------------------------------------------------------
// Eccezione su misura per "sci:risultati" (17/12/2026, costruita dopo un
// falso allarme reale: la fonte risultava "ferma da 99 giorni" dal 9
// settembre 2026, ma non per un blocco o un bug. Verificato sulla pagina
// pubblica /sci: tra il 5 settembre e il 17 dicembre 2026 non si è
// disputata NESSUNA gara di sci in FVG (fine stagione estiva → attesa
// della vera stagione invernale) — ingestRisultatiSci() in
// scripts/ingest-light.mjs scrive la snapshot SOLO quando scarica i
// risultati di una competizione nuova appena svolta (per non riempire lo
// storico di righe identiche ogni 15 minuti), quindi per mesi non aveva
// semplicemente nulla di nuovo da registrare — comportamento corretto,
// non un guasto.
//
// Il controllo generico "ore trascorse dall'ultimo aggiornamento" non
// può distinguere questo caso da un vero blocco: l'intervallo tra una
// gara e l'altra è irregolare (può essere di mesi in bassa stagione) e
// nessuna soglia fissa in ore ha senso qui. L'unico controllo sensato è
// diverso: confrontare `sci:risultati` con `sci:calendario` (che invece
// si riscrive ad ogni esecuzione, quindi la sua freschezza generica resta
// valida) e segnalare obsoleto SOLO se esiste una gara già svolta — con
// qualche giorno di margine per la pubblicazione dei risultati, v.
// SCI_RISULTATI_MARGINE_GIORNI — che NON compare ancora, completa, nella
// cache dei risultati. Quello sì sarebbe un segnale di blocco vero, in
// piena stagione come fuori.
//
// Richiede una query aggiuntiva (lettura della colonna `data`, non solo i
// metadati) SOLO per questi due id — non cambia valutaFreschezza() per
// tutte le altre fonti. Va chiamata da entrambi i punti che oggi usano
// valutaFreschezza() (components/AdminDatiPage.tsx con il client anon,
// app/api/cron/controllo-obsolescenza/route.ts con il client
// service_role), subito dopo: qui serve solo una SELECT, già permessa a
// entrambi sulla stessa tabella `snapshots`.
export const SCI_RISULTATI_MARGINE_GIORNI = 5; // giorni di margine prima di considerare "in ritardo" i risultati di una gara appena svolta

type GaraCalendarioSci = {
  id: string | null;
  data: string | null; // ISO AAAA-MM-GG, v. mappaGaraSci() in scripts/ingest-light.mjs
  svolta: boolean;
  nome?: string | null;
};

type SnapshotCalendarioSci = { gare?: GaraCalendarioSci[] } | null | undefined;
type SnapshotRisultatiSci = { competizioni?: Record<string, { completo?: boolean }> } | null | undefined;

function sottraiGiorniIso(oggiIso: string, giorni: number): string {
  // Ancorato a mezzogiorno UTC, stesso accorgimento già usato in
  // scripts/ingest-light.mjs per evitare che l'aggiunta/sottrazione di
  // giorni scavalchi un cambio di ora legale.
  const d = new Date(`${oggiIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - giorni);
  return d.toISOString().slice(0, 10);
}

// Firma minima richiesta sul client Supabase passato da chi chiama,
// tipizzata su `SupabaseClient` di @supabase/supabase-js (stesso import
// usato sia da lib/supabase.ts — chiave anon — sia dalle route Cron —
// chiave service_role: entrambe le chiamate restituiscono lo stesso tipo
// coi generici di default, nessun tipo `Database` personalizzato in
// questo progetto).
// Tipizzato su `SupabaseClient` reale di @supabase/supabase-js (non su
// un'interfaccia ad-hoc): confrontare un'interfaccia scritta a mano con i
// tipi generati/sovraccaricati di `.from().select().eq()` mandava in
// stallo il compilatore (errore TS2589, "Type instantiation is
// excessively deep") — usare lo stesso tipo reale di entrambi i
// chiamanti evita il controllo di compatibilità strutturale.
export async function applicaEccezioneSciRisultati(
  supabase: SupabaseClient,
  stato: StatoFonte[],
  adesso: Date = new Date()
): Promise<StatoFonte[]> {
  const riga = stato.find((s) => s.id === "sci:risultati");
  if (!riga) return stato; // niente da fare se la fonte non è nemmeno presente

  try {
    const [rCalendario, rRisultati] = await Promise.all([
      supabase.from("snapshots").select("data").eq("id", "sci:calendario"),
      supabase.from("snapshots").select("data").eq("id", "sci:risultati"),
    ]);

    const rigaCalendario = (rCalendario.data as { data: SnapshotCalendarioSci }[] | null)?.[0];
    const rigaRisultati = (rRisultati.data as { data: SnapshotRisultatiSci }[] | null)?.[0];

    if (rCalendario.error || rRisultati.error || !rigaCalendario || !rigaRisultati) {
      // Lettura fallita o riga mancante: non possiamo verificare, meglio
      // tenere il responso generico (fail-safe) piuttosto che nascondere
      // un problema per un errore di rete/configurazione.
      return stato;
    }

    const gare = rigaCalendario.data?.gare ?? [];
    const competizioni = rigaRisultati.data?.competizioni ?? {};

    const oggiIso = adesso.toISOString().slice(0, 10);
    const sogliaData = sottraiGiorniIso(oggiIso, SCI_RISULTATI_MARGINE_GIORNI);

    const idGiaVisti = new Set<string>();
    const mancanti: { id: string; nome: string | null }[] = [];
    for (const g of gare) {
      if (!g.svolta || !g.id || !g.data) continue;
      if (g.data > sogliaData) continue; // troppo recente, margine di pubblicazione non ancora scaduto
      if (idGiaVisti.has(g.id)) continue;
      idGiaVisti.add(g.id);
      if (!competizioni[g.id]?.completo) {
        mancanti.push({ id: g.id, nome: g.nome ?? null });
      }
    }

    const obsoleta = mancanti.length > 0;
    const nota = obsoleta
      ? `risultati mancanti: ${mancanti.map((m) => m.nome ?? m.id).join(", ")}`
      : "nessuna gara svolta in attesa di risultati";

    return stato.map((s) => (s.id === "sci:risultati" ? { ...s, obsoleta, nota } : s));
  } catch {
    // Qualunque errore imprevisto: fail-safe, risposta generica invariata.
    return stato;
  }
}

export const DATASET_STATICI = [
  { nome: "Cliniche veterinarie/ambulatori (Cliniche)", percorso: "lib/cliniche.ts" },
  { nome: "Dentisti", percorso: "lib/dentisti.ts" },
  { nome: "Veterinari", percorso: "lib/veterinari.ts" },
  { nome: "Siti inquinati (censimento 2025)", percorso: "lib/sitiinquinati.ts" },
  { nome: "Strutture ricettive", percorso: "lib/struttureRicettive.ts" },
  { nome: "Qualità acque — acque marino-costiere e di transizione", percorso: "lib/acquemarino.ts" },
];
