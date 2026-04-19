import { createClient } from '@supabase/supabase-js';
import { config } from '../config/index.js';
import type { Database } from './types.js';

export const supabase = createClient<Database>(
  config.supabase.url,
  config.supabase.serviceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);
