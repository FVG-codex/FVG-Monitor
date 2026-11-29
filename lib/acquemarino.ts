import dati from "@/lib/data/acque-marino-costiere.json";

// Ambiente → Qualità delle acque → Acque marino-costiere e di
// transizione (29/11/2026, richiesto dall'utente dopo aver scelto
// questo filone tra quelli ancora aperti in "Idee future"). Dataset
// STATICO fornito dall'utente (CSV esportato da
// dati.friuliveneziagiulia.it, dataset Socrata "Acqua - Acque di
// classificazione Superficiali marino-costiere e di transizione", id
// `qcsf-bwk5`, 277.147 righe) — stesso pattern di dato statico già
// usato per Siti inquinati/Cliniche/Dentisti/Veterinari: nessun
// ingestX()/Supabase, un unico file JSON già condensato (57 punti,
// ~60KB) importato direttamente nel bundle, non le 277.147 righe
// grezze del CSV originale (65MB — la condensazione è stata fatta
// offline con uno script Python, non a runtime).
//
// **Accesso al dominio bloccato anche questa volta** (stesso
// `ROBOTS_UNREACHABLE`/`robots_disallowed` già visto per altri dataset
// di questo portale, stavolta su dominio e www. entrambi) — sbloccato
// dall'utente con un export CSV diretto, come già fatto per Siti
// inquinati.
//
// **Scelta di scope confermata con l'utente (AskUserQuestion)**: il
// dataset grezzo ha 368 parametri chimici distinti per punto (da
// nutrienti di base a pesticidi/IPA/composti organostannici, pannelli
// che vanno da 1 a 267 sostanze per singolo prelievo) — mostrare tutto
// avrebbe prodotto una tabella illeggibile. Si mostrano **solo i 5
// parametri "standard"** (Fosforo totale, Fosfati, Ammonio, Nitrati,
// Nitriti: gli unici testati in quasi ogni prelievo su quasi tutti i
// punti, comprensibili senza nozioni di chimica) e **nessuna
// classificazione sintetica "buono/scarso"**: solo l'ultimo valore
// grezzo rilevato per ciascuno dei 5, con la propria data e unità di
// misura — niente calcolo né giudizio secondo le soglie normative
// (D.Lgs. 152/2006/direttiva quadro acque), troppo lavoro e troppo
// rischio di sbagliare per questo primo giro. 11 punti su 57 non hanno
// MAI una lettura di nessuno dei 5 parametri standard (vengono
// monitorati solo per sostanze chimiche specifiche) — gestito in
// pagina con un messaggio dedicato, non nascosto.
//
// **Scoperta in fase di verifica**: diversi punti sono fermi da anni
// (10 punti su 57 hanno l'ultima rilevazione tra il 2010 e il 2022,
// non nel 2024/2025) — probabili stazioni dismesse. Ogni punto mostra
// sempre la data della sua ultima visita in assoluto
// (`ultimaVisitaGenerale`), e la pagina segnala visivamente quando è
// vecchia di anni, stesso principio di trasparenza già seguito altrove
// in questo progetto (mai far sembrare "live" un dato fermo da anni).
//
// **Pulizia dati fatta in fase di condensazione (script Python, non
// qui)**: (1) l'etichetta `Matrice` arrivava in 4 varianti di
// formattazione per le stesse 2 categorie ("CW - Marino costiere" /
// "CW-Marino Costiere" / "TW - Transizione" / "TW-Transizione") —
// normalizzata a `marino_costiere`/`transizione`; (2) le coordinate
// arrivavano con la virgola come separatore decimale (locale italiano,
// es. "45,72943") — convertite in numeri con il punto; (3) **57 righe,
// tutte sul parametro "Nitrati" e tutte con Data tra gennaio e
// febbraio 2023, avevano un "Risultato" palesemente corrotto** (es.
// "7.861.287.472" invece di un numero semplice — più di un punto
// decimale, valori implausibili per un nitrato in mg/l) — scartate,
// usata la lettura valida più recente successiva per quei 24 punti
// (tutti con almeno 15 altre letture valide dello stesso parametro,
// nessun punto rimasto senza dato per questo); (4) alcuni punti hanno
// cambiato nel tempo l'etichetta di comune/corpo idrico associata
// (es. stesso codice punto con "Porto Buso - Fossalon" in anni diversi
// da "Porto Buso - S. Andrea") — qui si usa sempre l'etichetta della
// riga più recente, non la prima incontrata.
//
// **Nessuna coordinata mancante**: a differenza di Siti inquinati,
// questo dataset ha LAT_WGS84/LON_WGS84 dirette per ogni punto — pagina
// con mappa, come Farmacie/Cliniche/Dentisti/Veterinari/Supermercati,
// non solo elenco/tabella.
//
// **Primo di 3 dataset della stessa famiglia "Qualità delle acque"**
// (vedi QualitaAcquePage.tsx): acque superficiali interne (~960.000
// righe) e acque sotterranee (~519.000 righe) restano da fare, un
// dataset alla volta come deciso con l'utente — stesso metodo di
// verifica-prima-di-costruire da ripetere per ciascuno quando arriva
// il campione.

export type MatriceAcqua = "marino_costiere" | "transizione";

// Solo i 5 parametri "standard" scelti con l'utente (vedi commento
// sopra) — gli altri 363 osservati nel dataset grezzo non sono
// rappresentati qui.
export type ChiaveParametroStandard = "fosforoTotale" | "fosfati" | "ammonio" | "nitrati" | "nitriti";

export const PARAMETRI_STANDARD: ChiaveParametroStandard[] = [
  "fosforoTotale",
  "fosfati",
  "ammonio",
  "nitrati",
  "nitriti",
];

export type ValoreParametroStandard = {
  chiave: ChiaveParametroStandard;
  // Mai convertito in numero: lo stesso parametro può arrivare con
  // un'unità di misura diversa a seconda dell'anno/laboratorio (es.
  // Fosforo totale: "mg/l P" su 4067 letture ma "µg/l P" su altre 373)
  // — ogni valore resta testo accompagnato dalla propria unità, nessun
  // confronto/calcolo tra letture diverse. Il prefisso "<" indica un
  // valore sotto il limite di rilevazione strumentale (vedi
  // `sottoLimiteRilevazione`), non un numero negativo.
  valore: string;
  sottoLimiteRilevazione: boolean;
  unitaMisura: string;
  data: string; // ISO (yyyy-mm-dd)
};

export type PuntoAcquaMarina = {
  id: string; // CodicePunto ufficiale (es. "ITA06TEU301")
  comune: string;
  corpoIdrico: string;
  matrice: MatriceAcqua;
  lat: number;
  lon: number;
  ultimaVisitaGenerale: string; // ISO — data dell'ultimo prelievo in assoluto in questo punto, qualunque parametro
  parametri: ValoreParametroStandard[]; // solo i parametri standard con almeno una lettura; array vuoto se nessuno dei 5 è mai stato testato qui
};

type RecordGrezzo = {
  id: string;
  comune: string;
  corpoIdrico: string;
  matrice: MatriceAcqua;
  lat: number;
  lon: number;
  ultimaVisitaGenerale: string;
  parametri: ValoreParametroStandard[];
};

export const PUNTI_ACQUA_MARINA: PuntoAcquaMarina[] = (dati.punti as RecordGrezzo[]).map((r) => ({ ...r }));

// Una stazione viene segnalata come "ferma da tempo" se l'ultima visita
// risale a più di 2 anni fa — soglia arbitraria ma generosa (il
// programma di monitoraggio normale qui prevede più visite all'anno),
// scelta solo per distinguere le stazioni probabilmente dismesse (10 su
// 57 risalgono al 2010-2022) da quelle in corso (resto al 2024/2025).
const DUE_ANNI_MS = 2 * 365 * 24 * 60 * 60 * 1000;

export function ultimaVisitaFerma(ultimaVisitaGenerale: string, adesso: Date = new Date()): boolean {
  const dt = new Date(`${ultimaVisitaGenerale}T12:00:00Z`);
  return adesso.getTime() - dt.getTime() > DUE_ANNI_MS;
}
