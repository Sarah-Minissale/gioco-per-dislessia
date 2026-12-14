const HTML_ASSET = "__OCTO_HTML_ASSET__";
const CSS_ASSET = "__OCTO_CSS_ASSET__";
const JS_ASSET = "__OCTO_JS_ASSET__";
const THREE_ASSET = "__OCTO_THREE_ASSET__";
const THREE_CORE_ASSET = "__OCTO_THREE_CORE_ASSET__";
const FONT_REGULAR_BASE64 = "__OCTO_FONT_REGULAR__";
const FONT_BOLD_BASE64 = "__OCTO_FONT_BOLD__";

const DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";
const STATIC_SPEECH = new Set([
  "La piazza è tranquilla oggi. Nerina sembra cercarmi vicino alla fontana.",
  "Octo, la corrente ha spinto rocce e alghe sul sentiero della foresta.",
  "Nella mia vecchia ricetta c’è una miscela di bolle. Servono un’alga soffice e una conchiglia madreperla.",
  "Hai liberato il sentiero senza danneggiare il fondale. La foresta può respirare di nuovo.",
  "Ora puoi esplorarla. Luma, il cavalluccio marino, ha lasciato un indizio per te.",
  "La ricetta aspetta. Cerca vicino alle case e al margine delle alghe.",
  "L’officina naturale è accanto al sentiero. Lì potrai preparare la miscela.",
  "Porta la miscela alle rocce. Le bolle faranno il lavoro più delicato.",
  "Il sentiero è libero. Vieni a raccontarmi cosa hai scoperto.",
  "Segui il sentiero chiaro: la foresta delle alghe è davanti a te.",
  "Le conchiglie risuonano bene insieme. Ascolta: sembra quasi una piccola canzone.",
  "Sto costruendo un sonaglio per la piazza, ma mi mancano due piccole conchiglie.",
  "Se ne trovi due, portamele. Non c’è fretta.",
  "Sono proprio quelle giuste! Il loro suono è leggero e non spaventerà i pesci.",
  "Tieni questa essenza di perla. Potrà servirti in una futura miscela.",
  "La parola FORESTA è tornata sul cartello. Ora nessuno perderà il sentiero.",
  "La corrente ha staccato le parti del cartello della foresta.",
  "Puoi rimettere le sillabe nel loro ordine?",
  "L’officina è pronta, ma prima servono gli ingredienti della ricetta.",
  "La miscela di bolle è pronta. Devo usarla vicino alle rocce sul sentiero.",
  "Il sentiero è libero. Le alghe si muovono di nuovo con la corrente.",
  "Verso la miscela tra le rocce. Le bolle entrano negli spazi senza graffiare il fondale.",
  "Le rocce sono incastrate. Spingerle potrebbe rovinare le alghe: serve un modo più delicato.",
  "Questa alga è morbida e profumata. Forse un giorno servirà per una ricetta.",
  "La conchiglia riflette una luce tenue. La lascio qui finché non ne avrò bisogno.",
  "Trova l’ingrediente che inizia con il suono A. Alga.",
  "Ascolta il primo suono: A come alga.",
  "Completa la parola conchiglia. Conchi, glia.",
  "La parte finale suona come GLIA.",
  "Completa la parola conchiglia. Manca il gruppo GLI.",
  "Cerca il gruppo che senti al centro di conchiglia: GLI.",
  "Metti in ordine le sillabe BOL e LE per formare la parola BOLLE.",
  "La parola inizia con BOL.",
  "Metti in ordine le sillabe FO, RE e STA per formare FORESTA.",
  "Inizia con FO e termina con STA.",
]);

function isAllowedSpeech(text) {
  if (STATIC_SPEECH.has(text)) return true;
  return /^Hai trovato [0-3] conchiglie\. Me ne servono due in tutto\.$/.test(text);
}

function securityHeaders(contentType) {
  return {
    "content-type": contentType,
    "content-security-policy": "default-src 'self'; connect-src 'self'; media-src 'self' blob:; style-src 'self'; script-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
  };
}

function assetResponse(request, body, contentType) {
  return new Response(request.method === "HEAD" ? null : body, {
    headers: {
      ...securityHeaders(contentType),
      "cache-control": contentType.startsWith("text/html") ? "no-cache" : "public, max-age=3600",
    },
  });
}

function binaryResponse(request, base64, contentType) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new Response(request.method === "HEAD" ? null : bytes, {
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}

async function createSpeech(request, env) {
  if (!env.ELEVENLABS_API_KEY) {
    return Response.json({ error: "Voice service is not configured" }, { status: 503 });
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "Expected JSON" }, { status: 415 });
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 1200) return Response.json({ error: "Request too large" }, { status: 413 });

  let payload;
  try {
    payload = await request.json();
  } catch (_) {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = typeof payload?.text === "string" ? payload.text.trim() : "";
  if (!isAllowedSpeech(text)) {
    return Response.json({ error: "Phrase not allowed" }, { status: 400 });
  }

  const voiceId = env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE_ID;
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128&enable_logging=false`;
  const upstream = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "xi-api-key": env.ELEVENLABS_API_KEY,
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: {
        stability: 0.72,
        similarity_boost: 0.76,
        style: 0.1,
        use_speaker_boost: true,
        speed: 0.92,
      },
    }),
  });

  if (!upstream.ok || !upstream.body) {
    console.error("ElevenLabs request failed", upstream.status);
    return Response.json({ error: "Voice generation failed" }, { status: 502 });
  }

  return new Response(upstream.body, {
    headers: {
      "content-type": upstream.headers.get("content-type") || "audio/mpeg",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/speak") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
      }
      return createSpeech(request, env);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return assetResponse(request, HTML_ASSET, "text/html; charset=utf-8");
    }
    if (url.pathname === "/style.css") {
      return assetResponse(request, CSS_ASSET, "text/css; charset=utf-8");
    }
    if (url.pathname === "/game.js") {
      return assetResponse(request, JS_ASSET, "text/javascript; charset=utf-8");
    }
    if (url.pathname === "/vendor/three.module.min.js") {
      return assetResponse(request, THREE_ASSET, "text/javascript; charset=utf-8");
    }
    if (url.pathname === "/vendor/three.core.js") {
      return assetResponse(request, THREE_CORE_ASSET, "text/javascript; charset=utf-8");
    }
    if (url.pathname === "/fonts/OpenDyslexic-Regular.woff") {
      return binaryResponse(request, FONT_REGULAR_BASE64, "font/woff");
    }
    if (url.pathname === "/fonts/OpenDyslexic-Bold.woff") {
      return binaryResponse(request, FONT_BOLD_BASE64, "font/woff");
    }
    return new Response("Not found", { status: 404, headers: securityHeaders("text/plain; charset=utf-8") });
  },
};
