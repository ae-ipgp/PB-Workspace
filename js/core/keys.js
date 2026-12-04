// Validation for the public cloud settings. Secret keys must never reach the browser.
const SUPABASE_URL = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
const GOOGLE_CLIENT_ID = /^[a-zA-Z0-9_.-]+\.apps\.googleusercontent\.com$/;

function jwtRole(key) {
  try {
    const part = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))).role || '';
  } catch {
    return '';
  }
}

export function isPublicSupabaseKey(key) {
  if (typeof key !== 'string') return false;
  if (key.startsWith('sb_publishable_')) return true;
  return key.startsWith('eyJ') && jwtRole(key) === 'anon';
}

export const isSupabaseUrl = url => SUPABASE_URL.test(url || '');
export const isGoogleClientId = id => GOOGLE_CLIENT_ID.test(id || '');
export const cleanUrl = url => String(url || '').trim().replace(/\/+$/, '');
