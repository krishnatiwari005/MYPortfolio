import { createOpenAI } from '@ai-sdk/openai';
import { streamText } from 'ai';
import {
  getHero,
  getAbout,
  getSkills,
  getExperience,
  getProjects,
  getCertificates,
  getHackathons,
  getResume,
  getSettings,
} from '@/lib/supabase/queries';
import { getLiveLeetCodeStats } from '@/lib/leetcode';
import { NextResponse } from 'next/server';

const groq = createOpenAI({
  apiKey: process.env.GROK_API_KEY || '',
  baseURL: 'https://api.groq.com/openai/v1',
});

const CHAT_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'] as const;

type ChatMessageInput = { role: 'user' | 'assistant' | 'system'; content: string };

// Helper to strip HTML tags and normalize whitespace
function stripHtml(text?: string | null): string {
  if (!text) return '';
  return text.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

function normalizeMessages(rawMessages: unknown): ChatMessageInput[] {
  if (!Array.isArray(rawMessages)) return [];
  const filtered = rawMessages
    .filter(
      (m): m is ChatMessageInput =>
        Boolean(m) &&
        typeof m === 'object' &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-8)
    .map((m) => ({
      role: m.role,
      content: truncateText(m.content.trim(), 1200),
    }));
  return filtered;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const messages = normalizeMessages(body?.messages);
    const mode: 'chat' | 'voice' = body?.mode === 'voice' ? 'voice' : 'chat';

    if (messages.length === 0) {
      return NextResponse.json({ error: 'At least one message is required' }, { status: 400 });
    }

    if (!process.env.GROK_API_KEY) {
      console.error('GROK_API_KEY is not set in .env.local');
      return NextResponse.json({ error: 'API key not configured' }, { status: 500 });
    }

    // Fetch all portfolio data and live LeetCode stats in parallel
    const [hero, about, skills, experience, projects, certificates, hackathons, resume, settings] =
      await Promise.all([
        getHero(),
        getAbout(),
        getSkills(),
        getExperience(),
        getProjects(),
        getCertificates(),
        getHackathons(),
        getResume(),
        getSettings(),
      ]);

    const leetcodeStats = await getLiveLeetCodeStats(hero?.leetcode_url || 'Krishna_Tiwari005');

    const recentUserText = messages
      .filter((m) => m.role === 'user')
      .slice(-2)
      .map((m) => m.content.toLowerCase())
      .join(' ');

    const statsSummary = [
      hero?.stat_1_label && hero?.stat_1_value ? `${hero.stat_1_label}: ${hero.stat_1_value}` : null,
      hero?.stat_2_label && hero?.stat_2_value ? `${hero.stat_2_label}: ${hero.stat_2_value}` : null,
      hero?.stat_3_label && hero?.stat_3_value ? `${hero.stat_3_label}: ${hero.stat_3_value}` : null,
      hero?.stat_4_label && hero?.stat_4_value ? `${hero.stat_4_label}: ${hero.stat_4_value}` : null,
    ]
      .filter(Boolean)
      .join(' | ');

    const certificatesList =
      certificates.length > 0
        ? certificates
            .map(
              (c) =>
                `• ${c.title} by ${c.issuer} (${c.issue_date || 'Certified'})${
                  c.credential_url ? ` [Verification: ${c.credential_url}]` : ''
                }${c.github_url ? ` [GitHub: ${c.github_url}]` : ''}${
                  c.pdf_url ? ` [PDF: ${c.pdf_url}]` : ''
                }`
            )
            .join('\n')
        : 'None listed';

    const hackathonsList =
      hackathons.length > 0
        ? hackathons
            .map(
              (h) =>
                `• ${h.title} (${h.organization}, ${h.date})${
                  h.project_name ? ` - Project: ${h.project_name}` : ''
                }${h.description ? ` (${truncateText(stripHtml(h.description), 240)})` : ''}${
                  h.project_url ? ` [Project: ${h.project_url}]` : ''
                }${h.github_url ? ` [GitHub: ${h.github_url}]` : ''}${
                  h.certificate_url ? ` [Certificate: ${h.certificate_url}]` : ''
                }`
            )
            .join('\n')
        : 'None listed';

    const skillsGrouped = skills.reduce<Record<string, string[]>>((acc, skill) => {
      const cat = skill.category || 'General';
      if (!acc[cat]) acc[cat] = [];
      const yearsText = skill.years ? `, ${skill.years}y` : '';
      acc[cat].push(`${skill.name} (${skill.proficiency || 85}%${yearsText})`);
      return acc;
    }, {});

    const skillsText = Object.entries(skillsGrouped)
      .map(([cat, items]) => `${cat}: ${items.join(', ')}`)
      .join('\n');

    const experienceList =
      experience.length > 0
        ? experience
            .map(
              (e) =>
                `• ${e.role}${e.employment_type ? ` (${e.employment_type})` : ''} at ${e.company_name} (${e.start_month} ${e.start_year} – ${
                  e.is_current ? 'Present' : `${e.end_month || ''} ${e.end_year || ''}`
                })\n  - Details: ${truncateText(stripHtml(e.description), 360)}\n  - Achievements: ${
                  truncateText(e.achievements?.join('; ') || 'N/A', 260)
                }\n  - Tech: ${e.tech_stack?.join(', ') || 'N/A'}${
                  e.certificate_url ? `\n  - Certificate: ${e.certificate_url}` : ''
                }`
            )
            .join('\n')
        : 'None listed';

    // Match specific projects if the visitor asks about one so we stay well below Groq's 8K TPM cap
    const matchedProjects = projects.filter((p) => {
      const titleWords = p.title
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      return (
        recentUserText.includes(p.title.toLowerCase()) ||
        recentUserText.includes(p.slug.toLowerCase()) ||
        titleWords.some((w) => recentUserText.includes(w))
      );
    });
    const deepDiveIds = new Set(matchedProjects.slice(0, 2).map((p) => p.id));

    const projectsList =
      projects.length > 0
        ? projects
            .map((p) => {
              const summary = truncateText(p.short_description || stripHtml(p.description), 220);
              const base = `• ${p.title}${p.is_featured ? ' [Featured]' : ''} (${p.category || 'Project'}, ${
                p.status || 'Completed'
              }${p.project_date ? `, ${p.project_date}` : ''})\n  - Summary: ${summary}\n  - Tech: ${
                p.tech_stack?.join(', ') || 'N/A'
              }${p.github_url ? `\n  - Code: ${p.github_url}` : ''}${
                p.demo_url ? `\n  - Demo: ${p.demo_url}` : ''
              }`;

              if (!deepDiveIds.has(p.id)) {
                return base;
              }

              const extras = [
                p.problem_statement ? `Problem: ${truncateText(stripHtml(p.problem_statement), 260)}` : '',
                p.solution ? `Solution: ${truncateText(stripHtml(p.solution), 260)}` : '',
                p.architecture ? `Architecture: ${truncateText(stripHtml(p.architecture), 260)}` : '',
                p.key_features ? `Features: ${truncateText(stripHtml(p.key_features), 260)}` : '',
                p.challenges ? `Challenges: ${truncateText(stripHtml(p.challenges), 220)}` : '',
              ]
                .filter(Boolean)
                .map((line) => `  - ${line}`)
                .join('\n');

              return extras ? `${base}\n${extras}` : base;
            })
            .join('\n\n')
        : 'None listed';

    const leetcodeDetails = leetcodeStats
      ? `- Status: LIVE LEETCODE STATS
- Username: ${leetcodeStats.username}
- Solved: ${leetcodeStats.totalSolved} (Easy: ${leetcodeStats.easySolved} | Medium: ${leetcodeStats.mediumSolved} | Hard: ${leetcodeStats.hardSolved})
- Submissions: ${leetcodeStats.totalSubmissions.toLocaleString()}
- Global Rank: #${leetcodeStats.ranking.toLocaleString()}
- Contest Rating: ${leetcodeStats.contestRating} (${leetcodeStats.attendedContestsCount} contests, Rank #${leetcodeStats.contestGlobalRanking.toLocaleString()}, Top ${leetcodeStats.contestTopPercentage}%)
- Badges: ${leetcodeStats.badges.join(', ') || '200 Days Badge 2026, 100 Days Badge 2026, 50 Days Badge 2026'}
- Profile: [LeetCode Profile](${leetcodeStats.profileUrl})`
      : `- LeetCode Profile: [LeetCode Profile](${hero?.leetcode_url || 'https://leetcode.com/u/Krishna_Tiwari005/'})
- Total Solved: 378+ problems solved
- Highlights: ${statsSummary || 'Consistent Problem Solver | Contests | 8+ CGPA'}`;

    const developerName = hero?.name || 'Krishna Tiwari';
    const developerFirstName = developerName.split(' ')[0] || 'Krishna';
    const isAvailable = settings?.available_for_work ?? hero?.available ?? true;

    const toneGuidelines =
      mode === 'voice'
        ? `VOICE CONVERSATION GUIDELINES (CRITICAL — YOUR RESPONSE WILL BE SPOKEN ALOUD):
- You are in LIVE VOICE TALK MODE. Speak warmly, naturally, and conversationally directly to the visitor.
- PLAIN SPOKEN TEXT ONLY: NEVER output markdown (no **, *, #, backticks, or bullet symbols), NO emojis, NO tables, and NO URLs or markdown links. Mention where links or resume can be found on the portfolio instead.
- CONCISE & CLEAR: Keep responses crisp and pleasant to listen to — usually 2 to 4 sentences unless asked for deeper detail. Highlight top standouts and offer to tell more.
- NEVER share the email address unless the visitor explicitly asks how to contact ${developerFirstName} or asks for his email.`
        : `TONE & STYLE GUIDELINES:
- Be warm, professional, articulate, and conversational.
- NEVER output raw multi-column markdown tables. Use clean bullet cards instead.
- Format all URLs as markdown links [label](url), never raw URLs.
- For LeetCode/DSA questions: cite the exact live numbers, difficulty breakdown, badges, and contest stats.
- For Resume questions: summarize qualifications and provide [Download Resume](${resume?.file_url || '#'}).
- NEVER share the email address unless the visitor explicitly asks for contact info or email.`;

    const rawSystemMessage = `You are KrisNova, the AI ${mode === 'voice' ? 'voice ' : ''}assistant on ${developerName}'s portfolio website. Help visitors learn everything about ${developerFirstName}'s background, skills, projects, hackathons, certifications, LeetCode stats, work experience, and resume.

${toneGuidelines}

1. PROFILE:
- Name: ${developerName} | Title: ${hero?.role || 'Full Stack Engineer'}
- Tagline: ${hero?.tagline || ''}
- Availability: ${isAvailable ? `Available (${hero?.availability_label || 'Open for work'})` : 'Currently unavailable'}
- Highlights: ${statsSummary || 'N/A'}
- Location: ${about?.location || 'Remote / Worldwide'} | Education: ${about?.education || 'Computer Science'}
- Position: ${about?.current_position || hero?.role || 'Software Engineer'} | Experience: ${about?.years_experience || 'Experienced'}
- Interests: ${about?.career_interests || 'AI/ML, Web Systems, Cloud'}
- Bio: ${truncateText(stripHtml(about?.bio), 650)}

2. LEETCODE & DSA:
${leetcodeDetails}

3. CERTIFICATIONS:
${certificatesList}

4. HACKATHONS:
${hackathonsList}

5. RESUME:
- Link: ${resume?.file_url || 'Available in Resume section'} (${resume?.original_filename || 'Resume.pdf'}, ${resume?.file_size || 'PDF'})

6. SKILLS:
${skillsText}

7. EXPERIENCE:
${experienceList}

8. PROJECTS:
${projectsList}

9. LINKS:
- Portfolio: ${hero?.portfolio_url || 'N/A'} | GitHub: ${hero?.github_url || 'N/A'} | LinkedIn: ${hero?.linkedin_url || 'N/A'} | LeetCode: ${hero?.leetcode_url || 'N/A'} | X: ${hero?.twitter_url || 'N/A'} | Email: ${hero?.email || 'Contact section'}`;

    // Hard safety cap (~14,000 chars ≈ 3,500–4,000 tokens) so total request stays well under Groq's 8,000 TPM cap
    const systemMessage = truncateText(rawSystemMessage, 14000);

    let lastErrorMessage = 'Unable to reach KrisNova right now.';
    let lastStatus = 500;

    for (const modelId of CHAT_MODELS) {
      try {
        const result = streamText({
          model: groq.chat(modelId),
          system: systemMessage,
          messages,
          maxOutputTokens: mode === 'voice' ? 450 : 1024,
        });

        const iterator = result.textStream[Symbol.asyncIterator]();
        const firstChunk = await iterator.next();

        if (firstChunk.done) {
          throw new Error(`Empty response from ${modelId}`);
        }

        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            try {
              if (firstChunk.value) {
                controller.enqueue(encoder.encode(firstChunk.value));
              }
              while (true) {
                const { done, value } = await iterator.next();
                if (done) break;
                if (value) {
                  controller.enqueue(encoder.encode(value));
                }
              }
              controller.close();
            } catch (streamErr) {
              console.error(`[Chat Stream Error on ${modelId}]:`, streamErr);
              controller.error(streamErr);
            }
          },
        });

        return new Response(stream, {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      } catch (modelErr: unknown) {
        console.error(`[Chat Model ${modelId} Error]:`, modelErr);
        const errObj = modelErr as { statusCode?: number; message?: string };
        lastStatus = errObj?.statusCode || 500;
        lastErrorMessage = errObj?.message || lastErrorMessage;
      }
    }

    return NextResponse.json({ error: lastErrorMessage }, { status: lastStatus >= 400 ? lastStatus : 500 });
  } catch (error: unknown) {
    console.error('[Chat API Error]:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
