import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://uarnusxxqvvzspzrptxf.supabase.co';
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_1ArMzRFZVceEXCoMCyrnwg_aTF3t-z8';

export const supabase = createClient(supabaseUrl, supabaseKey);
