export const ORPHEUS_VOICES = [
  { id: 'troy', label: 'Troy', gender: 'Male' },
  { id: 'daniel', label: 'Daniel', gender: 'Male' },
  { id: 'austin', label: 'Austin', gender: 'Male' },
  { id: 'hannah', label: 'Hannah', gender: 'Female' },
  { id: 'diana', label: 'Diana', gender: 'Female' },
  { id: 'autumn', label: 'Autumn', gender: 'Female' },
] as const;

export type OrpheusVoiceId = (typeof ORPHEUS_VOICES)[number]['id'];

export const DEFAULT_ORPHEUS_VOICE: OrpheusVoiceId = 'troy';

/**
 * Strips markdown, links, URLs, and decorative symbols so TTS reads clean natural speech.
 */
export function sanitizeForSpeech(raw: string): string {
  if (!raw) return '';
  return raw
    // Convert markdown links [label](url) to just label
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|#[^\s)]*)\)/g, '$1')
    // Remove raw URLs
    .replace(/https?:\/\/[^\s]+/g, '')
    // Remove fenced code blocks
    .replace(/```[\s\S]*?```/g, ' ')
    // Remove inline code backticks while keeping content
    .replace(/`([^`]+)`/g, '$1')
    // Remove markdown headings, bold/italic markers, blockquotes, list bullets
    .replace(/^[#>*-]+\s+/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/[•▸|]/g, ', ')
    // Strip common emojis/pictographs so TTS doesn't choke
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    // Collapse whitespace and stray punctuation
    .replace(/\s*,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits text into chunks <= maxLen characters (Groq Orpheus has a 200-char max per call).
 */
export function splitTextForOrpheus(raw: string, maxLen = 190): string[] {
  const clean = sanitizeForSpeech(raw);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushOversizedSentence = (sentence: string) => {
    const words = sentence.split(/\s+/);
    let part = '';
    for (const word of words) {
      if (word.length > maxLen) {
        if (part) {
          chunks.push(part);
          part = '';
        }
        for (let i = 0; i < word.length; i += maxLen) {
          chunks.push(word.slice(i, i + maxLen));
        }
        continue;
      }
      const next = part ? `${part} ${word}` : word;
      if (next.length <= maxLen) {
        part = next;
      } else {
        if (part) chunks.push(part);
        part = word;
      }
    }
    if (part) chunks.push(part);
  };

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      // Try splitting long sentence at commas/semicolons first
      const clauses = sentence.split(/(?<=[,;:])\s+/).filter(Boolean);
      for (const clause of clauses) {
        if (clause.length > maxLen) {
          if (current) {
            chunks.push(current);
            current = '';
          }
          pushOversizedSentence(clause);
        } else {
          const next = current ? `${current} ${clause}` : clause;
          if (next.length <= maxLen) {
            current = next;
          } else {
            if (current) chunks.push(current);
            current = clause;
          }
        }
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxLen) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}
