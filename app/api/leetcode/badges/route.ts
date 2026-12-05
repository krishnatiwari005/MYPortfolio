import { NextRequest, NextResponse } from 'next/server';
import { extractLeetCodeUsername, getLiveLeetCodeBadges } from '@/lib/leetcode';

export async function GET(req: NextRequest) {
  try {
    const rawUsername = req.nextUrl.searchParams.get('username');
    const username = extractLeetCodeUsername(rawUsername);
    const badges = await getLiveLeetCodeBadges(username);

    return NextResponse.json(
      { username, badges },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (error) {
    console.error('[LeetCode Badges API Error]:', error);
    return NextResponse.json({ username: '', badges: [] }, { status: 200 });
  }
}
