// =====================================================================
// FVG MONITOR — pubblicazione automatica sui social (18/11/2026)
// =====================================================================
//
// Eseguito da .github/workflows/social.yml ogni 15 minuti nella fascia
// oraria in cui ci sono post programmati. Nessuna dipendenza npm: solo
// fetch/FormData nativi di Node 22, così il workflow non deve fare
// `npm install`.
//
// Flusso per ogni voce di PROGRAMMA:
//   1. è il momento? (orario locale Europe/Rome, gestisce da solo il
//      cambio ora legale/solare — il cron di GitHub è in UTC e spesso
//      in ritardo di qualche minuto, per questo c'è una "finestra")
//   2. già pubblicato oggi? → registro su Supabase, tabella social_post
//      (supabase/social.sql). Le piattaforme già riuscite non vengono
//      mai ripubblicate; quelle fallite si ritentano al giro dopo.
//   3. testi da GET {SITO}/api/social/<tipo>, card JPEG da
//      {SITO}/api/social/<tipo>/immagine (app/api/social/…).
//   4. pubblicazione su Telegram, Facebook, Instagram + bozza WhatsApp
//      inviata in privato su Telegram (il canale WhatsApp non ha API
//      ufficiali: la bozza si inoltra a mano dal telefono).
//
// Dal 27/12/2026 ci sono anche i post "a evento" (voce EVENTI, per ora i
// terremoti): a ogni giro lo script chiede al sito gli eventi recenti
// ({SITO}/api/social/<tipo>/eventi), pubblica quelli sopra soglia non
// ancora nel registro (id "<tipo>:<id evento>") e ignora gli altri. Per
// questo conviene avviare il workflow spesso (cron-job.org ogni 10 minuti):
// i post programmati fuori dalla loro finestra vengono comunque saltati.
//
// Le piattaforme senza credenziali vengono saltate (con un avviso): si
// può partire con il solo Telegram e aggiungere Meta in un secondo
// momento senza toccare il codice.
//
// Modalità (variabile SOCIAL_MODO, impostabile da "Run workflow"):
//   auto      (default) rispetta orari e registro
//   anteprima manda TUTTO solo nella chat privata di amministrazione,
//             ignora l'orario, non scrive nel registro → per le prove
//   forza     ignora l'orario ma rispetta il registro (niente doppioni)
// SOCIAL_TIPO: limita a un solo tipo (es. "meteo-mattino").
// SOCIAL_PIATTAFORME: limita a un elenco (es. "telegram,facebook").
// =====================================================================

/** Post programmati. `ora` = ora locale italiana, `finestraOre` = entro
 *  quanto tempo dopo l'orario il post ha ancora senso (oltre, si salta
 *  la giornata). Se aggiungi un orario fuori dalla fascia del cron in
 *  .github/workflows/social.yml, allarga anche quella. */
const PROGRAMMA = [
  {
    tipo: "meteo-mattino",
    ora: "07:30",
    finestraOre: 3,
    piattaforme: ["telegram", "facebook", "instagram", "whatsapp"],
  },
  // 28/12/2026 — eventi del giorno, carosello con una card per provincia
  {
    tipo: "eventi-oggi",
    ora: "12:00",
    finestraOre: 3,
    piattaforme: ["telegram", "facebook", "instagram", "whatsapp"],
  },
  // 31/12/2026 — farmacie di turno: solo la domenica e nei festivi
  // nazionali (lo decide il sito: negli altri giorni risponde salta: true).
  // Alle 9 e non il sabato sera: il dataset regionale contiene solo i
  // turni del giorno in corso e si aggiorna verso l'1 di notte.
  {
    tipo: "farmacie-turno",
    ora: "09:00",
    finestraOre: 3,
    piattaforme: ["telegram", "facebook", "instagram", "whatsapp"],
  },
  // 27/12/2026 — previsioni del giorno dopo, avviato da cron-job.org alle 19:30
  {
    tipo: "meteo-domani",
    ora: "19:30",
    finestraOre: 3,
    piattaforme: ["telegram", "facebook", "instagram", "whatsapp"],
  },
];

/** Post "a evento" (27/12/2026): pubblicati quando la fonte segnala un
 *  evento nuovo, non a un orario. Ogni evento ha la sua riga nel registro
 *  (id "<tipo>:<id evento>"), quindi non viene mai pubblicato due volte.
 *  `soglie`: intensità minima (per i terremoti la magnitudo) per
 *  piattaforma; sotto soglia quella piattaforma viene saltata.
 *  `finestraOre`: eventi più vecchi non vengono pubblicati (evita raffiche
 *  di post vecchi dopo un'interruzione o alla prima esecuzione).
 *  `silenzioNotturno`: tra le 23 e le 7 il post su Telegram arriva senza
 *  suono, salvo intensità ≥ `notificaSempreDa`. */
const EVENTI = [
  {
    tipo: "terremoto",
    soglie: { telegram: 2.5, whatsapp: 3.0, facebook: 3.0, instagram: 3.0 },
    finestraOre: 3,
    massimoPerGiro: 3,
    silenzioNotturno: true,
    notificaSempreDa: 4.0,
  },
];

const MAX_TENTATIVI = 6;
const FUSO = "Europe/Rome";

const env = process.env;
const SITO = (env.SOCIAL_SITE_URL || "https://monitor.fvg.it").replace(/\/$/, "");
const MODO = (env.SOCIAL_MODO || "auto").trim();
const FILTRO_TIPO = (env.SOCIAL_TIPO || "").trim();
const FILTRO_PIATTAFORME = (env.SOCIAL_PIATTAFORME || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
// Le due basi URL sono sovrascrivibili solo per i test locali con server finti
const GRAPH = `${env.META_GRAPH_BASE || "https://graph.facebook.com"}/${env.META_GRAPH_VERSION || "v23.0"}`;
const TELEGRAM_API = env.TELEGRAM_API_BASE || "https://api.telegram.org";
// Solo per i test locali: chiede al sito i dati di esempio (&demo=1)
const DEMO = env.SOCIAL_DEMO === "1" ? "&demo=1" : "";

// ---------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------

function oraLocale(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: FUSO,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return { giorno: `${p.year}-${p.month}-${p.day}`, minuti: Number(p.hour) * 60 + Number(p.minute) };
}

const minutiDa = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch con timeout e fino a 3 tentativi sugli errori di rete. Le GET
 * (sito, Supabase, stato Instagram) si ritentano sempre; le POST
 * (pubblicazioni) solo se la connessione non si è mai aperta
 * (ERRORI_CONNESSIONE), altrimenti si rischierebbe un post doppio. Il
 * messaggio d'errore dice quale indirizzo e quale causa di rete.
 */
// Errori di rete che avvengono PRIMA che la richiesta arrivi al server
// (connessione mai aperta): anche una POST si può ritentare senza rischio
// di post doppi. Il 27/12/2026 Telegram sendPhoto ha dato ETIMEDOUT in
// connessione due volte di fila dal server di GitHub, mentre il
// sendMessage subito dopo passava.
const ERRORI_CONNESSIONE = new Set([
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

async function fetchConTimeout(url, opzioni = {}, ms = 30_000) {
  const soloGet = !opzioni.method || opzioni.method === "GET";
  const tentativi = 3;
  for (let i = 1; ; i++) {
    try {
      return await fetch(url, { ...opzioni, signal: AbortSignal.timeout(ms) });
    } catch (err) {
      const codice = err.cause?.code ?? err.cause?.errors?.[0]?.code;
      const ritentabile = soloGet || ERRORI_CONNESSIONE.has(codice);
      const host = (() => {
        try {
          const u = new URL(url);
          // niente token nel messaggio (es. l'URL dell'API Telegram contiene quello del bot)
          return `${u.host}${u.pathname.replace(/\/bot[^/]+/, "/bot***")}`;
        } catch {
          return "indirizzo non valido";
        }
      })();
      const causa = codice || err.cause?.message || err.name;
      if (!ritentabile || i >= tentativi) throw new Error(`${err.message} (${host}: ${causa})`);
      console.warn(`Errore di rete verso ${host} (${causa}), nuovo tentativo ${i + 1}/${tentativi}`);
      await attendi(2000 * i);
    }
  }
}

function piattaformaConfigurata(p) {
  switch (p) {
    case "telegram":
      return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHANNEL_ID);
    case "whatsapp": // bozza inviata in privato su Telegram
      return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_ADMIN_CHAT_ID);
    case "facebook":
      return Boolean(env.META_PAGE_ID && env.META_PAGE_TOKEN);
    case "instagram":
      return Boolean(env.META_IG_USER_ID && env.META_PAGE_TOKEN);
    default:
      return false;
  }
}

// ---------------------------------------------------------------------
// Registro su Supabase (REST diretto, niente supabase-js)
// ---------------------------------------------------------------------

function intestazioniSupabase() {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
  };
}

async function leggiRegistro(id) {
  const res = await fetchConTimeout(
    `${env.SUPABASE_URL}/rest/v1/social_post?id=eq.${encodeURIComponent(id)}&select=*`,
    { headers: intestazioniSupabase() }
  );
  if (!res.ok) throw new Error(`Lettura social_post fallita (HTTP ${res.status}): ${await res.text()}`);
  const righe = await res.json();
  return righe[0] ?? null;
}

async function scriviRegistro(riga) {
  const res = await fetchConTimeout(`${env.SUPABASE_URL}/rest/v1/social_post`, {
    method: "POST",
    headers: { ...intestazioniSupabase(), Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...riga, aggiornato_il: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(`Scrittura social_post fallita (HTTP ${res.status}): ${await res.text()}`);
}

// ---------------------------------------------------------------------
// Telegram
// ---------------------------------------------------------------------

async function telegram(metodo, corpo) {
  const res = await fetchConTimeout(`${TELEGRAM_API}/bot${env.TELEGRAM_BOT_TOKEN}/${metodo}`, {
    method: "POST",
    body: corpo,
    ...(corpo instanceof FormData ? {} : { headers: { "Content-Type": "application/json" } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`Telegram ${metodo}: ${json.description ?? `HTTP ${res.status}`}`);
  return json.result;
}

/** Foto (caricata come file, non come URL) + testo. Se il testo supera il
 *  limite delle didascalie (1024) va in un messaggio separato. */
async function telegramFotoETesto(chatId, jpeg, testo, parseMode, silenzioso = false) {
  const form = new FormData();
  form.append("chat_id", chatId);
  if (silenzioso) form.append("disable_notification", "true");
  form.append("photo", new Blob([jpeg], { type: "image/jpeg" }), "fvg-monitor.jpg");
  const inDidascalia = testo.length <= 1024;
  if (inDidascalia) {
    form.append("caption", testo);
    if (parseMode) form.append("parse_mode", parseMode);
  }
  const foto = await telegram("sendPhoto", form);
  if (!inDidascalia) {
    await telegram(
      "sendMessage",
      JSON.stringify({
        chat_id: chatId,
        text: testo,
        ...(silenzioso ? { disable_notification: true } : {}),
        ...(parseMode ? { parse_mode: parseMode } : {}),
        link_preview_options: { is_disabled: true },
      })
    );
  }
  return foto;
}

/** Telegram: album (sendMediaGroup, max 10 foto), didascalia sulla prima foto. */
async function telegramAlbum(chatId, jpegs, testo, parseMode, silenzioso = false) {
  const form = new FormData();
  form.append("chat_id", chatId);
  if (silenzioso) form.append("disable_notification", "true");
  const inDidascalia = testo && testo.length <= 1024;
  const media = jpegs.map((_, i) => ({
    type: "photo",
    media: `attach://foto${i}`,
    ...(i === 0 && inDidascalia ? { caption: testo, ...(parseMode ? { parse_mode: parseMode } : {}) } : {}),
  }));
  form.append("media", JSON.stringify(media));
  jpegs.forEach((j, i) => form.append(`foto${i}`, new Blob([j], { type: "image/jpeg" }), `fvg-monitor-${i + 1}.jpg`));
  const messaggi = await telegram("sendMediaGroup", form);
  if (testo && !inDidascalia) {
    await telegram(
      "sendMessage",
      JSON.stringify({ chat_id: chatId, text: testo, ...(parseMode ? { parse_mode: parseMode } : {}), link_preview_options: { is_disabled: true }, ...(silenzioso ? { disable_notification: true } : {}) })
    );
  }
  return messaggi[0];
}

/** Una o più immagini: foto singola o album. */
async function telegramImmagini(chatId, jpegs, testo, parseMode, silenzioso = false) {
  return jpegs.length > 1 ? telegramAlbum(chatId, jpegs, testo, parseMode, silenzioso) : telegramFotoETesto(chatId, jpegs[0], testo, parseMode, silenzioso);
}

async function avvisaAdmin(testo) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_ADMIN_CHAT_ID) return;
  try {
    await telegram(
      "sendMessage",
      JSON.stringify({ chat_id: env.TELEGRAM_ADMIN_CHAT_ID, text: testo, link_preview_options: { is_disabled: true } })
    );
  } catch (err) {
    console.warn(`Avviso admin non inviato: ${err.message}`);
  }
}

// ---------------------------------------------------------------------
// Meta (Facebook Pagina + Instagram) — Graph API
// ---------------------------------------------------------------------

async function graph(percorso, parametri, metodo = "POST") {
  const query = new URLSearchParams({ ...parametri, access_token: env.META_PAGE_TOKEN });
  const res =
    metodo === "GET"
      ? await fetchConTimeout(`${GRAPH}/${percorso}?${query}`)
      : await fetchConTimeout(`${GRAPH}/${percorso}`, { method: "POST", body: query });
  const json = await res.json().catch(() => ({}));
  if (json.error) {
    const e = json.error;
    // code 190 copre sia il token scaduto/revocato sia quello copiato male
    // ("Malformed access token", visto il 27/12/2026): messaggi distinti
    const malformato = /malformed/i.test(e.message ?? "");
    const scaduto =
      e.code === 190
        ? malformato
          ? " — TOKEN NON VALIDO: il secret META_PAGE_TOKEN non contiene il token intero (virgolette, spazi o copia troncata?)"
          : " — TOKEN SCADUTO O REVOCATO, va rigenerato (docs/social.md)"
        : "";
    throw new Error(`Meta ${percorso}: ${e.message} (code ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ""})${scaduto}`);
  }
  if (!res.ok) throw new Error(`Meta ${percorso}: HTTP ${res.status}`);
  return json;
}

async function pubblicaFacebook(urlImmagine, testo) {
  const r = await graph(`${env.META_PAGE_ID}/photos`, { url: urlImmagine, message: testo, published: "true" });
  return r.post_id ?? r.id;
}

/** Il contenitore Instagram va elaborato da Meta prima di poterlo pubblicare. */
async function attendiContenitore(idContenitore) {
  for (let i = 0; i < 12; i++) {
    const s = await graph(idContenitore, { fields: "status_code,status" }, "GET");
    if (s.status_code === "FINISHED") return;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
      throw new Error(`Instagram: contenitore in stato ${s.status_code} (${s.status ?? "nessun dettaglio"})`);
    }
    await attendi(5000);
  }
}

async function pubblicaInstagram(urlImmagine, testo) {
  const contenitore = await graph(`${env.META_IG_USER_ID}/media`, { image_url: urlImmagine, caption: testo });
  await attendiContenitore(contenitore.id);
  const pubblicato = await graph(`${env.META_IG_USER_ID}/media_publish`, { creation_id: contenitore.id });
  return pubblicato.id;
}

// --- Post con più immagini (28/12/2026, eventi per provincia) -----------

/** Instagram: un contenitore per immagine (is_carousel_item), poi il CAROUSEL con la didascalia. */
async function pubblicaInstagramCarosello(urlImmagini, testo) {
  const figli = [];
  for (const url of urlImmagini) {
    const c = await graph(`${env.META_IG_USER_ID}/media`, { image_url: url, is_carousel_item: "true" });
    figli.push(c.id);
  }
  for (const id of figli) await attendiContenitore(id);
  const carosello = await graph(`${env.META_IG_USER_ID}/media`, { media_type: "CAROUSEL", children: figli.join(","), caption: testo });
  await attendiContenitore(carosello.id);
  const pubblicato = await graph(`${env.META_IG_USER_ID}/media_publish`, { creation_id: carosello.id });
  return pubblicato.id;
}

/** Facebook: foto caricate non pubblicate, poi un unico post sulla Pagina che le allega tutte. */
async function pubblicaFacebookAlbum(urlImmagini, testo) {
  const foto = [];
  for (const url of urlImmagini) {
    const r = await graph(`${env.META_PAGE_ID}/photos`, { url, published: "false" });
    foto.push(r.id);
  }
  const parametri = { message: testo };
  foto.forEach((id, i) => (parametri[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
  const post = await graph(`${env.META_PAGE_ID}/feed`, parametri);
  return post.id;
}

// ---------------------------------------------------------------------
// Un post
// ---------------------------------------------------------------------

/** `query`: "giorno=YYYY-MM-DD" per i post programmati, più "&evento=<id>" per quelli a evento. */
async function caricaContenuto(tipo, query) {
  const res = await fetchConTimeout(`${SITO}/api/social/${tipo}?${query}${DEMO}`);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(`Contenuto ${tipo}: HTTP ${res.status} ${json?.errore ?? ""}`);
  return json;
}

async function caricaImmagine(urlImmagine) {
  const res = await fetchConTimeout(urlImmagine, {}, 60_000);
  const tipo = res.headers.get("content-type") ?? "";
  if (!res.ok || !tipo.startsWith("image/jpeg")) {
    throw new Error(`Immagine non generata (HTTP ${res.status}, ${tipo}): ${(await res.text()).slice(0, 300)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** `jpegs` e `urlImmagini`: una sola immagine o le card di un carosello, nell'ordine. */
async function pubblicaSu(piattaforma, { contenuto, jpegs, urlImmagini, id, silenzioso }) {
  const t = contenuto.testi;
  const carosello = urlImmagini.length > 1;
  switch (piattaforma) {
    case "telegram": {
      const r = await telegramImmagini(env.TELEGRAM_CHANNEL_ID, jpegs, t.telegram, "HTML", silenzioso);
      return String(r.message_id);
    }
    case "facebook":
      return carosello ? pubblicaFacebookAlbum(urlImmagini, t.facebook) : pubblicaFacebook(urlImmagini[0], t.facebook);
    case "instagram":
      return carosello ? pubblicaInstagramCarosello(urlImmagini, t.instagram) : pubblicaInstagram(urlImmagini[0], t.instagram);
    case "whatsapp": {
      // Bozza: immagine/i + testo come messaggio a sé (senza formattazione
      // Telegram, così *grassetto* e _corsivo_ restano per WhatsApp).
      await telegramImmagini(
        env.TELEGRAM_ADMIN_CHAT_ID,
        jpegs,
        `📲 Bozza per il canale WhatsApp — ${id}\nInoltra ${carosello ? "le immagini" : "l'immagine"} e copia il testo del messaggio qui sotto.`,
        null
      );
      const m = await telegram(
        "sendMessage",
        JSON.stringify({ chat_id: env.TELEGRAM_ADMIN_CHAT_ID, text: t.whatsapp, link_preview_options: { is_disabled: true } })
      );
      return String(m.message_id);
    }
    default:
      throw new Error(`Piattaforma sconosciuta: ${piattaforma}`);
  }
}

/** URL delle immagini di un contenuto: una sola, o una per card del carosello. */
function urlImmaginiDi(contenuto, tipo, query, versione) {
  const base = `${SITO}/api/social/${tipo}/immagine?${query}${DEMO}&v=${versione}`;
  const card = contenuto.immagini ?? [];
  return card.length > 0 ? card.map((c) => `${base}&card=${encodeURIComponent(c)}`) : [base];
}

/** Piattaforme della voce, filtrate per SOCIAL_PIATTAFORME e credenziali. */
function piattaformeAttive(elenco, etichetta) {
  return elenco
    .filter((p) => !FILTRO_PIATTAFORME.length || FILTRO_PIATTAFORME.includes(p))
    .filter((p) => {
      if (piattaformaConfigurata(p)) return true;
      console.warn(`${etichetta} ${p}: credenziali mancanti, salto`);
      return false;
    });
}

/** Anteprima: card + i 4 testi solo nella chat privata, niente registro.
 *  `anteprima=1` chiede al sito di ignorare il calendario del post. */
async function inviaAnteprima(id, tipo, queryBase) {
  const query = `${queryBase}&anteprima=1`;
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_ADMIN_CHAT_ID) throw new Error("Anteprima: servono TELEGRAM_BOT_TOKEN e TELEGRAM_ADMIN_CHAT_ID");
  const contenuto = await caricaContenuto(tipo, query);
  if (!contenuto.pronto) {
    await avvisaAdmin(`👀 Anteprima ${id}: ${contenuto.salta ? "post non previsto oggi" : "dati non pronti"} — ${contenuto.motivo}`);
    return;
  }
  const jpegs = [];
  for (const url of urlImmaginiDi(contenuto, tipo, query, Date.now())) jpegs.push(await caricaImmagine(url));
  const admin = env.TELEGRAM_ADMIN_CHAT_ID;
  await telegramImmagini(admin, jpegs, `👀 ANTEPRIMA ${id} — così apparirà su Telegram:`, null);
  await telegram("sendMessage", JSON.stringify({ chat_id: admin, text: contenuto.testi.telegram, parse_mode: "HTML", link_preview_options: { is_disabled: true } }));
  await telegram("sendMessage", JSON.stringify({ chat_id: admin, text: `— Facebook —\n\n${contenuto.testi.facebook}`, link_preview_options: { is_disabled: true } }));
  await telegram("sendMessage", JSON.stringify({ chat_id: admin, text: `— Instagram —\n\n${contenuto.testi.instagram}` }));
  await telegram("sendMessage", JSON.stringify({ chat_id: admin, text: `— WhatsApp —\n\n${contenuto.testi.whatsapp}`, link_preview_options: { is_disabled: true } }));
  console.log(`[${id}] anteprima inviata in privato`);
}

/**
 * Pubblicazione con registro: comune ai post programmati e a quelli a
 * evento. Salta le piattaforme già riuscite, si ferma dopo MAX_TENTATIVI.
 * Restituisce "pubblicato" | "gia" | "non_pronto" | "esauriti" | "parziale" | "errore".
 */
async function pubblicaConRegistro({ id, tipo, giorno, attive, query, silenzioso = false, avvisaSeNonPronto = false }) {
  const etichetta = `[${id}]`;
  const registro = (await leggiRegistro(id)) ?? { id, tipo, giorno, stato: "in_corso", tentativi: 0, esiti: {} };
  const daFare = attive.filter((p) => !registro.esiti?.[p]?.ok);
  if (daFare.length === 0) {
    console.log(`${etichetta} già pubblicato su ${attive.join(", ")}`);
    return "gia";
  }
  if (registro.tentativi >= MAX_TENTATIVI) {
    console.log(`${etichetta} raggiunto il massimo di ${MAX_TENTATIVI} tentativi, salto`);
    return "esauriti";
  }

  const contenuto = await caricaContenuto(tipo, query);
  if (contenuto.salta) {
    console.log(`${etichetta} non previsto oggi: ${contenuto.motivo}`);
    return "salta";
  }
  if (!contenuto.pronto) {
    console.log(`${etichetta} dati non pronti: ${contenuto.motivo}`);
    if (avvisaSeNonPronto) await avvisaAdmin(`⚠️ ${id} non pubblicato: ${contenuto.motivo}`);
    return "non_pronto";
  }

  registro.tentativi += 1;
  await scriviRegistro({ ...registro, stato: "in_corso" });

  const urlImmagini = urlImmaginiDi(contenuto, tipo, query, registro.tentativi);
  // verifica + "riscalda" la cache prima di Meta, che scarica le immagini dagli stessi URL
  const jpegs = [];
  for (const url of urlImmagini) jpegs.push(await caricaImmagine(url));

  const esiti = { ...(registro.esiti ?? {}) };
  for (const p of daFare) {
    try {
      const idPost = await pubblicaSu(p, { contenuto, jpegs, urlImmagini, id, silenzioso });
      esiti[p] = { ok: true, id: idPost, il: new Date().toISOString() };
      console.log(`${etichetta} ✓ ${p} (${idPost})`);
    } catch (err) {
      esiti[p] = { ok: false, errore: err.message, il: new Date().toISOString() };
      console.error(`${etichetta} ✗ ${p}: ${err.message}`);
    }
    // salvataggio dopo OGNI piattaforma: se il job si interrompe a metà,
    // quelle già riuscite non verranno ripubblicate
    await scriviRegistro({ ...registro, esiti, stato: "in_corso" });
  }

  const riuscite = attive.filter((p) => esiti[p]?.ok);
  const stato = riuscite.length === attive.length ? "pubblicato" : riuscite.length > 0 ? "parziale" : "errore";
  await scriviRegistro({ ...registro, esiti, stato });

  const fallite = attive.filter((p) => !esiti[p]?.ok);
  if (fallite.length > 0) {
    const ultimo = registro.tentativi >= MAX_TENTATIVI ? " (ultimo tentativo, non riproverò più)" : " — riprovo al prossimo giro";
    await avvisaAdmin(`⚠️ ${id}: errore su ${fallite.join(", ")}${ultimo}\n\n` + fallite.map((p) => `${p}: ${esiti[p].errore}`).join("\n"));
  }
  return stato;
}

// --- Post programmati ---------------------------------------------------

async function eseguiVoce(voce, adesso) {
  const { tipo } = voce;
  const { giorno, minuti } = adesso;
  const id = `${tipo}:${giorno}`;
  const query = `giorno=${giorno}`;

  const attive = piattaformeAttive(voce.piattaforme, `[${id}]`);
  if (attive.length === 0) {
    console.warn(`[${id}] nessuna piattaforma configurata`);
    return;
  }
  if (MODO === "anteprima") return inviaAnteprima(id, tipo, query);

  const inizio = minutiDa(voce.ora);
  const fine = inizio + voce.finestraOre * 60;
  if (MODO !== "forza" && (minuti < inizio || minuti > fine)) {
    console.log(`[${id}] fuori orario (${voce.ora} + ${voce.finestraOre}h), salto`);
    return;
  }
  // ultimo giro utile della finestra: avvisa se oggi il post salta
  await pubblicaConRegistro({ id, tipo, giorno, attive, query, avvisaSeNonPronto: MODO === "auto" && minuti > fine - 15 });
}

// --- Post a evento ------------------------------------------------------

async function eseguiEventi(voce, adesso) {
  const { tipo } = voce;
  const minimo = Math.min(...Object.values(voce.soglie));
  // in anteprima: l'evento più recente degli ultimi 30 giorni, anche sotto soglia (≥ 2), per provare la card
  const finestraOre = MODO === "anteprima" ? 24 * 30 : voce.finestraOre;
  const minimoRichiesta = MODO === "anteprima" ? Math.min(2, minimo) : minimo;

  const res = await fetchConTimeout(`${SITO}/api/social/${tipo}/eventi?finestraOre=${finestraOre}&minimo=${minimoRichiesta}${DEMO}`);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(`Eventi ${tipo}: HTTP ${res.status} ${json?.errore ?? ""}`);
  // dal più vecchio al più recente, così sui social escono in ordine
  const eventi = [...json.eventi].sort((a, b) => a.quando.localeCompare(b.quando));
  console.log(`[${tipo}] ${eventi.length} eventi nelle ultime ${finestraOre} ore con intensità ≥ ${minimoRichiesta}`);

  if (MODO === "anteprima") {
    const e = eventi.at(-1);
    if (!e) return avvisaAdmin(`👀 Anteprima ${tipo}: nessun evento negli ultimi 30 giorni`);
    const giorno = oraLocale(new Date(e.quando)).giorno;
    return inviaAnteprima(`${tipo}:${e.id}`, tipo, `giorno=${giorno}&evento=${encodeURIComponent(e.id)}`);
  }

  const notte = adesso.minuti >= 23 * 60 || adesso.minuti < 7 * 60;
  let pubblicati = 0;
  for (const e of eventi) {
    if (pubblicati >= voce.massimoPerGiro) {
      console.log(`[${tipo}] raggiunto il massimo di ${voce.massimoPerGiro} eventi per giro, gli altri al prossimo`);
      break;
    }
    const id = `${tipo}:${e.id}`;
    const sopraSoglia = Object.keys(voce.soglie).filter((p) => e.intensita >= voce.soglie[p]);
    const attive = piattaformeAttive(sopraSoglia, `[${id}]`);
    if (attive.length === 0) continue;
    const giorno = oraLocale(new Date(e.quando)).giorno;
    const silenzioso = voce.silenzioNotturno && notte && e.intensita < voce.notificaSempreDa;
    console.log(`[${id}] ${e.descrizione} → ${attive.join(", ")}${silenzioso ? " (Telegram senza suono)" : ""}`);
    const esito = await pubblicaConRegistro({ id, tipo, giorno, attive, query: `giorno=${giorno}&evento=${encodeURIComponent(e.id)}`, silenzioso });
    if (esito !== "gia") pubblicati++;
  }
}

// ---------------------------------------------------------------------

async function main() {
  if (MODO !== "anteprima" && (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error("Mancano SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  }
  if (!["auto", "anteprima", "forza"].includes(MODO)) throw new Error(`SOCIAL_MODO non valido: ${MODO}`);

  const adesso = oraLocale();
  console.log(`Social — modo ${MODO}, ${adesso.giorno} ore ${String(Math.floor(adesso.minuti / 60)).padStart(2, "0")}:${String(adesso.minuti % 60).padStart(2, "0")} (${FUSO}), sito ${SITO}`);

  const lavori = [
    ...PROGRAMMA.filter((v) => !FILTRO_TIPO || v.tipo === FILTRO_TIPO).map((v) => ({ tipo: v.tipo, esegui: () => eseguiVoce(v, adesso) })),
    ...EVENTI.filter((v) => !FILTRO_TIPO || v.tipo === FILTRO_TIPO).map((v) => ({ tipo: v.tipo, esegui: () => eseguiEventi(v, adesso) })),
  ];
  if (lavori.length === 0) throw new Error(`Nessun post di tipo "${FILTRO_TIPO}"`);

  let errori = 0;
  for (const lavoro of lavori) {
    try {
      await lavoro.esegui();
    } catch (err) {
      errori++;
      console.error(`[${lavoro.tipo}] errore: ${err.message}`);
      await avvisaAdmin(`⚠️ Social ${lavoro.tipo}: ${err.message}`);
    }
  }
  if (errori === lavori.length) process.exit(1);
}

main();
