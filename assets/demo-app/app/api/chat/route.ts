import OpenAI from 'openai';
import { Ratelimit } from '@upstash/ratelimit';
import { createServerClient } from '@supabase/ssr';
const openai = new OpenAI();
const limiter = new Ratelimit({} as any);
export async function POST(req: Request) {
  const supabase = createServerClient('', '', { cookies: {} as any });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('no', { status: 401 });
  await limiter.limit(user.id);
  const r = await openai.chat.completions.create({ model: 'gpt-5', messages: [], max_tokens: 500 });
  return Response.json(r);
}
