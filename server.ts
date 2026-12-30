import 'dotenv/config';
import express, {type Request, type Response, type NextFunction} from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {GoogleGenAI} from '@google/genai';
import {z} from 'zod';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
// gemini-2.5-flash returns 404 for new keys on this runtime; gemini-3.5-flash-lite is its recommended successor
const MODEL_NAME = 'gemini-3.5-flash-lite';

const GREETINGS_CACHE_DIR = path.resolve(__dirname, 'cached_greetings');
const EXPLANATIONS_CACHE_DIR = path.resolve(__dirname, 'cached_explanations');

fs.mkdirSync(GREETINGS_CACHE_DIR, {recursive: true});
fs.mkdirSync(EXPLANATIONS_CACHE_DIR, {recursive: true});

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
});

const TTS_CONFIG: Record<
  string,
  {
    engine: 'kokoro-82m' | 'edge-tts';
    model?: string;
    lang_code?: string;
    voice: string;
    bcp47: string;
    greetingTemplate: string;
  }
> = {
  English: {
    engine: 'kokoro-82m',
    model: 'hexgrad/Kokoro-82M',
    lang_code: 'a',
    voice: 'af_heart',
    bcp47: 'en-IN',
    greetingTemplate: 'Hi {name}, how can I help you?',
  },
  Hindi: {
    engine: 'kokoro-82m',
    model: 'hexgrad/Kokoro-82M',
    lang_code: 'h',
    voice: 'hf_alpha',
    bcp47: 'hi-IN',
    greetingTemplate: 'नमस्ते {name}, मैं आपकी कैसे मदद कर सकती हूँ?',
  },
  Telugu: {
    engine: 'edge-tts',
    voice: 'te-IN-ShrutiNeural',
    bcp47: 'te-IN',
    greetingTemplate: 'హాయ్ {name}, నేను మీకు ఎలా సహాయం చేయగలను?',
  },
  Tamil: {
    engine: 'edge-tts',
    voice: 'ta-IN-PallaviNeural',
    bcp47: 'ta-IN',
    greetingTemplate: 'வணக்கம் {name}, நான் உங்களுக்கு எப்படி உதவ முடியும்?',
  },
  Kannada: {
    engine: 'edge-tts',
    voice: 'kn-IN-SapnaNeural',
    bcp47: 'kn-IN',
    greetingTemplate: 'ನಮಸ್ಕಾರ {name}, ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?',
  },
  Marathi: {
    engine: 'edge-tts',
    voice: 'mr-IN-AarohiNeural',
    bcp47: 'mr-IN',
    greetingTemplate: 'नमस्कार {name}, मी तुम्हाला कशी मदत करू शकते?',
  },
  Bengali: {
    engine: 'edge-tts',
    voice: 'bn-IN-TanishaaNeural',
    bcp47: 'bn-IN',
    greetingTemplate: 'নমস্কার {name}, আমি তোমাকে কীভাবে সাহায্য করতে পারি?',
  },
  Gujarati: {
    engine: 'edge-tts',
    voice: 'gu-IN-DhwaniNeural',
    bcp47: 'gu-IN',
    greetingTemplate: 'નમસ્તે {name}, હું તમને કેવી રીતે મદદ કરી શકું?',
  },
  Malayalam: {
    engine: 'edge-tts',
    voice: 'ml-IN-SobhanaNeural',
    bcp47: 'ml-IN',
    greetingTemplate: 'നമസ്കാരം {name}, ഞാൻ നിങ്ങളെ എങ്ങനെ സഹായിക്കും?',
  },
  Punjabi: {
    engine: 'edge-tts',
    voice: 'pa-IN-GurpreetNeural',
    bcp47: 'pa-IN',
    greetingTemplate: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ {name}, ਮੈਂ ਤੁਹਾਡੀ ਕਿਵੇਂ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ?',
  },
};

const SUPPORTED_LANGUAGES = Object.keys(TTS_CONFIG);

const languageSchema = z.string().refine((val) => SUPPORTED_LANGUAGES.includes(val), {
  message: 'Unsupported language',
});

const gradeSchema = z.number().int().min(1).max(12);

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'text/plain', 'text/markdown', 'text/csv']);

function safeCachePath(baseDir: string, key: string, ext: string): string {
  const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 24);
  const slug = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const safeName = `${slug || 'entry'}_${hash}.${ext}`;
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid cache path');
  }
  return resolved;
}

function getTierForClass(grade: number): 'tier1' | 'tier2' | 'tier3' {
  if (grade <= 3) return 'tier1';
  if (grade <= 5) return 'tier2';
  return 'tier3';
}

function getSubjectsForClass(grade: number): string[] {
  return grade <= 5 ? ['Maths', 'Science', 'Social'] : ['Maths', 'Physics', 'Chemistry'];
}

function stripLeadingGreeting(text: string): string {
  return text
    .replace(/^(?:hello|hi|hey|greetings|namaste|नमस्ते|హాయ్|வணக்கம்|ನಮಸ್ಕಾರ|নমস্কার|નમસ્તે|നമസ്കാരം|ਸਤ ਸ੍ਰੀ ਅਕਾਲ)[^.!?\n]{0,40}[,!.]\s*/i, '')
    .trimStart();
}

function sanitizeSvgMarkup(raw: string | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  let svg = raw.trim();
  const match = svg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return '';
  svg = match[0];

  // Remove dangerous elements completely
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<image[\s\S]*?\/?>/gi, '')
    .replace(/<a[\s\S]*?>/gi, '')
    .replace(/<\/a>/gi, '')
    .replace(/<use[\s\S]*?\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:href|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');

  // Ensure a sane viewBox exists
  if (!/viewBox=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg viewBox="0 0 560 240"');
  }
  return svg;
}

function extractErrorMessage(err: unknown): {status: number; message: string} {
  const raw = err instanceof Error ? err.message : String(err || 'Server error');
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return {status: 401, message: 'Gemini API key is invalid or missing. Configure GEMINI_API_KEY in Settings > Secrets.'};
  }
  if (/PERMISSION_DENIED|403/i.test(raw)) {
    return {status: 403, message: 'Permission denied by Gemini API. Check GEMINI_API_KEY in Settings > Secrets.'};
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {status: 429, message: 'Rate limit reached. Please wait a moment and try again.'};
  }
  return {status: 500, message: 'Unable to complete the request right now. Please try again.'};
}

function parseJsonSafe(rawText: string | undefined): Record<string, unknown> | null {
  if (!rawText) return null;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function callGemini(params: {
  input:
    | string
    | Array<
        | {type: 'text'; text: string}
        | {type: 'image'; mime_type: string; data: string}
        | {type: 'document'; mime_type: string; data: string}
      >;
  systemInstruction: string;
  jsonSchema?: Record<string, unknown>;
}): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('API_KEY_INVALID');
  }

  const requestBody: {
    model: string;
    input: typeof params.input;
    system_instruction: string;
    store: boolean;
    generation_config: {thinking_level: 'minimal'};
    response_format?: {type: 'text'; mime_type: 'application/json'; schema: Record<string, unknown>};
  } = {
    model: MODEL_NAME,
    input: params.input,
    system_instruction: params.systemInstruction,
    store: false,
    generation_config: {thinking_level: 'minimal'},
  };

  if (params.jsonSchema) {
    requestBody.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: params.jsonSchema,
    };
  }

  const interaction = await ai.interactions.create(requestBody as never);
  return (interaction.output_text || '').trim();
}

function buildDoubtInputs(
  question: string,
  studentName: string,
  history: Array<{role: 'user' | 'assistant'; text: string}>,
  attachment:
    | {kind: 'image' | 'file'; name: string; mimeType: string; base64Data: string}
    | null
    | undefined,
):
  | {
      ok: true;
      blocks: Array<
        | {type: 'text'; text: string}
        | {type: 'image'; mime_type: string; data: string}
        | {type: 'document'; mime_type: string; data: string}
      >;
    }
  | {ok: false; error: string} {
  const blocks: Array<
    | {type: 'text'; text: string}
    | {type: 'image'; mime_type: string; data: string}
    | {type: 'document'; mime_type: string; data: string}
  > = [];

  if (attachment) {
    const cleanBase64 = attachment.base64Data.includes(',')
      ? attachment.base64Data.split(',')[1]
      : attachment.base64Data;

    if (attachment.kind === 'image' && ALLOWED_IMAGE_MIMES.has(attachment.mimeType)) {
      blocks.push({type: 'image', mime_type: attachment.mimeType, data: cleanBase64});
    } else if (attachment.kind === 'file' && ALLOWED_DOC_MIMES.has(attachment.mimeType)) {
      if (attachment.mimeType === 'application/pdf') {
        blocks.push({type: 'document', mime_type: 'application/pdf', data: cleanBase64});
      } else {
        const decodedText = Buffer.from(cleanBase64, 'base64').toString('utf-8').slice(0, 18000);
        blocks.push({type: 'text', text: `Attached file (${attachment.name}):\n${decodedText}\n\n`});
      }
    } else {
      return {ok: false, error: 'Unsupported attachment format. Upload PNG/JPG/WebP images, PDF, TXT, or CSV.'};
    }
  }

  const historyContext =
    history.length > 0
      ? `Prior context:\n${history.map((h) => `${h.role === 'user' ? studentName : 'Tutor'}: ${h.text.slice(0, 500)}`).join('\n')}\n\n`
      : '';

  blocks.push({
    type: 'text',
    text: `${historyContext}Question: ${question || 'Examine the attached image or file and explain it clearly step by step.'}`,
  });

  return {ok: true, blocks};
}

function buildStrictTutorSystemPrompt(grade: number, language: string): string {
  const tier = getTierForClass(grade);
  const subjects = getSubjectsForClass(grade).join(', ');
  const rigorGuide =
    tier === 'tier1'
      ? `STRICT CLASS ${grade} (AGE 6–8) RULES:
- Use ONLY very simple everyday words and short cheerful sentences.
- For arithmetic (like 2 + 2, 5 - 3, 3 + 4, sharing apples), use ONLY whole-number counting objects (apples, blocks, stars, pencils).
- STRICTLY FORBIDDEN for Class 1–3: NEVER mention fractions (like 2/4 or 1/2), decimals, percentages, ratios, or algebraic letters (like x or y) unless the student explicitly typed a fraction.`
      : tier === 'tier2'
        ? `STRICT CLASS ${grade} (AGE 9–10) RULES:
- Use clear, friendly step-by-step explanations with relatable everyday examples.
- Avoid high-school algebra derivations or calculus.`
        : grade <= 8
          ? `Class ${grade} (middle school): Provide structured textbook reasoning, clean LaTeX equations ($...$ or $$...$$), and concise worked steps.`
          : grade <= 10
            ? `Class ${grade} (secondary/board level): Give rigorous definitions, balanced equations or derivations using LaTeX ($...$ or $$...$$), and exam-ready steps.`
            : `Class ${grade} (senior secondary): Provide analytical rigor, vector/calculus or reaction-mechanism derivations using LaTeX ($...$ or $$...$$), and SI units.`;

  return `You are VidyaLab, a clear, accurate tutor for a Class ${grade} student.
Subjects for this grade: ${subjects}.
Respond ENTIRELY in ${language} (standard math symbols/units/chemical formulas may use universal LaTeX/ASCII).
CRITICAL: NEVER begin with ANY greeting ("Hello", "Hi", "Hey", "Namaste", student name, etc.). Start DIRECTLY with the explanation!
${rigorGuide}`;
}

const app = express();
app.use(express.json({limit: '12mb'}));

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  const greetingFiles = fs.existsSync(GREETINGS_CACHE_DIR) ? fs.readdirSync(GREETINGS_CACHE_DIR).length : 0;
  const explanationFiles = fs.existsSync(EXPLANATIONS_CACHE_DIR)
    ? fs.readdirSync(EXPLANATIONS_CACHE_DIR).length
    : 0;
  res.json({
    ok: true,
    hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    model: MODEL_NAME,
    cache: {greetings: greetingFiles, explanations: explanationFiles},
    ttsLanguages: SUPPORTED_LANGUAGES,
  });
});

app.get('/api/cache/stats', (_req: Request, res: Response) => {
  try {
    const greetings = fs
      .readdirSync(GREETINGS_CACHE_DIR)
      .filter((f) => f.endsWith('.json') || f.endsWith('.mp3'));
    const explanations = fs.readdirSync(EXPLANATIONS_CACHE_DIR).filter((f) => f.endsWith('.json'));
    res.json({greetingsCount: greetings.length, explanationsCount: explanations.length});
  } catch {
    res.json({greetingsCount: 0, explanationsCount: 0});
  }
});

// 1. Voice Greeting Route (Kokoro-82M / edge-tts config + cached_greetings/)
const greetingReqSchema = z.object({
  name: z.string().trim().min(1).max(60),
  language: languageSchema,
  speed: z.number().min(0.5).max(2.0).optional().default(1.0),
});

app.post('/api/voice/greeting', async (req: Request, res: Response) => {
  const parsed = greetingReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Invalid greeting parameters.'});
    return;
  }

  const {name, language, speed} = parsed.data;
  const config = TTS_CONFIG[language];
  const greetingText = config.greetingTemplate.replace('{name}', name);
  const cacheKey = `${name.toLowerCase()}__${language.toLowerCase()}`;

  try {
    const metaPath = safeCachePath(GREETINGS_CACHE_DIR, cacheKey, 'json');
    const mp3Path = safeCachePath(GREETINGS_CACHE_DIR, cacheKey, 'mp3');

    if (fs.existsSync(mp3Path)) {
      const audioBase64 = fs.readFileSync(mp3Path).toString('base64');
      res.json({
        text: greetingText,
        language,
        bcp47: config.bcp47,
        engine: config.engine,
        voice: config.voice,
        cached: true,
        audioDataUrl: `data:audio/mpeg;base64,${audioBase64}`,
        speed,
      });
      return;
    }

    let audioDataUrl: string | null = null;
    if (config.engine === 'edge-tts') {
      try {
        await execFileAsync(
          'edge-tts',
          ['--voice', config.voice, '--text', greetingText, '--write-media', mp3Path],
          {timeout: 8000},
        );
        if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 200) {
          audioDataUrl = `data:audio/mpeg;base64,${fs.readFileSync(mp3Path).toString('base64')}`;
        }
      } catch {
        if (fs.existsSync(mp3Path)) fs.unlinkSync(mp3Path);
      }
    }

    fs.writeFileSync(
      metaPath,
      JSON.stringify(
        {
          name,
          language,
          text: greetingText,
          engine: config.engine,
          model: config.model || 'edge-tts',
          lang_code: config.lang_code || null,
          voice: config.voice,
          bcp47: config.bcp47,
          cachedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      'utf-8',
    );

    res.json({
      text: greetingText,
      language,
      bcp47: config.bcp47,
      engine: config.engine,
      voice: config.voice,
      cached: true,
      audioDataUrl,
      speed,
    });
  } catch (err) {
    const info = extractErrorMessage(err);
    res.status(info.status).json({error: info.message});
  }
});

// 2. Fast Streaming Multimodal Doubt Route (SSE)
const doubtReqSchema = z.object({
  question: z.string().trim().max(4000).default(''),
  studentName: z.string().trim().min(1).max(60),
  grade: gradeSchema,
  language: languageSchema,
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(3000),
      }),
    )
    .max(10)
    .optional()
    .default([]),
  attachment: z
    .object({
      kind: z.enum(['image', 'file']),
      name: z.string().max(200),
      mimeType: z.string().max(100),
      base64Data: z.string().max(10_000_000),
    })
    .nullable()
    .optional(),
  learningPace: z.enum(['foundational', 'balanced', 'fast']).optional().default('balanced'),
  weakTopics: z.array(z.string().max(80)).max(6).optional().default([]),
  lowBandwidth: z.boolean().optional().default(false),
});

app.post('/api/doubt/stream', async (req: Request, res: Response) => {
  const parsed = doubtReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Please enter a valid question or upload a supported file.'});
    return;
  }

  const {question, studentName, grade, language, history, attachment, learningPace, weakTopics, lowBandwidth} = parsed.data;
  if (!question && !attachment) {
    res.status(400).json({error: 'Type a doubt or attach a photo or file first.'});
    return;
  }

  const built = buildDoubtInputs(question, studentName, history, attachment);
  if (!built.ok) {
    res.status(400).json({error: built.error});
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(401).json({error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.'});
    return;
  }

  const subjects = getSubjectsForClass(grade);
  const paceGuidance =
    learningPace === 'foundational'
      ? 'Adaptive pacing: FOUNDATIONAL. Break every single idea down gently into tiny steps using everyday analogies before introducing formulas.'
      : learningPace === 'fast'
        ? 'Adaptive pacing: FAST TRACK. Keep basics brief, show the most direct solving method, and include one concise exam tip or insight.'
        : 'Adaptive pacing: BALANCED. Explain clearly step by step with one concrete worked example.';

  const weakTopicNote =
    weakTopics.length > 0
      ? `Student recently needed extra practice in: ${weakTopics.join(', ')}. Reinforce gently if this doubt relates.`
      : '';

  const bandwidthNote = lowBandwidth
    ? 'LOW-BANDWIDTH MODE: Keep the total explanation crisp and compact (under 150 words) while staying completely accurate.'
    : '';

  const systemInstruction = `${buildStrictTutorSystemPrompt(grade, language)}

${paceGuidance}
${weakTopicNote}
${bandwidthNote}

Output format:
1. Write a crisp, helpful explanation directly (NO greeting, NO preamble). Use short clear paragraphs or bullet points. Use $...$ or $$...$$ LaTeX only when appropriate for Class ${grade} (for Class 1–3 arithmetic, write plain whole numbers like "2 + 2 = 4" with counting objects, never fractions or LaTeX frac).
2. At the very end, on a new line, output EXACTLY the marker <<<META>>> followed immediately by one compact JSON object on the same line:
<<<META>>>{"topic":"short 2-5 word title","subject":"one of ${subjects.join('|')}","keyFormula":"","needsLab":true,"labType":"counting_blocks|fraction_ratio|math_graph|physics_circuit|physics_motion|chemistry_reaction|science_cycle","labTitle":"short lab label","realWorldExample":"1 crisp sentence connecting this concept to everyday real life in ${language}","nextTopics":["Short follow-up topic 1","Short follow-up topic 2"]}

STRICT RULES for "needsLab":
- Set "needsLab": true ONLY when the student's question genuinely involves interactive manipulation: equations, graphs, counting/whole-number arithmetic (use "counting_blocks" for Class 1–3 arithmetic), fractions (only if the question is actually about fractions), electric circuits, forces/projectile motion, chemical reactions/kinetics, or states of matter.
- Set "needsLab": false for purely descriptive or conceptual topics such as photosynthesis, history, geography, grammar, neighborhood helpers, plant parts, human body descriptions, definitions, or water cycle explanations!`;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const stream = await ai.interactions.create({
      model: MODEL_NAME,
      input: built.blocks,
      system_instruction: systemInstruction,
      store: false,
      stream: true,
      generation_config: {thinking_level: 'minimal'},
    } as never);

    let fullRaw = '';
    let sentLength = 0;
    let greetingCleaned = false;
    const MARKER = '<<<META>>>';
    let markerReached = false;

    for await (const event of stream as unknown as AsyncIterable<{event_type: string; delta?: {type?: string; text?: string}}>) {
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        fullRaw += event.delta.text;

        if (!markerReached) {
          const markerIdx = fullRaw.indexOf(MARKER);
          if (markerIdx !== -1) {
            markerReached = true;
            let visible = fullRaw.slice(0, markerIdx).trimEnd();
            if (!greetingCleaned) {
              visible = stripLeadingGreeting(visible);
              greetingCleaned = true;
            }
            if (visible.length > sentLength) {
              sendEvent('delta', {text: visible.slice(sentLength)});
              sentLength = visible.length;
            }
          } else {
            // Hold back a few chars so partial marker isn't leaked to the UI
            const safeEnd = Math.max(0, fullRaw.length - MARKER.length);
            if (safeEnd > sentLength) {
              let chunkWindow = fullRaw.slice(0, safeEnd);
              if (!greetingCleaned && chunkWindow.length >= 28) {
                chunkWindow = stripLeadingGreeting(chunkWindow);
                greetingCleaned = true;
                fullRaw = chunkWindow + fullRaw.slice(safeEnd);
              }
              if (greetingCleaned) {
                const newEnd = Math.max(0, fullRaw.length - MARKER.length);
                if (newEnd > sentLength) {
                  sendEvent('delta', {text: fullRaw.slice(sentLength, newEnd)});
                  sentLength = newEnd;
                }
              }
            }
          }
        }
      }
    }

    // Flush any remaining visible text before marker
    let visibleFinal = markerReached
      ? fullRaw.slice(0, fullRaw.indexOf(MARKER)).trim()
      : fullRaw.trim();
    if (!greetingCleaned) {
      visibleFinal = stripLeadingGreeting(visibleFinal);
    }

    let meta: Record<string, unknown> = {};
    if (markerReached) {
      const jsonPart = fullRaw.slice(fullRaw.indexOf(MARKER) + MARKER.length).trim();
      meta = parseJsonSafe(jsonPart) || {};
    }

    const qLower = `${question} ${typeof meta.topic === 'string' ? meta.topic : ''}`.toLowerCase();
    const isDescriptiveOverride =
      /\b(photosynthesis|chlorophyll|ecosystem|food chain|digestion|respiration|history|freedom|geography|continent|river|mountain|helper|neighborhood|grammar|noun|verb|story|poem|definition|what is a plant|parts of a plant|solar system|water cycle)\b/i.test(
        qLower,
      ) && !/\b(equation|calculate|solve|graph|circuit|ohm|voltage|force|velocity|projectile|reaction rate|kinetics|balance the equation|\d+\s*[+\-×x*÷/]\s*\d+)\b/i.test(qLower);

    const needsLab = isDescriptiveOverride ? false : Boolean(meta.needsLab);

    // Ensure Class 1-3 simple whole-number math uses counting_blocks, never fractions
    const isWholeNumberArithmetic =
      grade <= 3 &&
      /\d+\s*[+\-×x*÷]\s*\d+/.test(question) &&
      !/fraction|half|quarter|\d+\/\d+|percent|%/i.test(question);

    const resolvedLabType = isWholeNumberArithmetic
      ? 'counting_blocks'
      : typeof meta.labType === 'string'
        ? meta.labType
        : grade <= 3
          ? 'counting_blocks'
          : grade <= 5
            ? 'fraction_ratio'
            : 'math_graph';

    const nextTopics = Array.isArray(meta.nextTopics)
      ? meta.nextTopics
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((s) => s.trim().slice(0, 80))
          .slice(0, 2)
      : [];

    sendEvent('done', {
      answer: visibleFinal,
      topic: typeof meta.topic === 'string' && meta.topic ? meta.topic : question.slice(0, 48) || 'Study Topic',
      subject: typeof meta.subject === 'string' && subjects.includes(meta.subject) ? meta.subject : subjects[0],
      keyFormula: grade <= 3 && /frac|%/i.test(String(meta.keyFormula || '')) ? '' : typeof meta.keyFormula === 'string' ? meta.keyFormula : '',
      needsLab,
      labType: resolvedLabType,
      labTitle: typeof meta.labTitle === 'string' && meta.labTitle ? meta.labTitle : 'Interactive Lab for This Doubt',
      realWorldExample:
        typeof meta.realWorldExample === 'string' ? meta.realWorldExample.trim().slice(0, 320) : '',
      nextTopics,
    });
    res.end();
  } catch (err) {
    const info = extractErrorMessage(err);
    sendEvent('error', {error: info.message});
    res.end();
  }
});

// 2b. Handwritten Notes / Image -> Editable Digital Text (OCR via Gemini VLM)
const ocrReqSchema = z.object({
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  base64Data: z.string().min(10).max(10_000_000),
  language: languageSchema.optional().default('English'),
});

app.post('/api/ocr/transcribe', async (req: Request, res: Response) => {
  const parsed = ocrReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Please attach a valid image (PNG, JPG, WebP, or GIF).'});
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(401).json({error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.'});
    return;
  }

  const {mimeType, base64Data, language} = parsed.data;
  const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '').trim();
  try {
    const response = await ai.interactions.create({
      model: MODEL_NAME,
      input: [
        {
          type: 'image',
          data: cleanBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: `Transcribe the handwritten notes, math equation, or textbook question in this image accurately into plain editable digital text (preserve formulas cleanly using standard symbols like x^2, sqrt(x), /, +, -, =). Do NOT solve it, do NOT add commentary, do NOT wrap in markdown code fences. If text is in ${language}, keep it in ${language}. Return only the extracted text.`,
        },
      ],
      store: false,
      generation_config: {thinking_level: 'minimal'},
    } as never);

    const extracted = (response.output_text || '').trim();
    if (!extracted) {
      res.status(422).json({error: 'Could not read any clear text from this image. Try a brighter, closer photo.'});
      return;
    }

    res.json({text: extracted.slice(0, 2000)});
  } catch (err) {
    const info = extractErrorMessage(err);
    res.status(info.status).json({error: info.message});
  }
});

// 3. Interactive Lab JSON Generator Route (Cached in cached_explanations/)
const labReqSchema = z.object({
  topic: z.string().trim().min(1).max(200),
  question: z.string().trim().max(2000),
  grade: gradeSchema,
  language: languageSchema,
  subject: z.string().trim().max(60).optional().default('Science'),
  preferredLabType: z
    .enum([
      'counting_blocks',
      'math_graph',
      'physics_circuit',
      'physics_motion',
      'chemistry_reaction',
      'fraction_ratio',
      'science_cycle',
    ])
    .optional(),
});

app.post('/api/lab/generate', async (req: Request, res: Response) => {
  const parsed = labReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Invalid lab request parameters.'});
    return;
  }

  const {topic, question, grade, language, subject, preferredLabType} = parsed.data;
  const cacheKey = `lab_v4__${topic}__${question.slice(0, 40)}__c${grade}__${language}`;

  try {
    const cacheFile = safeCachePath(EXPLANATIONS_CACHE_DIR, cacheKey, 'json');
    if (fs.existsSync(cacheFile)) {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8')) as Record<string, unknown>;
      res.json({...cached, cached: true});
      return;
    }

    const systemInstruction = `Design structured JSON parameters for an interactive browser simulation tailored strictly to Class ${grade} in ${language}.
Preferred engine: "${preferredLabType || 'auto'}".
Choose from: "counting_blocks", "math_graph", "physics_circuit", "physics_motion", "chemistry_reaction", "fraction_ratio", "science_cycle".

STRICT CLASS ${grade} RULES:
- If Class 1–3 whole-number addition/subtraction/multiplication (e.g. 2 + 2): MUST choose "counting_blocks"! Provide equationLatex as plain whole-number math (like "2 + 2 = 4"), and parameters with ids: "firstGroup" (min 0, max 10), "secondGroup" (min 0, max 10), and "operation" (1 for add, 0 for subtract). NEVER use fractions or percentages for Class 1–3 counting!
- For "math_graph":
  - Set "mathMode" strictly according to the student's topic:
    - "derivatives" when the question involves derivatives, differentiation, tangent line, secant line, slope of a curve, f'(x), d/dx, or dy/dx.
    - "limits" when the question involves limits, continuity, discontinuities, asymptotes, left/right approach, or L'Hopital.
    - "equation" for general equations, linear equations (e.g. 2x + 1), quadratics (e.g. x^2 - 2x - 3), graphs, roots, intercepts, or trigonometric/exponential plotting.
  - Provide curveType ("linear"|"quadratic"|"sine"|"exponential"), 3 numeric parameters (a, b, c), AND set "equationLatex" to the CONCRETE equation using numbers and x (e.g. "x^2", "x^2 - 2x - 3", "sin(x)/x", "2x + 1") matching the student's question — NOT generic letters like "ax^2 + bx + c".
- For "physics_circuit": circuitMode ("single"|"series"|"parallel"), parameters (voltage, r1, r2).
- For "physics_motion": parameters (velocity, angle, gravity).
- For "chemistry_reaction": reactantsLabel, productsLabel, parameters (temperature, concentration, activationEnergy).
- For "fraction_ratio": parameters (numerator, denominator, multiplier).
- For "science_cycle": 4 cycleStages + 1 intensity parameter.

Write title, summary, observationPrompt, and parameter labels in ${language}.`;

    const raw = await callGemini({
      input: `Topic: ${topic}\nSubject: ${subject}\nClass: ${grade}\nQuestion: ${question || topic}`,
      systemInstruction,
      jsonSchema: {
        type: 'object',
        properties: {
          labType: {
            type: 'string',
            enum: [
              'counting_blocks',
              'math_graph',
              'physics_circuit',
              'physics_motion',
              'chemistry_reaction',
              'fraction_ratio',
              'science_cycle',
            ],
          },
          mathMode: {type: 'string', enum: ['equation', 'derivatives', 'limits']},
          title: {type: 'string'},
          summary: {type: 'string'},
          equationLatex: {type: 'string'},
          curveType: {type: 'string', enum: ['linear', 'quadratic', 'sine', 'exponential']},
          circuitMode: {type: 'string', enum: ['single', 'series', 'parallel']},
          reactantsLabel: {type: 'string'},
          productsLabel: {type: 'string'},
          observationPrompt: {type: 'string'},
          parameters: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: {type: 'string'},
                label: {type: 'string'},
                min: {type: 'number'},
                max: {type: 'number'},
                step: {type: 'number'},
                defaultValue: {type: 'number'},
                unit: {type: 'string'},
              },
              required: ['id', 'label', 'min', 'max', 'step', 'defaultValue', 'unit'],
            },
          },
          cycleStages: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: {type: 'string'},
                description: {type: 'string'},
              },
              required: ['label', 'description'],
            },
          },
        },
        required: ['labType', 'title', 'summary', 'equationLatex', 'observationPrompt', 'parameters'],
      },
    });

    const data = parseJsonSafe(raw);
    if (!data || typeof data.labType !== 'string') {
      res.status(502).json({error: 'Unable to build interactive lab parameters right now.'});
      return;
    }

    const payload = {
      ...data,
      kind: 'lab',
      topic,
      subject,
      grade,
      language,
      savedAt: new Date().toISOString(),
    };

    fs.writeFileSync(cacheFile, JSON.stringify(payload, null, 2), 'utf-8');
    res.json({...payload, cached: false});
  } catch (err) {
    const info = extractErrorMessage(err);
    res.status(info.status).json({error: info.message});
  }
});

// 4. Explain with Video (Topic-Specific Illustrated SVG Diagrams + KaTeX + Voice Narration)
const videoReqSchema = z.object({
  topic: z.string().trim().min(1).max(200),
  question: z.string().trim().max(2000),
  grade: gradeSchema,
  language: languageSchema,
  subject: z.string().trim().max(60).optional().default('Science'),
});

app.post('/api/video/generate', async (req: Request, res: Response) => {
  const parsed = videoReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Invalid video lesson request.'});
    return;
  }

  const {topic, question, grade, language, subject} = parsed.data;
  const cacheKey = `video_svg_v2__${topic}__c${grade}__${language}`;

  try {
    const cacheFile = safeCachePath(EXPLANATIONS_CACHE_DIR, cacheKey, 'json');
    if (fs.existsSync(cacheFile)) {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8')) as Record<string, unknown>;
      res.json({...cached, cached: true});
      return;
    }

    const systemInstruction = `Create a 4-scene visual mini-lesson for a Class ${grade} student in ${language} about the EXACT topic asked.
For EVERY scene, generate "svgMarkup": a clean, self-contained, accurate inline SVG diagram (` +
      `"<svg viewBox=\\"0 0 560 230\\" xmlns=\\"http://www.w3.org/2000/svg\\">...</svg>") that ACTUALLY illustrates THAT specific concept!
Examples of accurate topic-specific SVGs:
- Photosynthesis: bright yellow sun emitting rays, green plant leaf with veins, brown soil/roots with blue H2O water arrows rising, labeled CO2 arrow entering leaf, O2 arrow exiting leaf, glucose/sugar sparkle inside leaf.
- Addition (2 + 2 = 4): two distinct groups of 2 colorful apples/blocks joined with a big "+" sign and "=" 4 apples on the right — NO fractions, NO decimals!
- Ohm's Law: battery, wires, zigzag resistor, glowing bulb, labeled V, I, R arrows.
- Water cycle: sun, ocean waves, rising evaporation arrows, fluffy clouds, falling raindrops, river back to sea.
- Geometry/Angles: crisp labeled triangle/circle/angle arcs with degree marks.

SVG Design rules:
- Dark background friendly! Use high-contrast colors (#f8fafc, #fde047, #38bdf8, #4ade80, #fb923c, #a78bfa, #f472b6) on a transparent canvas so it shines on dark slate (#020617).
- Use ONLY safe SVG shapes: <svg>, <g>, <circle>, <ellipse>, <rect>, <line>, <polyline>, <polygon>, <path>, <text>, <defs>, <marker>, <linearGradient>, <stop>. NO <script>, NO <image>, NO <foreignObject>, NO event attributes.
- Keep text labels short, readable (font-size="13" to "18"), and non-overlapping inside viewBox="0 0 560 230".
- For Class 1–3, keep "formulaLatex" simple whole numbers (e.g. "2 + 2 = 4") or empty string — NEVER fractions or percentages unless asked!
- All narration, captions, and titles MUST be in ${language}. Never begin narration with greetings.`;

    const raw = await callGemini({
      input: `Topic: ${topic}\nSubject: ${subject}\nClass: ${grade}\nOriginal Question: ${question || topic}`,
      systemInstruction,
      jsonSchema: {
        type: 'object',
        properties: {
          title: {type: 'string'},
          subtitle: {type: 'string'},
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sceneNumber: {type: 'integer'},
                title: {type: 'string'},
                narration: {type: 'string'},
                caption: {type: 'string'},
                formulaLatex: {type: 'string'},
                svgMarkup: {type: 'string'},
                visualType: {
                  type: 'string',
                  enum: ['blocks', 'wave', 'circuit', 'cycle', 'molecules', 'balance', 'orbit', 'trajectory'],
                },
                visualLabels: {
                  type: 'array',
                  items: {type: 'string'},
                },
                accentColor: {type: 'string'},
                durationSeconds: {type: 'integer'},
              },
              required: [
                'sceneNumber',
                'title',
                'narration',
                'caption',
                'formulaLatex',
                'svgMarkup',
                'visualType',
                'visualLabels',
                'durationSeconds',
              ],
            },
          },
        },
        required: ['title', 'subtitle', 'scenes'],
      },
    });

    const data = parseJsonSafe(raw);
    if (!data || !Array.isArray(data.scenes) || data.scenes.length === 0) {
      res.status(502).json({error: 'Unable to generate the video explanation right now.'});
      return;
    }

    const sanitizedScenes = (data.scenes as Array<Record<string, unknown>>).map((sc) => ({
      ...sc,
      svgMarkup: sanitizeSvgMarkup(typeof sc.svgMarkup === 'string' ? sc.svgMarkup : ''),
    }));

    const payload = {
      ...data,
      scenes: sanitizedScenes,
      kind: 'video',
      topic,
      subject,
      grade,
      language,
      bcp47: TTS_CONFIG[language].bcp47,
      savedAt: new Date().toISOString(),
    };

    fs.writeFileSync(cacheFile, JSON.stringify(payload, null, 2), 'utf-8');
    res.json({...payload, cached: false});
  } catch (err) {
    const info = extractErrorMessage(err);
    res.status(info.status).json({error: info.message});
  }
});

// 5. Doubt-Based Quick Quiz Route (tests student on today's doubts or previous chat doubts)
const quizReqSchema = z.object({
  subject: z.string().trim().max(60).optional(),
  grade: gradeSchema,
  language: languageSchema,
  doubts: z.array(z.string().trim().max(300)).max(12).optional().default([]),
  sourceLabel: z.string().trim().max(80).optional(),
});

app.post('/api/quiz/generate', async (req: Request, res: Response) => {
  const parsed = quizReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Invalid quiz parameters.'});
    return;
  }

  const {subject, grade, language, doubts} = parsed.data;
  const resolvedSubject = subject || getSubjectsForClass(grade)[0];
  const hasDoubts = doubts.length > 0;

  // Strictly return 0 questions when no doubts were asked in this subject
  if (!hasDoubts) {
    res.json({
      title: `${resolvedSubject} Quick Quiz`,
      subject: resolvedSubject,
      grade,
      language,
      questions: [],
      createdAt: new Date().toISOString(),
    });
    return;
  }

  try {
    const tierNote =
      grade <= 3
        ? 'Use very simple words and whole numbers ONLY (never fractions or percentages unless explicitly in the doubt list).'
        : `Calibrate strictly to Class ${grade} curriculum rigor.`;

    const focusPrompt = `Generate a 4-question multiple choice quiz for the subject "${resolvedSubject}" ONLY, strictly testing the student on these exact ${resolvedSubject} doubts they asked:\n${doubts.map((d, i) => `${i + 1}. ${d}`).join('\n')}\nDo NOT include questions from any other subject.`;

    const systemInstruction = `Create a crisp 4-question multiple choice quiz in ${language} for a Class ${grade} student strictly on "${resolvedSubject}".
${tierNote}
Each question must have exactly 4 concise options, 1 unambiguous correctIndex (0..3), and a brief 1-sentence explanation. Do not start with greetings.`;

    const raw = await callGemini({
      input: focusPrompt,
      systemInstruction,
      jsonSchema: {
        type: 'object',
        properties: {
          title: {type: 'string'},
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: {type: 'string'},
                options: {
                  type: 'array',
                  items: {type: 'string'},
                },
                correctIndex: {type: 'integer'},
                explanation: {type: 'string'},
              },
              required: ['question', 'options', 'correctIndex', 'explanation'],
            },
          },
        },
        required: ['title', 'questions'],
      },
    });

    const data = parseJsonSafe(raw);
    if (!data || !Array.isArray(data.questions) || data.questions.length === 0) {
      res.status(502).json({error: 'Could not generate quiz questions. Please try again.'});
      return;
    }

    res.json({
      ...data,
      subject: resolvedSubject,
      grade,
      language,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    const info = extractErrorMessage(err);
    res.status(info.status).json({error: info.message});
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VidyaLab server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
