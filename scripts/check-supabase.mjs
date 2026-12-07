// Read-only checks. Does not sign up users or insert any database records.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
if (!url || !key) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.');
  process.exit(1);
}
if (key.startsWith('sb_secret_')) {
  console.error('Use a public publishable/anon key, never a secret key.');
  process.exit(1);
}
if (key.split('.').length === 3) {
  let role;
  try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch {}
  if (role !== 'anon') {
    console.error('The legacy JWT key must have the anon role.');
    process.exit(1);
  }
}
const headers = { apikey: key };
const request = path => fetch(`${url.replace(/\/$/, '')}${path}`, { headers, signal: AbortSignal.timeout(15000) });
let failed = false;
try {
  const response = await request('/auth/v1/settings');
  if (!response.ok) throw new Error(`Auth settings request failed (${response.status}). Check the project URL and public key.`);
  const settings = await response.json();
  if (settings.disable_signup === true) console.log('PASS: hosted public sign-ups are disabled.');
  else { failed = true; console.error('FAIL: cannot confirm public sign-ups are disabled. Disable them in Supabase Authentication settings.'); }
  if (settings.external?.anonymous_users === true || settings.anonymous_users_enabled === true) {
    failed = true; console.error('FAIL: anonymous sign-ins are enabled. Disable them in Supabase Authentication settings.');
  }
  for (const table of ['projects', 'worksheets', 'work_logs', 'worksheet_items', 'countdowns']) {
    const response = await request(`/rest/v1/${table}?select=id&limit=1`);
    if (response.status === 401 || response.status === 403) console.log(`PASS: signed-out access denied for ${table}.`);
    else { failed = true; console.error(`FAIL: expected signed-out access denial for ${table}; HTTP ${response.status}. Confirm migrations were applied.`); }
  }
  console.log('Owner sign-in, saved-log persistence and cross-account isolation still require the authenticated checks.');
} catch (error) { failed = true; console.error(error instanceof Error ? error.message : 'Connection check failed.'); }
process.exitCode = failed ? 1 : 0;
