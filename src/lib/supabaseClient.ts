import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://oegxdymcqrhetlyxjptu.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_JzjmjxOfGJazmq_HwCkgEA_Mh1ghVpS';

const rawUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_URL;
const rawAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_ANON_KEY;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured =
  Boolean(rawUrl) &&
  Boolean(rawAnonKey) &&
  isValidHttpUrl(rawUrl) &&
  !rawUrl.includes('YOUR_PROJECT_REF') &&
  !rawAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

export const RECEIPTS_BUCKET = 'receipts';

export const SUPABASE_SETUP_GUIDE = {
  envVars: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const,
  schemaFile: 'supabase/schema.sql',
  storageBucket: RECEIPTS_BUCKET,
  summary:
    'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment, and run supabase/schema.sql in your Supabase SQL Editor to enable shared cloud orders, recharges, user activity logs, and Storage receipt uploads.',
};

function sanitizeExtension(fileName: string, mimeType: string): string {
  const extFromName = fileName.split('.').pop()?.toLowerCase() || '';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extFromName)) {
    return extFromName;
  }
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  return 'jpg';
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const response = await fetch(dataUrl);
  return response.blob();
}

export async function uploadReceiptToStorage(
  fileOrBlob: File | Blob,
  options?: { folder?: string; fileName?: string },
): Promise<{ publicUrl: string; path: string }> {
  if (!supabase) {
    throw new Error('Supabase is not configured yet.');
  }

  const folder = options?.folder || 'slips';
  const originalName =
    options?.fileName ||
    (fileOrBlob instanceof File ? fileOrBlob.name : 'receipt.jpg');
  const ext = sanitizeExtension(originalName, fileOrBlob.type);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .upload(path, fileOrBlob, {
      contentType: fileOrBlob.type || 'image/jpeg',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      `Storage Upload Error (${RECEIPTS_BUCKET}): ${uploadError.message}`,
    );
  }

  const { data } = supabase.storage.from(RECEIPTS_BUCKET).getPublicUrl(path);
  return {
    publicUrl: data.publicUrl,
    path,
  };
}
