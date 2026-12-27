import { Resend } from "resend";
import type { StatoFonte } from "@/lib/freschezza";

// Modulo di contatto (24/11/2026, richiesto dall'utente: "Crea un modulo
// di contatto che spedisca a questa mail", info@monitor.fvg.it) — vedi
// app/api/contatti/route.ts per la route che usa questo file e
// components/ContattiForm.tsx per il modulo.
//
// SOSTITUITO SMTP/Tophost con Resend (27/12/2026, richiesto dall'utente
// dopo giorni di tentativi falliti con la casella SMTP di Tophost:
// `535 5.7.8 authentication failed`, identico con host/porta/utente/
// password cambiati più volte, password e webmail verificate separate.
// Causa più probabile: Tophost rifiuta l'autenticazione SMTP quando
// arriva da IP di cloud provider come Vercel — un blocco lato loro, non
// risolvibile da qui). Resend invia via API HTTPS con un solo API key,
// non via SMTP: elimina del tutto questa classe di problema. La casella
// info@monitor.fvg.it continua a funzionare come sempre per RICEVERE
// posta (niente toccato lì, è ancora gestita da Tophost) — cambia solo
// il sistema che SPEDISCE i messaggi del modulo di contatto e gli
// avvisi di obsolescenza.
//
// RESEND_API_KEY: generato dall'utente sul proprio account Resend
// (Dashboard → API Keys), da impostare SOLO come variabile d'ambiente
// su Vercel (Settings → Environment Variables), mai committato. Vedi
// .env.example per il link alla guida.
//
// RESEND_MITTENTE: indirizzo "from" verificato su Resend — deve essere
// su un dominio verificato lì (Dashboard → Domains), NON direttamente
// info@monitor.fvg.it: Resend consiglia di verificare un sottodominio
// dedicato all'invio (es. invii.monitor.fvg.it) invece del dominio
// principale, proprio per non toccare i record MX esistenti di
// Tophost che gestiscono la posta IN ENTRATA — i due sistemi (Resend
// per inviare, Tophost per ricevere) convivono senza conflitti solo
// se l'invio passa da un sottodominio separato. Se questa variabile
// manca, si usa un indirizzo di fallback sul dominio di test di Resend
// (onboarding@resend.dev) che funziona subito senza verifica ma SOLO
// per test: Resend lo consegna in modo affidabile solo all'indirizzo
// con cui ti sei registrato, non va bene per il traffico reale del
// modulo di contatto — va sostituito con un mittente verificato prima
// di un uso reale.
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const MITTENTE = process.env.RESEND_MITTENTE || "FVG Monitor <onboarding@resend.dev>";

// Destinatario del modulo — fisso al valore comunicato dall'utente, ma
// sovrascrivibile senza toccare il codice se in futuro cambierà casella
// (es. per smistare temporaneamente altrove durante un cambio provider).
const DESTINATARIO = process.env.CONTATTI_EMAIL_DESTINATARIO || "info@monitor.fvg.it";

// Avviso di obsolescenza dati (29/11/2026, richiesto dall'utente) — vedi
// lib/freschezza.ts e app/api/cron/controllo-obsolescenza/route.ts.
// Destinatario facoltativamente distinto da quello del modulo di contatto
// sopra (stesso indirizzo di default, info@monitor.fvg.it, scelto
// dall'utente anche per questo avviso — ma con una propria variabile
// d'ambiente così in futuro si potrà smistare altrove senza toccare
// anche il modulo di contatto).
const DESTINATARIO_OBSOLESCENZA = process.env.MONITORAGGIO_EMAIL_DESTINATARIO || DESTINATARIO;

export class ConfigurazioneMailMancante extends Error {}

function creaClient(): Resend {
  if (!RESEND_API_KEY) {
    throw new ConfigurazioneMailMancante(
      "RESEND_API_KEY non impostata — vedi .env.example"
    );
  }
  return new Resend(RESEND_API_KEY);
}

export async function inviaMessaggioContatto(params: { nome: string; email: string; messaggio: string }) {
  const { nome, email, messaggio } = params;
  const resend = creaClient();

  // Il mittente del modulo (nome + email) va in `replyTo`, così chi
  // riceve il messaggio può semplicemente premere "Rispondi" e scrivere
  // direttamente alla persona che ha compilato il modulo, invece che
  // alla casella info@ stessa — stesso comportamento di quando si usava
  // SMTP/Tophost, solo il trasporto è cambiato.
  const { error } = await resend.emails.send({
    from: MITTENTE,
    to: DESTINATARIO,
    replyTo: `${nome} <${email}>`,
    subject: `Nuovo messaggio dal modulo di contatto — ${nome}`,
    text: `Nome: ${nome}\nEmail: ${email}\n\nMessaggio:\n${messaggio}`,
    html: `
      <p><strong>Nome:</strong> ${escapeHtml(nome)}</p>
      <p><strong>Email:</strong> ${escapeHtml(email)}</p>
      <p><strong>Messaggio:</strong></p>
      <p>${escapeHtml(messaggio).replace(/\n/g, "<br>")}</p>
      <hr>
      <p style="color:#888;font-size:12px">Inviato dal modulo di contatto di FVG Monitor.</p>
    `,
  });

  if (error) {
    // Stesso trattamento di un errore SMTP di prima: propagato come
    // eccezione così che app/api/contatti/route.ts lo registri nei log
    // del server (vedi commento lì) senza mostrarne il dettaglio al
    // visitatore.
    throw new Error(`Resend: invio fallito — ${error.name}: ${error.message}`);
  }
}

// Invia UN SOLO riepilogo (non una mail per fonte) quando il Vercel Cron
// Job app/api/cron/controllo-obsolescenza/route.ts trova almeno una fonte
// dati obsoleta — mai chiamata se `fontiObsolete` è vuoto (nessun "tutto
// ok" quotidiano, scelta esplicita dell'utente: "Solo se c'è un
// problema").
export async function inviaAvvisoObsolescenza(fontiObsolete: StatoFonte[]) {
  if (fontiObsolete.length === 0) return;
  const resend = creaClient();

  const righe = fontiObsolete.map((f) => {
    const zona = f.zone ? ` (${f.zone})` : "";
    const ore = f.oreTrascorse.toFixed(1);
    return { id: f.id, zona, modulo: f.module ?? "—", ore, soglia: f.sogliaOre };
  });

  const testo = righe
    .map((r) => `- ${r.id}${r.zona} [${r.modulo}]: fermo da ${r.ore} ore (soglia: ${r.soglia} ore)`)
    .join("\n");

  const html = righe
    .map(
      (r) =>
        `<tr><td style="padding:4px 10px;border-bottom:1px solid #eee">${escapeHtml(r.id)}${escapeHtml(
          r.zona
        )}</td><td style="padding:4px 10px;border-bottom:1px solid #eee">${escapeHtml(
          r.modulo
        )}</td><td style="padding:4px 10px;border-bottom:1px solid #eee">${r.ore} h (soglia ${r.soglia} h)</td></tr>`
    )
    .join("\n");

  const { error } = await resend.emails.send({
    from: MITTENTE,
    to: DESTINATARIO_OBSOLESCENZA,
    subject: `FVG Monitor: ${fontiObsolete.length} ${
      fontiObsolete.length === 1 ? "fonte dati obsoleta" : "fonti dati obsolete"
    }`,
    text: `Le seguenti fonti dati non si aggiornano da più del previsto:\n\n${testo}\n\nDettagli completi: /admin/dati`,
    html: `
      <p>Le seguenti fonti dati non si aggiornano da più del previsto:</p>
      <table style="border-collapse:collapse;font-family:monospace;font-size:13px">
        <thead>
          <tr>
            <th style="text-align:left;padding:4px 10px;border-bottom:2px solid #333">Fonte</th>
            <th style="text-align:left;padding:4px 10px;border-bottom:2px solid #333">Modulo</th>
            <th style="text-align:left;padding:4px 10px;border-bottom:2px solid #333">Da quanto</th>
          </tr>
        </thead>
        <tbody>${html}</tbody>
      </table>
      <p style="color:#888;font-size:12px">Dettagli completi nella pagina /admin/dati del sito.</p>
    `,
  });

  if (error) {
    throw new Error(`Resend: invio fallito — ${error.name}: ${error.message}`);
  }
}

// Scappatoia minima per i 5 caratteri HTML rilevanti — il messaggio
// arriva da un form pubblico, va trattato come testo non fidato quando
// finisce dentro il corpo HTML dell'email (altrimenti chiunque potrebbe
// iniettare markup nell'email ricevuta dal webmaster).
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
