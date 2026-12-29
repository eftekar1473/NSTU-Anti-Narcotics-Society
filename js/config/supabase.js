/**
 * NSTUANS - Supabase Client Configuration
 * Initializes the Supabase JavaScript client using public, frontend-safe keys only.
 * NEVER place privileged administrator master keys or database passwords in frontend files.
 */

(function () {
  'use strict';

  const PLACEHOLDER_URLS = [
    'https://xyzcompany.supabase.co',
    'https://your-project-id.supabase.co'
  ];

  const PLACEHOLDER_KEYS = [
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy_anon_key',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'
  ];

  function hasValidCredentials(url, key) {
    const cleanUrl = (url || '').trim();
    const cleanKey = (key || '').trim();
    if (!cleanUrl || !cleanKey) return false;
    if (PLACEHOLDER_URLS.includes(cleanUrl) || PLACEHOLDER_KEYS.includes(cleanKey)) return false;
    if (cleanUrl.includes('xyzcompany.supabase.co') || cleanUrl.includes('your-project-id.supabase.co')) return false;
    if (cleanKey.includes('dummy_anon_key')) return false;
    return true;
  }

  // Default / Build-time configuration (injected via js/config/env.js on Vercel)
  const envUrl = (window.NSTUANS_SUPABASE_URL || '').trim();
  const envKey = (window.NSTUANS_SUPABASE_ANON_KEY || '').trim();

  const SUPABASE_CONFIG = {
    url: envUrl || 'https://xyzcompany.supabase.co',
    anonKey: envKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy_anon_key'
  };

  // Allow localStorage override only when valid env config is not provided
  // (prevents stale/placeholder localStorage entries from breaking live deployments)
  const storedUrl = localStorage.getItem('NSTUANS_SUPABASE_URL');
  const storedKey = localStorage.getItem('NSTUANS_SUPABASE_ANON_KEY');

  if (!hasValidCredentials(envUrl, envKey) && hasValidCredentials(storedUrl, storedKey)) {
    SUPABASE_CONFIG.url = storedUrl.trim();
    SUPABASE_CONFIG.anonKey = storedKey.trim();
  }

  let supabaseClient = null;

  function isConfigured() {
    return hasValidCredentials(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
  }

  function getClient() {
    if (!isConfigured()) {
      return null;
    }

    if (supabaseClient) return supabaseClient;

    if (window.supabase && typeof window.supabase.createClient === 'function') {
      supabaseClient = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      return supabaseClient;
    }

    console.warn('NSTUANS: Supabase JS library not loaded or initialized yet.');
    return null;
  }

  window.NSTUANS_Config = {
    getConfig: () => Object.assign({}, SUPABASE_CONFIG),
    isConfigured: isConfigured,
    getClient: getClient,
    setCredentials: (url, anonKey) => {
      localStorage.setItem('NSTUANS_SUPABASE_URL', url);
      localStorage.setItem('NSTUANS_SUPABASE_ANON_KEY', anonKey);
      SUPABASE_CONFIG.url = url;
      SUPABASE_CONFIG.anonKey = anonKey;
      supabaseClient = null; // Reset client
    },
    clearCredentials: () => {
      localStorage.removeItem('NSTUANS_SUPABASE_URL');
      localStorage.removeItem('NSTUANS_SUPABASE_ANON_KEY');
      SUPABASE_CONFIG.url = window.NSTUANS_SUPABASE_URL || 'https://xyzcompany.supabase.co';
      SUPABASE_CONFIG.anonKey = window.NSTUANS_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy_anon_key';
      supabaseClient = null;
    }
  };
})();
