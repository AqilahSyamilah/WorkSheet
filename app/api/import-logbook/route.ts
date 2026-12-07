import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { encodeImportText, MAX_IMPORT_BODY, validateImportRows } from '@/lib/logbook-import';

export async function POST(request: Request) {
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      // Next's internal request URL can use localhost behind a proxy even when
      // the browser visits 127.0.0.1 or a custom domain. Match the public host.
      const source = new URL(origin);
      const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() || request.headers.get('host') || new URL(request.url).host;
      const protocol = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || new URL(request.url).protocol.slice(0, -1);
      if (source.host !== host || source.protocol !== `${protocol}:`) return reply({ error: 'Import from your Worksheet app.' }, 403);
    } catch { return reply({ error: 'Import from your Worksheet app.' }, 403); }
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({ error: 'Expected mapped JSON entries.' }, 415);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return reply({ error: 'Supabase is not configured.' }, 503);
  const jar = await cookies();
  const client = createServerClient(url, key, { cookies: { getAll: () => jar.getAll(), setAll: values => values.forEach(({ name, value, options }) => jar.set(name, value, options)) } });
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) return reply({ error: 'Sign in before importing a logbook.' }, 401);
  try {
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: 'No mapped rows received.' }, 400);
    let size = 0; const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > MAX_IMPORT_BODY) { await reader.cancel(); return reply({ error: 'Import up to 3 MB of mapped entries at a time.' }, 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (body.confirmed !== true) return reply({ error: 'Review the preview and confirm before importing.' }, 400);
    const allowed = new Set<string>();
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client.from('projects').select('id').eq('user_id', user.id).order('id').range(offset, offset + 499);
      if (error) return reply({ error: 'Unable to verify your projects. Try again.' }, 503);
      data.forEach(project => allowed.add(project.id)); if (data.length < 500) break;
    }
    const checked = validateImportRows(body.rows, allowed);
    if (!checked.rows.length) return reply({ added: 0, skipped: 0, rejected: checked.issues.length, rejections: checked.issues });
    const mapped = checked.rows.map(row => ({ ...row, content: encodeImportText(row.content), prioritise: encodeImportText(row.prioritise), next_step: encodeImportText(row.next_step) }));
    const { data, error } = await client.rpc('import_logbook', { p_rows: mapped });
    if (error) {
      const missing = ['PGRST202', '42883'].includes(error.code);
      return reply({ error: missing ? 'Apply migration 202612070005_import_logbook.sql before saving imports. Your preview is still available.' : 'The import could not be saved. Your preview is still available; you can safely retry.' }, 503);
    }
    return reply({ ...data, rejected: data.rejected + checked.issues.length, rejections: [...data.rejections, ...checked.issues] });
  } catch { return reply({ error: 'Invalid mapped import. Review the CSV and try again.' }, 400); }
}
