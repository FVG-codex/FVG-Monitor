"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  valutaFreschezza,
  applicaEccezioneSciRisultati,
  DATASET_STATICI,
  type StatoFonte,
  type RigaSnapshot,
} from "@/lib/freschezza";
import { LogoutButton } from "@/components/LogoutButton";

// Pagina "/admin/dati" (29/11/2026, richiesto dall'utente) — vedi
// lib/freschezza.ts per il calcolo (condiviso con il Vercel Cron Job
// app/api/cron/controllo-obsolescenza/route.ts, che manda l'email
// quando qui risulterebbe almeno una riga "Obsoleta") e
// app/[locale]/admin/dati/page.tsx per il controllo della password.
//
// Componente client con la stessa chiave anon di lib/supabase.ts già
// usata da ogni altro pannello del sito (es. components/MarePanel.tsx):
// confermato che la tabella `snapshots` è leggibile in SELECT dal
// client pubblico (RLS lo permette già, altrimenti nessun pannello del
// sito funzionerebbe), quindi non serve una route API dedicata solo per
// leggere qui le stesse righe.
//
// Deliberatamente SENZA TopHeader/Footer pubblici (come LoginPage.tsx):
// non è una pagina del sito per i visitatori, solo per chi è loggato.
//
// "sci:risultati" (17/12/2026) passa da un controllo su misura,
// applicaEccezioneSciRisultati() in lib/freschezza.ts, che può
// sovrascrivere il campo "obsoleta" generico (e aggiungere una "nota"
// mostrata sotto il nome della fonte) — v. commento esteso lì per il
// perché: il controllo "ore trascorse" generico darebbe un falso allarme
// in bassa stagione sciistica.
function formattaOre(ore: number): string {
  if (ore < 1) return `${Math.round(ore * 60)} min`;
  if (ore < 48) return `${ore.toFixed(1)} h`;
  return `${(ore / 24).toFixed(1)} giorni`;
}

function formattaData(iso: string): string {
  try {
    return new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminDatiPage() {
  const [stato, setStato] = useState<"loading" | "ready" | "error">("loading");
  const [fonti, setFonti] = useState<StatoFonte[]>([]);
  const [ultimoControllo, setUltimoControllo] = useState<Date | null>(null);

  async function carica() {
    setStato("loading");
    const { data, error } = await supabase.from("snapshots").select("id, module, zone, updated_at");
    if (error || !data) {
      setStato("error");
      return;
    }
    const corretto = await applicaEccezioneSciRisultati(supabase, valutaFreschezza(data as RigaSnapshot[]));
    setFonti(corretto);
    setUltimoControllo(new Date());
    setStato("ready");
  }

  useEffect(() => {
    carica();
  }, []);

  const obsolete = fonti.filter((f) => f.obsoleta);
  const aPosto = fonti.filter((f) => !f.obsoleta);

  return (
    <div className="min-h-screen px-5 py-8 max-w-[1000px] mx-auto">
      <div className="flex items-center justify-between mb-1">
        <h1 className="font-cond font-bold text-2xl uppercase tracking-wide">Stato dei dati</h1>
        <div className="flex items-center gap-4 text-xs font-mono">
          <a href="/" className="text-ink-faint hover:text-cool-ink transition-colors">
            ← torna al sito
          </a>
          <LogoutButton />
        </div>
      </div>
      <p className="text-ink-faint text-xs font-mono mb-6">
        Fonti dati "in diretta" (tabella <code>snapshots</code>) e da quanto tempo non si aggiornano. Pagina ad uso
        interno, non indicizzata.
      </p>

      {stato === "loading" && <p className="text-ink-faint text-sm font-mono">Caricamento…</p>}

      {stato === "error" && (
        <div className="border border-line rounded p-4 bg-panel">
          <p className="text-sm font-mono text-amber-700 dark:text-amber-400">
            Lettura della tabella <code>snapshots</code> fallita — controllare NEXT_PUBLIC_SUPABASE_URL /
            NEXT_PUBLIC_SUPABASE_ANON_KEY.
          </p>
          <button
            onClick={carica}
            className="mt-3 px-3 py-1.5 rounded text-xs font-mono border border-line hover:border-cool transition-colors"
          >
            Riprova
          </button>
        </div>
      )}

      {stato === "ready" && (
        <>
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-mono text-ink-faint">
              {fonti.length} fonti · {obsolete.length} obsolete · aggiornato alle{" "}
              {ultimoControllo ? formattaData(ultimoControllo.toISOString()) : "—"}
            </p>
            <button
              onClick={carica}
              className="px-3 py-1.5 rounded text-xs font-mono border border-line hover:border-cool transition-colors"
            >
              Aggiorna
            </button>
          </div>

          {obsolete.length > 0 && (
            <div className="mb-6 border border-amber-700/40 dark:border-amber-400/40 rounded overflow-hidden">
              <div className="px-4 py-2 bg-amber-700/10 dark:bg-amber-400/10">
                <h2 className="font-cond font-bold text-sm uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  Obsolete ({obsolete.length})
                </h2>
              </div>
              <TabellaFonti righe={obsolete} />
            </div>
          )}

          <div className="border border-line rounded overflow-hidden">
            <div className="px-4 py-2 bg-panel-alt">
              <h2 className="font-cond font-bold text-sm uppercase tracking-wide">A posto ({aPosto.length})</h2>
            </div>
            <TabellaFonti righe={aPosto} />
          </div>

          <div className="mt-8 border border-line rounded overflow-hidden">
            <div className="px-4 py-2 bg-panel-alt">
              <h2 className="font-cond font-bold text-sm uppercase tracking-wide">
                Dataset statici — non monitorabili ({DATASET_STATICI.length})
              </h2>
            </div>
            <div className="px-4 py-3 text-xs font-mono text-ink-faint">
              <p className="mb-2">
                Questi dataset sono condensati una tantum da un file fornito a mano (nessuna riga in{" "}
                <code>snapshots</code>, nessuna data letta a runtime) — non esiste un modo automatico di sapere quanto
                sono vecchi, quindi non compaiono nelle liste sopra né nell'email di avviso.
              </p>
              <ul className="list-disc list-inside">
                {DATASET_STATICI.map((d) => (
                  <li key={d.percorso}>
                    {d.nome} <span className="opacity-60">({d.percorso})</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function TabellaFonti({ righe }: { righe: StatoFonte[] }) {
  if (righe.length === 0) {
    return <p className="px-4 py-3 text-xs font-mono text-ink-faint">— nessuna —</p>;
  }
  return (
    <table className="w-full text-xs font-mono">
      <thead>
        <tr className="border-b border-line text-left text-ink-faint">
          <th className="px-4 py-2 font-normal">Fonte</th>
          <th className="px-4 py-2 font-normal">Modulo</th>
          <th className="px-4 py-2 font-normal">Ultimo aggiornamento</th>
          <th className="px-4 py-2 font-normal">Da quanto</th>
          <th className="px-4 py-2 font-normal">Soglia</th>
        </tr>
      </thead>
      <tbody>
        {righe.map((r) => (
          <tr key={`${r.id}:${r.zone ?? ""}`} className="border-b border-line last:border-0">
            <td className="px-4 py-2">
              {r.id}
              {r.zone ? <span className="opacity-60"> ({r.zone})</span> : null}
              {r.nota ? <div className="text-[10px] opacity-60 mt-0.5">{r.nota}</div> : null}
            </td>
            <td className="px-4 py-2 opacity-70">{r.module ?? "—"}</td>
            <td className="px-4 py-2">{formattaData(r.updated_at)}</td>
            <td className={r.obsoleta ? "px-4 py-2 text-amber-700 dark:text-amber-400 font-semibold" : "px-4 py-2"}>
              {formattaOre(r.oreTrascorse)}
            </td>
            <td className="px-4 py-2 opacity-60">{r.sogliaOre} h</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
