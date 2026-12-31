// Modulo "Social" (18/11/2026) — registro dei tipi di post programmati.
// Per aggiungere un nuovo tipo: creare lib/social/<nome>.tsx che
// implementa GeneratoreSocial, registrarlo qui e aggiungerlo a
// PROGRAMMA in scripts/social-publish.mjs (orario + piattaforme).

import { meteoDomani, meteoMattino } from "./meteoMattino";
import { terremoto } from "./terremoto";
import { eventiOggi } from "./eventiOggi";
import { farmacieTurno } from "./farmacieTurno";
import type { GeneratoreSocial } from "./tipi";

export const GENERATORI: Record<string, GeneratoreSocial<any>> = {
  [meteoMattino.tipo]: meteoMattino,
  [meteoDomani.tipo]: meteoDomani,
  [terremoto.tipo]: terremoto,
  [eventiOggi.tipo]: eventiOggi,
  [farmacieTurno.tipo]: farmacieTurno,
};

export function urlSitoPubblico(origineRichiesta: string): string {
  return (process.env.SOCIAL_SITE_URL || origineRichiesta).replace(/\/$/, "");
}
