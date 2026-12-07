import { NextResponse } from 'next/server';

const GROQ_STT_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const STT_MODELS = ['whisper-large-v3-turbo', 'whisper-large-v3'] as const;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB safety limit

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GROK_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'API key not configured' }, { status: 500 });
    }

    const formData = await req.formData();
    const audioFile = formData.get('audio');
    const language = formData.get('language');

    if (!(audioFile instanceof File) || audioFile.size === 0) {
      return NextResponse.json({ error: 'Valid audio file is required' }, { status: 400 });
    }

    if (audioFile.size > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: 'Audio recording is too large' }, { status: 413 });
    }

    const audioBuffer = await audioFile.arrayBuffer();
    const mimeType = audioFile.type || 'audio/webm';
    const fileName = audioFile.name || 'recording.webm';

    let lastErrorStatus = 500;
    let lastErrorMessage = 'Speech transcription failed';

    for (const model of STT_MODELS) {
      const groqForm = new FormData();
      groqForm.append('file', new Blob([audioBuffer], { type: mimeType }), fileName);
      groqForm.append('model', model);
      groqForm.append('response_format', 'json');
      groqForm.append('temperature', '0');

      if (typeof language === 'string' && language.trim() && language !== 'auto') {
        groqForm.append('language', language.trim());
      }

      const response = await fetch(GROQ_STT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: groqForm,
      });

      if (response.ok) {
        const data = (await response.json()) as { text?: string };
        return NextResponse.json({
          text: (data.text || '').trim(),
          model,
        });
      }

      lastErrorStatus = response.status;
      try {
        const errJson = await response.json();
        lastErrorMessage = errJson?.error?.message || lastErrorMessage;
      } catch {
        // ignore non-JSON error body
      }

      // Retry with fallback Whisper model on rate limit or transient upstream error
      if (response.status === 429 || response.status >= 500) {
        continue;
      }

      break;
    }

    return NextResponse.json({ error: lastErrorMessage }, { status: lastErrorStatus });
  } catch (error: unknown) {
    console.error('[Voice STT Error]:', error);
    const message = error instanceof Error ? error.message : 'Transcription error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
