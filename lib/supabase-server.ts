import { createClient } from '@supabase/supabase-js';

// Only import in server-side code (API routes, server components)
export function getServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mock.supabase.co';
  const serviceKey = process.env.SUPABASE_SERVICE_KEY || 'mock-service-role-key';
  
  return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
}
