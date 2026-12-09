import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && anonKey ? createClient(url, anonKey) : null;
export const discordInvite = import.meta.env.VITE_DISCORD_INVITE || 'https://discord.gg/Svth6pJbp';
