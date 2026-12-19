import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_AUDIO_BASE64_BYTES = 24 * 1024 * 1024; // ~18MB binary

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mpeg",
  "audio/mp3",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
]);

// Shared Gemini client for general multimodal + structured Interactions API calls
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for gemini-3.5-transcribe
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface RawSegment {
  start?: unknown;
  end?: unknown;
  text?: unknown;
  speaker?: unknown;
}

interface CleanSegment {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

function getErrorStatus(err: unknown): number {
  if (!err || typeof err !== "object") return 0;
  const candidate = err as { status?: number; code?: number; statusCode?: number };
  return Number(candidate.status || candidate.statusCode || candidate.code || 0);
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err || "Ukjent feil");
}

function isRetryableError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = getErrorMessage(err).toLowerCase();
  return msg.includes("timeout") || msg.includes("econnreset") || msg.includes("network");
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt += 1;
      if (attempt > maxRetries || !isRetryableError(err)) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

function formatFriendlyError(err: unknown): { status: number; message: string } {
  const status = getErrorStatus(err);
  const msg = getErrorMessage(err);
  const upper = msg.toUpperCase();

  if (
    status === 403 ||
    upper.includes("PERMISSION_DENIED") ||
    upper.includes("API_KEY_INVALID") ||
    upper.includes("API KEY NOT VALID")
  ) {
    return {
      status: 403,
      message:
        "API-nøkkelen mangler tilgang eller er ugyldig. Kontroller nøkkelen under Settings > Secrets og prøv igjen.",
    };
  }

  if (status === 429 || upper.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Tjenesten er midlertidig begrenset på grunn av kvote eller mange samtidige kall. Vent litt og prøv igjen.",
    };
  }

  if (status === 400) {
    return {
      status: 400,
      message:
        "Lydklippet kunne ikke behandles. Prøv et kortere klipp eller konverter til WAV/MP3.",
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: msg || "Kunne ikke transkribere lydsporet akkurat nå. Prøv igjen.",
  };
}

function normalizeMimeType(raw: string): string {
  const cleaned = raw.split(";")[0].trim().toLowerCase();
  if (cleaned === "audio/x-wav" || cleaned === "audio/wave") return "audio/wav";
  if (cleaned === "audio/x-m4a" || cleaned === "audio/m4a") return "audio/mp4";
  if (cleaned === "audio/mpeg") return "audio/mp3";
  return cleaned;
}

function sanitizeSegments(
  rawSegments: unknown,
  maxDurationSec: number,
  keepSpeakers = false,
): CleanSegment[] {
  if (!Array.isArray(rawSegments)) return [];
  const cap = maxDurationSec > 0 ? maxDurationSec : Number.POSITIVE_INFINITY;
  const cleaned: CleanSegment[] = [];

  for (const item of rawSegments) {
    if (!item || typeof item !== "object") continue;
    const seg = item as RawSegment;
    const text = typeof seg.text === "string" ? seg.text.replace(/\s+/g, " ").trim() : "";
    if (!text) continue;

    let start = Number(seg.start);
    let end = Number(seg.end);
    if (!Number.isFinite(start) || start < 0) start = cleaned.length > 0 ? cleaned[cleaned.length - 1].end : 0;
    if (!Number.isFinite(end) || end <= start) end = start + Math.max(1.2, Math.min(4.5, text.length * 0.065));

    if (Number.isFinite(cap)) {
      start = Math.min(start, Math.max(0, cap - 0.1));
      end = Math.min(end, cap);
      if (end <= start) end = Math.min(cap, start + 0.5);
    }

    const speaker =
      keepSpeakers && typeof seg.speaker === "string" && seg.speaker.trim()
        ? seg.speaker.trim()
        : undefined;

    cleaned.push({
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      text,
      ...(speaker ? { speaker } : {}),
    });
  }

  cleaned.sort((a, b) => a.start - b.start);

  // Prevent overlapping cues for clean subtitle playback
  for (let i = 1; i < cleaned.length; i += 1) {
    if (cleaned[i].start < cleaned[i - 1].end) {
      const midpoint = Math.round(((cleaned[i - 1].end + cleaned[i].start) / 2) * 100) / 100;
      cleaned[i - 1].end = Math.max(cleaned[i - 1].start + 0.3, midpoint);
      cleaned[i].start = Math.max(cleaned[i - 1].end, cleaned[i].start);
      if (cleaned[i].end <= cleaned[i].start) {
        cleaned[i].end = cleaned[i].start + 0.8;
      }
    }
  }

  return cleaned;
}

function buildFallbackSegmentsFromText(text: string, durationSec: number): CleanSegment[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/);
    if (words.length <= 14) {
      chunks.push(sentence);
    } else {
      for (let i = 0; i < words.length; i += 12) {
        chunks.push(words.slice(i, i + 12).join(" "));
      }
    }
  }

  const totalChars = chunks.reduce((sum, c) => sum + c.length, 0) || 1;
  const effectiveDuration = durationSec > 0 ? durationSec : Math.max(2, chunks.length * 3.5);
  let cursor = 0;

  return chunks.map((chunk, idx) => {
    const share = (chunk.length / totalChars) * effectiveDuration;
    const start = Math.round(cursor * 100) / 100;
    const end =
      idx === chunks.length - 1
        ? Math.round(effectiveDuration * 100) / 100
        : Math.round(Math.min(effectiveDuration, cursor + Math.max(1.2, share)) * 100) / 100;
    cursor = end;
    return { start, end: Math.max(start + 0.5, end), text: chunk };
  });
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "28mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/transcribe", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            "GEMINI_API_KEY er ikke satt på serveren. Legg til nøkkelen under Settings > Secrets og prøv igjen.",
        });
        return;
      }

      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
      const rawMimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/wav";
      const mode = body.mode === "verbatim" ? "verbatim" : "subtitles";
      const detectSpeakers = Boolean(body.detectSpeakers);
      const durationSec = Number.isFinite(Number(body.durationSec))
        ? Math.max(0, Number(body.durationSec))
        : 0;
      const languageHint = typeof body.languageHint === "string" ? body.languageHint.trim() : "auto";

      if (!audioBase64) {
        res.status(400).json({ error: "Ingen lyddata ble mottatt." });
        return;
      }
      if (audioBase64.length > MAX_AUDIO_BASE64_BYTES) {
        res.status(413).json({
          error: "Lydbiten er for stor til å sendes samlet. Prøv et kortere klipp.",
        });
        return;
      }

      const normalizedCheck = rawMimeType.split(";")[0].trim().toLowerCase();
      if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedCheck)) {
        res.status(400).json({
          error: `Ustøttet lydformat (${normalizedCheck || "ukjent"}).`,
        });
        return;
      }
      const mimeType = normalizeMimeType(rawMimeType);

      if (mode === "verbatim") {
        const verbatimPrompt =
          languageHint === "nb"
            ? "Transkriber denne lyden ordrett på norsk (bokmål) med naturlig tegnsetting. Returner kun selve teksten."
            : "Detect the spoken language automatically (default to Norwegian Bokmål if Norwegian or ambiguous) and transcribe this audio accurately with natural punctuation. Return only the transcript text.";

        const interaction = await withRetry(() =>
          audioAi.interactions.create({
            model: "gemini-3.5-transcribe",
            input: [
              {
                type: "audio",
                data: audioBase64,
                mime_type: mimeType,
              },
              {
                type: "text",
                text: verbatimPrompt,
              },
            ],
            store: false,
          }),
        );

        const fullText = (interaction.output_text ?? "").trim();
        const segments = buildFallbackSegmentsFromText(fullText, durationSec);

        res.json({
          language: languageHint === "nb" ? "Norsk (bokmål)" : "Automatisk gjenkjent",
          segments,
          fullText,
        });
        return;
      }

      const languageGuidance =
        languageHint === "nb"
          ? "Bruk norsk (bokmål) som språk for transkripsjonen."
          : "Gjenkjenn talespråket automatisk. Hvis det snakkes norsk eller språket er uklart, skriv på norsk (bokmål). Behold originalspråket når et annet språk snakkes tydelig.";

      const speakerGuidance = detectSpeakers
        ? "Identifiser hvem som snakker og sett konsekvent 'speaker' per segment (f.eks. 'Taler 1', 'Taler 2', 'Taler 3'). Skift til et nytt segment når en ny person begynner å snakke."
        : "Utelat feltet speaker eller la det stå tomt hvis det ikke trengs.";

      const durationNote =
        durationSec > 0
          ? `Lydklippet er nøyaktig ${durationSec.toFixed(2)} sekunder langt. Alle start- og sluttider må ligge mellom 0 og ${durationSec.toFixed(2)}.`
          : "Oppgi start- og sluttider i sekunder fra starten av lydklippet.";

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-helium",
          system_instruction: [
            "Du er en presis profesjonell transkribent og undertekstforfatter.",
            languageGuidance,
            speakerGuidance,
            "Del talen inn i naturlige, lettleste undertekstsegmenter (gjerne 1–2 korte linjer, ca. 4–14 ord og 1.5–6 sekunder per segment).",
            "Bruk korrekt tegnsetting, store forbokstaver og behold riktig tidsrekkefølge uten overlapp.",
            "Hvis det bare er stillhet, musikk eller støy uten hørbar tale, returner en tom segments-liste.",
            "Aldri finn på tekst som ikke blir sagt.",
          ].join(" "),
          input: [
            {
              type: "audio",
              data: audioBase64,
              mime_type: mimeType,
            },
            {
              type: "text",
              text: `${durationNote} Transkriber all hørbar tale og returner JSON med feltene language (f.eks. "Norsk (bokmål)", "Engelsk", osv.) og segments (liste med start, end, text og valgfritt speaker).`,
            },
          ],
          generation_config: {
            thinking_level: "low",
          },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                language: {
                  type: "string",
                  description: "Navn på oppdaget talespråk på norsk, f.eks. Norsk (bokmål) eller Engelsk.",
                },
                segments: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      start: {
                        type: "number",
                        description: "Starttidspunkt i sekunder fra klippets start.",
                      },
                      end: {
                        type: "number",
                        description: "Sluttidspunkt i sekunder fra klippets start.",
                      },
                      text: {
                        type: "string",
                        description: "Transkribert undertekst for dette tidsrommet.",
                      },
                      speaker: {
                        type: "string",
                        description: "Talermerking, f.eks. Taler 1 eller Taler 2.",
                      },
                    },
                    required: ["start", "end", "text"],
                  },
                },
              },
              required: ["language", "segments"],
            },
          },
          store: false,
        }),
      );

      const rawOutput = (interaction.output_text ?? "").trim();
      const parsed = parseJsonObject(rawOutput);

      let language = "Norsk (bokmål)";
      let segments: Array<CleanSegment & { speaker?: string }> = [];

      if (parsed) {
        if (typeof parsed.language === "string" && parsed.language.trim()) {
          language = parsed.language.trim();
        }
        segments = sanitizeSegments(parsed.segments, durationSec, detectSpeakers);
      } else if (rawOutput) {
        segments = buildFallbackSegmentsFromText(rawOutput, durationSec);
      }

      res.json({
        language,
        segments,
        fullText: segments.map((s) => s.text).join(" "),
      });
    } catch (err) {
      console.error("[/api/transcribe] error:", err);
      const friendly = formatFriendlyError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post("/api/translate", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            "GEMINI_API_KEY er ikke satt på serveren. Legg til nøkkelen under Settings > Secrets og prøv igjen.",
        });
        return;
      }

      const body = req.body ?? {};
      const targetLanguage =
        typeof body.targetLanguage === "string" ? body.targetLanguage.trim() : "";
      const rawSegments = Array.isArray(body.segments) ? body.segments : [];

      if (!targetLanguage) {
        res.status(400).json({ error: "Velg et målspråk før oversettelse." });
        return;
      }
      if (rawSegments.length === 0) {
        res.status(400).json({ error: "Ingen undertekstlinjer å oversette." });
        return;
      }

      const payload = rawSegments
        .slice(0, 400)
        .filter((s: unknown): s is { id: string; text: string } => {
          return Boolean(
            s &&
              typeof s === "object" &&
              typeof (s as { id?: unknown }).id === "string" &&
              typeof (s as { text?: unknown }).text === "string",
          );
        })
        .map((s: { id: string; text: string }) => ({ id: s.id, text: s.text.trim() }));

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-helium",
          system_instruction:
            "Du er en profesjonell undertekstoversetter. Oversett hver undertekstlinje naturlig, idiomatisk og konsist til målspråket slik at den fungerer godt som undertekst. Behold eksakt samme id og antall linjer som i input. Ikke legg til forklaringer.",
          input: `Oversett følgende undertekstlinjer til ${targetLanguage}:\n${JSON.stringify(payload)}`,
          generation_config: {
            thinking_level: "low",
          },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                segments: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      id: { type: "string" },
                      text: { type: "string" },
                    },
                    required: ["id", "text"],
                  },
                },
              },
              required: ["segments"],
            },
          },
          store: false,
        }),
      );

      const parsed = parseJsonObject(interaction.output_text ?? "");
      const translatedList = Array.isArray(parsed?.segments)
        ? (parsed.segments as Array<{ id?: unknown; text?: unknown }>)
            .filter(
              (item): item is { id: string; text: string } =>
                typeof item?.id === "string" && typeof item?.text === "string",
            )
            .map((item) => ({ id: item.id, text: item.text.trim() }))
        : [];

      if (translatedList.length === 0) {
        throw new Error("Fikk ingen oversatt tekst tilbake. Prøv igjen.");
      }

      res.json({
        targetLanguage,
        segments: translatedList,
      });
    } catch (err) {
      console.error("[/api/translate] error:", err);
      const friendly = formatFriendlyError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post("/api/keywords", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            "GEMINI_API_KEY er ikke satt på serveren. Legg til nøkkelen under Settings > Secrets og prøv igjen.",
        });
        return;
      }

      const body = req.body ?? {};
      const rawSegments = Array.isArray(body.segments) ? body.segments : [];
      if (rawSegments.length === 0) {
        res.status(400).json({ error: "Ingen undertekstlinjer å analysere." });
        return;
      }

      const payload = rawSegments
        .slice(0, 400)
        .filter((s: unknown): s is { id: string; text: string } =>
          Boolean(
            s &&
              typeof s === "object" &&
              typeof (s as { id?: unknown }).id === "string" &&
              typeof (s as { text?: unknown }).text === "string",
          ),
        )
        .map((s: { id: string; text: string }) => ({ id: s.id, text: s.text.trim() }))
        .filter((s: { id: string; text: string }) => s.text.length > 0);

      if (payload.length === 0) {
        res.json({ keywordsBySegment: [] });
        return;
      }

      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: "gemini-helium",
          system_instruction:
            "Du analyserer undertekster og velger ut de viktigste nøkkelordene for visuell fremheving på video. Velg 0 til 2 enkeltord (ikke hele setninger) per linje som bærer kjernebudskapet: viktige tall, navn, nøkkelbegreper eller handlingsord. Unngå fyllord og småord (og, i, på, det, er, som, til, a, the, is). Returner nøyaktig de samme ordene slik de står i linjen.",
          input: `Velg nøkkelord for hver undertekstlinje:\n${JSON.stringify(payload)}`,
          generation_config: {
            thinking_level: "low",
          },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                keywordsBySegment: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      id: { type: "string" },
                      keywords: {
                        type: "array",
                        items: { type: "string" },
                      },
                    },
                    required: ["id", "keywords"],
                  },
                },
              },
              required: ["keywordsBySegment"],
            },
          },
          store: false,
        }),
      );

      const parsed = parseJsonObject(interaction.output_text ?? "");
      const keywordsBySegment = Array.isArray(parsed?.keywordsBySegment)
        ? (parsed.keywordsBySegment as Array<{ id?: unknown; keywords?: unknown }>)
            .filter((item): item is { id: string; keywords: unknown[] } =>
              typeof item?.id === "string" && Array.isArray(item?.keywords),
            )
            .map((item) => ({
              id: item.id,
              keywords: item.keywords
                .filter((w): w is string => typeof w === "string" && w.trim().length > 0)
                .map((w) => w.trim())
                .slice(0, 3),
            }))
        : [];

      res.json({ keywordsBySegment });
    } catch (err) {
      console.error("[/api/keywords] error:", err);
      const friendly = formatFriendlyError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  app.post("/api/reconstruct-speech", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            "GEMINI_API_KEY er ikke satt på serveren. Legg til nøkkelen under Settings > Secrets og prøv igjen.",
        });
        return;
      }

      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
      const rawMimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/wav";
      const allowedVoices = new Set(["Kore", "Puck", "Charon", "Zephyr", "Fenrir"]);
      const voice = typeof body.voice === "string" && allowedVoices.has(body.voice) ? body.voice : "Kore";
      const language = typeof body.language === "string" && body.language.trim() ? body.language.trim() : "nb-NO";

      if (!audioBase64) {
        res.status(400).json({ error: "Ingen lyddata ble mottatt." });
        return;
      }
      if (audioBase64.length > MAX_AUDIO_BASE64_BYTES) {
        res.status(413).json({
          error: "Lydklippet er for langt for AI-talegjenoppbygging. Prøv et kortere utsnitt (under ca. 2 min).",
        });
        return;
      }

      const normalizedCheck = rawMimeType.split(";")[0].trim().toLowerCase();
      if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedCheck)) {
        res.status(400).json({
          error: `Ustøttet lydformat (${normalizedCheck || "ukjent"}).`,
        });
        return;
      }
      const mimeType = normalizeMimeType(rawMimeType);

      // Step 1: Recover spoken text accurately from noisy audio via gemini-3.5-transcribe
      const transcriptInteraction = await withRetry(() =>
        audioAi.interactions.create({
          model: "gemini-3.5-transcribe",
          input: [
            {
              type: "audio",
              data: audioBase64,
              mime_type: mimeType,
            },
            {
              type: "text",
              text: "Transkriber all hørbar tale nøyaktig selv om det er kraftig bakgrunnsstøy. Returner kun selve taleteksten med naturlig tegnsetting.",
            },
          ],
          store: false,
        }),
      );

      const recoveredText = (transcriptInteraction.output_text ?? "").trim();
      if (!recoveredText) {
        res.status(422).json({
          error: "Klarte ikke hente ut tydelig tale fra dette klippet. Prøv spektral stemmeisolering i stedet.",
        });
        return;
      }

      // Step 2: Re-synthesize crystal-clear studio voice WAV via gemini-3.8-flash-lite-tts
      const ttsInteraction = await withRetry(() =>
        audioAi.interactions.create({
          model: "gemini-3.8-flash-lite-tts",
          input: [
            {
              type: "text",
              text: recoveredText,
              annotations: [
                {
                  type: "speech_metadata",
                  style: "Clear, calm, natural studio speaker with crisp articulation",
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language,
                voice,
              },
            ],
          },
          store: false,
        }),
      );

      const outputAudio = ttsInteraction.output_audio;
      if (!outputAudio?.data) {
        throw new Error("Fikk ingen generert lydfil tilbake fra talesyntese.");
      }

      res.json({
        text: recoveredText,
        audioBase64: outputAudio.data,
        mimeType: outputAudio.mime_type || "audio/wav",
      });
    } catch (err) {
      console.error("[/api/reconstruct-speech] error:", err);
      const friendly = formatFriendlyError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`KlarLyd server lytter på http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Klarte ikke starte KlarLyd-server:", err);
  process.exit(1);
});
