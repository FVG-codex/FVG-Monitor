// Modulo "Social" (18/11/2026) — tipi condivisi tra le route
// app/api/social/[tipo]/… e i singoli generatori di contenuto
// (lib/social/meteoMattino.ts, …). Lo script di pubblicazione
// (scripts/social-publish.mjs) legge il JSON prodotto da queste route:
// se si cambia la forma di ContenutoSocial va aggiornato anche lì.
//
// `JSX` importato esplicitamente (31/12/2026, upgrade a Next 15/React
// 19): i tipi di React 19 non dichiarano più il namespace `JSX` come
// ambientale globale, va importato da "react" dove serve.
import type { JSX } from "react";

export type TestiPerPiattaforma = {
  /** Didascalia Telegram in HTML (parse_mode=HTML), max 1024 caratteri. */
  telegram: string;
  /** Testo del post Facebook (testo semplice, il link è cliccabile). */
  facebook: string;
  /** Didascalia Instagram (testo semplice, link non cliccabili → "link in bio"). */
  instagram: string;
  /** Testo per il canale WhatsApp (*grassetto*, _corsivo_), inviato come bozza. */
  whatsapp: string;
};

export type ContenutoSocial = {
  tipo: string;
  /** Giorno locale (Europe/Rome) a cui si riferisce il post, YYYY-MM-DD. */
  giorno: string;
  /** false = dati non ancora disponibili o troppo vecchi: lo script riproverà più tardi. */
  pronto: boolean;
  /**
   * true = oggi questo post non è previsto (es. farmacie di turno in un
   * giorno feriale): lo script lo salta in silenzio, senza avvisi né
   * tentativi. Diverso da `pronto: false`, che vuol dire "dati non ancora
   * disponibili, riprova".
   */
  salta?: boolean;
  motivo?: string;
  testi: TestiPerPiattaforma;
  /**
   * Post con più immagini (carosello, dal 28/12/2026: eventi per
   * provincia): identificativi delle card, nell'ordine, da chiedere a
   * /api/social/<tipo>/immagine?card=<id>. Assente = una sola immagine.
   */
  immagini?: string[];
};

/** Un evento candidato alla pubblicazione (post "a evento", es. terremoti). */
export type EventoSocial = {
  /** Identificativo stabile dell'evento alla fonte (es. eventId INGV). */
  id: string;
  /** ISO, istante dell'evento. */
  quando: string;
  /** Valore confrontato con le soglie per piattaforma (es. magnitudo). */
  intensita: number;
  descrizione: string;
};

/**
 * Ogni tipo di post implementa questa interfaccia. I post programmati
 * (meteo) usano `giorno`; quelli a evento (dal 27/12/2026, terremoti)
 * hanno anche `elencaEventi` e ricevono `evento` = id dell'evento.
 */
export type GeneratoreSocial<D> = {
  tipo: string;
  /** Solo post a evento: eventi recenti candidati (ultime `finestraOre`, intensità ≥ `minimo`). */
  elencaEventi?(opzioni: { demo: boolean; finestraOre: number; minimo: number }): Promise<EventoSocial[]>;
  /** Carica i dati (da Supabase o, con demo=true, dati di esempio). */
  caricaDati(opzioni: { demo: boolean; giorno: string; evento?: string; anteprima?: boolean }): Promise<D>;
  /** Testi per le piattaforme + verifica che i dati siano pronti. */
  contenuto(dati: D, opzioni: { giorno: string; urlSito: string }): ContenutoSocial;
  /** JSX della card 1080×1350 (4:5), renderizzato con next/og. */
  card(dati: D, opzioni: { giorno: string; card?: string }): JSX.Element;
};
