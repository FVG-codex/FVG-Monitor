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
export const DATASET_STATICI = [
  { nome: "Cliniche veterinarie/ambulatori (Cliniche)", percorso: "lib/cliniche.ts" },
  { nome: "Dentisti", percorso: "lib/dentisti.ts" },
  { nome: "Veterinari", percorso: "lib/veterinari.ts" },
  { nome: "Siti inquinati (censimento 2025)", percorso: "lib/sitiinquinati.ts" },
  { nome: "Strutture ricettive", percorso: "lib/struttureRicettive.ts" },
  { nome: "Qualità acque — acque marino-costiere e di transizione", percorso: "lib/acquemarino.ts" },
];
