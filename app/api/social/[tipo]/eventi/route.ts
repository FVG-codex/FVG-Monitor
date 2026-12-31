// Modulo "Social" (27/12/2026) — eventi candidati per i post "a evento".
//
//   GET /api/social/<tipo>/eventi?finestraOre=3&minimo=2.5[&demo=1]
//
// Usata da scripts/social-publish.mjs (voce EVENTI): restituisce gli
// eventi delle ultime `finestraOre` ore con intensità ≥ `minimo` (per i
// terremoti: magnitudo). Lo script poi controlla il registro social_post
// e pubblica solo quelli nuovi. Testi e card del singolo evento sono su
// /api/social/<tipo>?evento=<id> e /api/social/<tipo>/immagine?evento=<id>.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const revalidate = 0;
export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { GENERATORI } from "@/lib/social";

export async function GET(req: NextRequest, { params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  const generatore = GENERATORI[tipo];
  if (!generatore?.elencaEventi) {
    return NextResponse.json({ errore: `Tipo sconosciuto o senza eventi: ${tipo}` }, { status: 404 });
  }
  const finestraOre = Math.min(Math.max(Number(req.nextUrl.searchParams.get("finestraOre") ?? 3), 0.5), 24 * 30);
  const minimo = Number(req.nextUrl.searchParams.get("minimo") ?? 0);
  const demo = req.nextUrl.searchParams.get("demo") === "1";

  try {
    const eventi = await generatore.elencaEventi({ demo, finestraOre, minimo });
    return NextResponse.json({ tipo: generatore.tipo, eventi }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ errore: (err as Error).message }, { status: 502 });
  }
}
