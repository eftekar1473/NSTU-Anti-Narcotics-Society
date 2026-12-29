/**
 * NSTUANS - Vercel Build-Time Environment Generator
 * Reads public Supabase environment variables during Vercel build
 * and writes them to js/config/env.js for the static HTML/JS frontend.
 *
 * Security:
 * - Only public/anonymous keys belong in frontend config.
 * - Explicitly blocks Supabase service_role / secret keys.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const OUTPUT_PATH = path.join(__dirname, '..', 'js', 'config', 'env.js');

function stripQuotes(value) {
  const trimmed = String(value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isServiceRoleJwt(token) {
  if (!token) return false;
  if (token.startsWith('sb_secret_')) return true;

  const parts = token.split('.');
  if (parts.length !== 3) return false;

  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload && payload.role === 'service_role';
  } catch (err) {
    return false;
  }
}

function isPlaceholder(url, key) {
  return (
    !url ||
    !key ||
    url.includes('xyzcompany.supabase.co') ||
    url.includes('your-project-id.supabase.co') ||
    key.includes('dummy_anon_key')
  );
}

const rawUrl = stripQuotes(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '');
const rawKey = stripQuotes(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '');

if (isServiceRoleJwt(rawKey)) {
  console.error(
    'ERROR: Refusing to embed a Supabase service_role/secret key in frontend env.js! ' +
    'Please set NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_ANON_KEY) to your public anon key.'
  );
  process.exit(1);
}

let supabaseUrl = '';
let supabaseAnonKey = '';

if (rawUrl && rawKey && !isPlaceholder(rawUrl, rawKey)) {
  if (!/^https?:\/\//i.test(rawUrl)) {
    console.error(`ERROR: Invalid Supabase URL format: "${rawUrl}". Must start with https:// or http://`);
    process.exit(1);
  }
  supabaseUrl = rawUrl.replace(/\/+$/, '');
  supabaseAnonKey = rawKey;
  console.log(`NSTUANS env.js generated for Supabase URL: ${supabaseUrl}`);
} else {
  console.warn(
    'WARNING: Supabase env vars not found or still placeholders. ' +
    'Set NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_ANON_KEY) in Vercel. ' +
    'Generating empty env.js (site will run in preview/mock mode).'
  );
}

const content = `/**
 * NSTUANS - Runtime Public Environment Config
 * Auto-generated during Vercel build by scripts/generate-env.js.
 * Do NOT commit real secrets or service_role keys to this file.
 */
window.NSTUANS_SUPABASE_URL = ${JSON.stringify(supabaseUrl)};
window.NSTUANS_SUPABASE_ANON_KEY = ${JSON.stringify(supabaseAnonKey)};
`;

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, content, 'utf8');
