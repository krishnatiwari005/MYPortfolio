import { NextResponse } from 'next/server';
import { sanitizeForSpeech } from '@/lib/voice';

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

const AGENT_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
] as const;

export interface ResumeLineInput {
  lineIndex: number;
  pageNumber: number;
  text: string;
}

export interface ResumeWalkthroughStep {
  id: string;
  section: string;
  subtitle: string;
  startLine: number;
  endLine: number;
  spokenText: string;
}

export interface ResumeWalkthroughPlan {
  quickSummary: string;
  highlights: string[];
  steps: ResumeWalkthroughStep[];
  closingSummary: string;
  modelUsed: string;
}

interface RawBatchResponse {
  quickSummary?: string;
  highlights?: unknown[];
  steps?: {
    section?: string;
    subtitle?: string;
    startLine?: number;
    endLine?: number;
    spokenText?: string;
  }[];
  closingSummary?: string;
}

function cleanJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

function normalizeLines(raw: unknown): ResumeLineInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is ResumeLineInput =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ResumeLineInput).lineIndex === 'number' &&
        typeof (item as ResumeLineInput).pageNumber === 'number' &&
        typeof (item as ResumeLineInput).text === 'string' &&
        (item as ResumeLineInput).text.trim().length > 0
    )
    .map((item) => ({
      lineIndex: Math.floor(item.lineIndex),
      pageNumber: Math.max(1, Math.floor(item.pageNumber)),
      text: item.text.trim().slice(0, 320),
    }))
    .sort((a, b) => a.lineIndex - b.lineIndex);
}

function repairStepCoverage(
  rawSteps: RawBatchResponse['steps'],
  batchLines: ResumeLineInput[]
): ResumeWalkthroughStep[] {
  if (batchLines.length === 0) return [];
  const minLine = batchLines[0].lineIndex;
  const maxLine = batchLines[batchLines.length - 1].lineIndex;

  const cleaned = (Array.isArray(rawSteps) ? rawSteps : [])
    .map((s) => {
      const start = Math.max(minLine, Math.min(maxLine, Math.floor(Number(s?.startLine ?? minLine))));
      const end = Math.max(start, Math.min(maxLine, Math.floor(Number(s?.endLine ?? start))));
      const spoken = sanitizeForSpeech(typeof s?.spokenText === 'string' ? s.spokenText : '');
      const section =
        typeof s?.section === 'string' && s.section.trim() ? s.section.trim().slice(0, 60) : 'Resume Section';
      const subtitle =
        typeof s?.subtitle === 'string' && s.subtitle.trim()
          ? s.subtitle.trim().slice(0, 90)
          : `Lines ${start + 1}–${end + 1}`;
      return { section, subtitle, startLine: start, endLine: end, spokenText: spoken };
    })
    .filter((s) => s.spokenText.length > 0)
    .sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);

  if (cleaned.length === 0) {
    return [];
  }

  // Ensure monotonic, gap-free section coverage by snapping boundaries cleanly
  const finalSteps: ResumeWalkthroughStep[] = [];
  let cursor = minLine;

  for (let i = 0; i < cleaned.length; i++) {
    const step = cleaned[i];
    if (step.endLine < cursor) continue;
    const adjustedStart = Math.min(step.startLine, cursor);
    const isLast = i === cleaned.length - 1;
    const adjustedEnd = isLast ? maxLine : Math.max(adjustedStart, step.endLine);

    finalSteps.push({
      id: `step-${finalSteps.length}`,
      section: step.section,
      subtitle: step.subtitle,
      startLine: adjustedStart,
      endLine: adjustedEnd,
      spokenText: step.spokenText,
    });
    cursor = adjustedEnd + 1;
  }

  if (finalSteps.length > 0 && finalSteps[finalSteps.length - 1].endLine < maxLine) {
    finalSteps[finalSteps.length - 1].endLine = maxLine;
  }

  return finalSteps;
}

async function runGroqJsonPrompt(
  apiKey: string,
  system: string,
  prompt: string
): Promise<{ parsed: RawBatchResponse; modelUsed: string }> {
  let lastError: unknown = null;

  for (const modelId of AGENT_MODELS) {
    try {
      const payload: Record<string, unknown> = {
        model: modelId,
        temperature: 0.35,
        max_completion_tokens: 4096,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
      };

      // Keep reasoning concise on GPT-OSS models so output tokens aren't exhausted by reasoning
      if (modelId.startsWith('openai/gpt-oss')) {
        payload.reasoning_effort = 'low';
      }

      const response = await fetch(GROQ_CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        let msg = `Groq HTTP ${response.status}`;
        try {
          const errJson = await response.json();
          msg = errJson?.error?.message || msg;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      const data = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = data?.choices?.[0]?.message?.content || '';
      if (!content.trim()) {
        throw new Error(`Empty output from ${modelId}`);
      }

      const parsed = JSON.parse(cleanJsonString(content)) as RawBatchResponse;
      if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
        throw new Error(`No steps returned by ${modelId}`);
      }

      return { parsed, modelUsed: modelId };
    } catch (err) {
      console.error(`[Resume Agent ${modelId} Error]:`, err);
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to generate resume walkthrough');
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GROK_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GROK_API_KEY is not configured' }, { status: 500 });
    }

    const body = await req.json();
    const lines = normalizeLines(body?.lines);
    const candidateName =
      typeof body?.candidateName === 'string' && body.candidateName.trim()
        ? body.candidateName.trim()
        : 'Krishna Tiwari';

    if (lines.length === 0) {
      return NextResponse.json(
        { error: 'No readable text lines were found in this resume PDF.' },
        { status: 400 }
      );
    }

    // Group into batches of up to 75 lines (most 1-2 page resumes fit in a single request)
    const BATCH_SIZE = 75;
    const batches: ResumeLineInput[][] = [];
    for (let i = 0; i < lines.length; i += BATCH_SIZE) {
      batches.push(lines.slice(i, i + BATCH_SIZE));
    }

    let quickSummary = '';
    let highlights: string[] = [];
    let closingSummary = '';
    let modelUsed: string = AGENT_MODELS[0];
    const allSteps: ResumeWalkthroughStep[] = [];

    const systemPrompt = `You are a live AI Resume Presenter explaining ${candidateName}'s resume section by section to a recruiter or visitor while a hand pointer guides them down the PDF.

CRITICAL RULES:
1. Output ONLY valid JSON matching the requested schema.
2. Group the resume into its natural logical SECTIONS from top to bottom (for example: Profile & Contact, Education, Experience, Key Projects, Technical Skills, Certifications & Achievements). Cover the full line range sequentially without skipping any section.
3. EXPLAIN, DO NOT JUST READ THE RESUME VERBATIM: Never read raw punctuation, phone numbers, URLs, or word-for-word bullet text aloud. Instead, explain each section like an articulate mentor — describe what ${candidateName} studied, what he built, how the systems work, the real-world impact, and why his skills stand out.
4. Keep every spokenText, quickSummary, and closingSummary in natural, warm spoken English (2 to 4 concise sentences per section). NEVER include markdown (** * #), emojis, bullet symbols, or raw URLs.`;

    for (let b = 0; b < batches.length; b++) {
      const batch = batches[b];
      const isFirst = b === 0;
      const isLast = b === batches.length - 1;
      const minLine = batch[0].lineIndex;
      const maxLine = batch[batch.length - 1].lineIndex;

      const formattedLines = batch
        .map((l) => `[L${l.lineIndex} | P${l.pageNumber}] ${l.text}`)
        .join('\n');

      const prompt = `Create a section-by-section spoken explanation for lines L${minLine}..L${maxLine} of ${candidateName}'s resume (batch ${b + 1} of ${batches.length}).

RESUME CONTENT:
${formattedLines}

Return valid JSON with this exact schema:
{
  ${isFirst ? `"quickSummary": "2-3 sentence crisp executive summary of the entire resume and ${candidateName}'s strongest value proposition.",\n  "highlights": ["3-5 word highlight 1", "3-5 word highlight 2", "3-5 word highlight 3"],` : ''}
  "steps": [
    {
      "section": "Section Title (e.g. Profile & Contact, Education, Experience, Projects, Technical Skills, Achievements)",
      "subtitle": "Short 4-8 word label of what this section covers",
      "startLine": ${minLine},
      "endLine": ${Math.min(maxLine, minLine + 5)},
      "spokenText": "Conversational 2-4 sentence explanation of this section (explain the meaning, architecture, and impact — do not read lines verbatim)."
    }
  ]${isLast ? `,\n  "closingSummary": "1-2 sentence final wrap-up takeaway summarizing why ${candidateName} is a strong fit."` : ''}
}`;

      const { parsed, modelUsed: used } = await runGroqJsonPrompt(apiKey, systemPrompt, prompt);
      modelUsed = used;

      if (isFirst) {
        quickSummary = sanitizeForSpeech(parsed.quickSummary || '');
        if (Array.isArray(parsed.highlights)) {
          highlights = parsed.highlights
            .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
            .slice(0, 4)
            .map((h) => sanitizeForSpeech(h));
        }
      }

      if (isLast) {
        closingSummary = sanitizeForSpeech(parsed.closingSummary || '');
      }

      const batchSteps = repairStepCoverage(parsed.steps, batch);
      for (const step of batchSteps) {
        allSteps.push({
          ...step,
          id: `step-${allSteps.length}`,
        });
      }
    }

    if (!quickSummary) {
      quickSummary = sanitizeForSpeech(
        `${candidateName} is an AI and Machine Learning Engineer with hands-on experience building agentic AI systems, LLM-powered applications, and full-stack software solutions.`
      );
    }

    if (!closingSummary) {
      closingSummary = sanitizeForSpeech(
        `To wrap up, ${candidateName} combines strong computer science fundamentals with practical production experience in agentic AI, machine learning, and full-stack engineering.`
      );
    }

    const plan: ResumeWalkthroughPlan = {
      quickSummary,
      highlights,
      steps: allSteps,
      closingSummary,
      modelUsed,
    };

    return NextResponse.json(plan);
  } catch (error: unknown) {
    console.error('[Resume Agent API Error]:', error);
    const message = error instanceof Error ? error.message : 'Unable to run Resume Agent right now.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
