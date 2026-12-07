import { NextResponse } from 'next/server';
import {
  DEFAULT_ORPHEUS_VOICE,
  ORPHEUS_VOICES,
  OrpheusVoiceId,
  sanitizeForSpeech,
  splitTextForOrpheus,
} from '@/lib/voice';

const GROQ_TTS_URL = 'https://api.groq.com/openai/v1/audio/speech';
const TTS_MODEL = 'canopylabs/orpheus-v1-english';

const VALID_VOICE_IDS = new Set<string>(ORPHEUS_VOICES.map((v) => v.id));

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GROK_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'API key not configured' }, { status: 500 });
    }

    const body = await req.json();
    const rawText = typeof body?.text === 'string' ? body.text : '';
    const requestedVoice = typeof body?.voice === 'string' ? body.voice.toLowerCase() : '';
    const voice: OrpheusVoiceId = VALID_VOICE_IDS.has(requestedVoice)
      ? (requestedVoice as OrpheusVoiceId)
      : DEFAULT_ORPHEUS_VOICE;

    const cleaned = sanitizeForSpeech(rawText);
    if (!cleaned) {
      return NextResponse.json({ error: 'Text is required for speech synthesis' }, { status: 400 });
    }

    // Orpheus v1 English enforces a 200-character maximum per request
    const input = cleaned.length <= 195 ? cleaned : splitTextForOrpheus(cleaned, 195)[0];

    const response = await fetch(GROQ_TTS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: TTS_MODEL,
        voice,
        input,
        response_format: 'wav',
      }),
    });

    if (!response.ok) {
      let errorMessage = 'Text-to-speech request failed';
      let errorCode = response.status === 429 ? 'RATE_LIMIT' : 'TTS_ERROR';
      try {
        const errJson = await response.json();
        errorMessage = errJson?.error?.message || errorMessage;
        if (errJson?.error?.code) {
          errorCode = errJson.error.code;
        }
      } catch {
        // ignore non-JSON error
      }
      return NextResponse.json(
        {
          error: errorMessage,
          code: errorCode,
        },
        { status: response.status }
      );
    }

    const audioArrayBuffer = await response.arrayBuffer();
    return new NextResponse(audioArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: unknown) {
    console.error('[Voice TTS Error]:', error);
    const message = error instanceof Error ? error.message : 'TTS error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
