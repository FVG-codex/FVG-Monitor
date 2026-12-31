// Modulo "Social" (31/12/2026) — domeniche e festività nazionali, per i
// post che escono solo in quei giorni (farmacie di turno).
//
// Solo le festività nazionali: i santi patroni locali (es. San Giusto a
// Trieste il 3 novembre) non sono festivi per tutta la regione e restano
// fuori di proposito.

/** Festività fisse, "MM-DD". */
const FISSE = new Set([
  "01-01", // Capodanno
  "01-06", // Epifania
  "04-25", // Liberazione
  "05-01", // Festa del lavoro
  "06-02", // Festa della Repubblica
  "08-15", // Ferragosto
  "11-01", // Ognissanti
  "12-08", // Immacolata
  "12-25", // Natale
  "12-26", // Santo Stefano
]);

/** Domenica di Pasqua (calendario gregoriano, algoritmo di Meeus/Jones/Butcher), "YYYY-MM-DD". */
export function pasqua(anno: number): string {
  const a = anno % 19;
  const b = Math.floor(anno / 100);
  const c = anno % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31);
  const giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anno}-${String(mese).padStart(2, "0")}-${String(giorno).padStart(2, "0")}`;
}

function piuUnGiorno(giorno: string): string {
  const [a, m, g] = giorno.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, g + 1, 12)).toISOString().slice(0, 10);
}

/** Nome della festività, o null. `giorno` = "YYYY-MM-DD". */
export function festivita(giorno: string): string | null {
  const nomi: Record<string, string> = {
    "01-01": "Capodanno",
    "01-06": "Epifania",
    "04-25": "Festa della Liberazione",
    "05-01": "Festa del lavoro",
    "06-02": "Festa della Repubblica",
    "08-15": "Ferragosto",
    "11-01": "Ognissanti",
    "12-08": "Immacolata",
    "12-25": "Natale",
    "12-26": "Santo Stefano",
  };
  const md = giorno.slice(5);
  if (FISSE.has(md)) return nomi[md];
  const anno = Number(giorno.slice(0, 4));
  const p = pasqua(anno);
  if (giorno === p) return "Pasqua";
  if (giorno === piuUnGiorno(p)) return "Lunedì dell'Angelo";
  return null;
}

export function eDomenica(giorno: string): boolean {
  const [a, m, g] = giorno.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, g, 12)).getUTCDay() === 0;
}

export function domenicaOFestivo(giorno: string): boolean {
  return eDomenica(giorno) || festivita(giorno) !== null;
}
