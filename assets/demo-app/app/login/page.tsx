'use client';
import { createBrowserClient } from '@supabase/ssr';
const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
export default function Login() { return <button onClick={() => supabase.auth.signInWithPassword({ email: '', password: '' })}>Log in</button>; }
