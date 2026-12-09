// Ephemeral HTTP fixture for UI tests only; never imported by the app or migrations.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'owner@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
// A time-independent fixture session lets browser tests cross calendar midnight
// without testing GoTrue token refresh against a different server wall clock.
const jwt = `${Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp: 4102444800, iat: Math.floor(Date.now() / 1000) })).toString('base64url')}.test-signature`;
const tables = { projects: [], worksheets: [], work_logs: [], worksheet_items: [], countdowns: [], notes: [] };
let failNext = false;
let missingImport = false;

createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:3100');
  response.setHeader('Access-Control-Allow-Headers', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  response.setHeader('Content-Type', 'application/json');
  const send = (data, status = 200) => { response.statusCode = status; response.end(JSON.stringify(data)); };
  if (request.method === 'OPTIONS') { response.writeHead(204).end(); return; }
  const url = new URL(request.url, 'http://127.0.0.1:54329');
  if (url.pathname === '/health') return send({ ok: true });
  if (url.pathname === '/__fail') { failNext = true; return send({ ok: true }); }
  if (url.pathname === '/__missing-import') { missingImport = true; return send({ ok: true }); }
  if (url.pathname === '/__restore-import') { missingImport = false; return send({ ok: true }); }
  if (url.pathname === '/__reset') { for (const name in tables) tables[name] = []; user.user_metadata = {}; failNext = false; missingImport = false; return send({ ok: true }); }
  if (url.pathname === '/__records') return send(tables);
  if (url.pathname === '/auth/v1/user' && request.method === 'GET') return send(user);
  if (url.pathname === '/auth/v1/logout') { response.writeHead(204).end(); return; }
  let body = '';
  for await (const chunk of request) body += chunk;
  const data = body ? JSON.parse(body) : {};
  if (url.pathname === '/auth/v1/user' && request.method === 'PUT') { Object.assign(user.user_metadata, data.data || {}); return send(user); }
  if (url.pathname === '/auth/v1/token') {
    if (data.email !== user.email || data.password !== 'test-password') return send({ msg: 'Invalid login credentials', code: 'invalid_credentials' }, 400);
    return send({ access_token: jwt, refresh_token: 'test-refresh-token', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user });
  }
  if (url.pathname === '/rest/v1/rpc/save_daily_log') {
    if (failNext) { failNext = false; return send({ message: 'Temporary test save failure' }, 503); }
    let sheet = tables.worksheets.find(s => s.work_date === data.p_work_date && s.user_id === user.id);
    if (sheet && data.p_create && tables.work_logs.some(l => l.worksheet_id === sheet.id)) return send({ message: 'A log already exists for this date.' }, 409);
    if (!sheet) { sheet = { id: randomUUID(), user_id: user.id, work_date: data.p_work_date }; tables.worksheets.push(sheet); }
    tables.work_logs = tables.work_logs.filter(l => l.worksheet_id !== sheet.id);
    const previousItems = tables.worksheet_items.filter(l => l.worksheet_id === sheet.id);
    tables.worksheet_items = tables.worksheet_items.filter(l => l.worksheet_id !== sheet.id);
    for (const row of data.p_updates) tables.work_logs.push({ id: randomUUID(), user_id: user.id, worksheet_id: sheet.id, created_at: new Date().toISOString(), ...row, project_id: row.project_id || null });
    for (const [kind, values] of [['prioritise', data.p_prioritise], ['next_step', data.p_next_steps]]) for (const content of values) tables.worksheet_items.push({ id: randomUUID(), user_id: user.id, worksheet_id: sheet.id, kind, content, completed_lines: previousItems.find(item => item.kind === kind && item.content === content)?.completed_lines || [], created_at: new Date().toISOString() });
    return send(sheet.id);
  }
  if (url.pathname === '/rest/v1/rpc/import_logbook') {
    if (request.headers.authorization !== `Bearer ${jwt}`) return send({ message: 'Sign in required' }, 401);
    if (missingImport) return send({ code: 'PGRST202', message: 'Missing import migration' }, 404);
    if (failNext) { failNext = false; return send({ message: 'Temporary import failure' }, 503); }
    let added = 0, skipped = 0;
    for (const entry of data.p_rows) {
      let sheet = tables.worksheets.find(row => row.user_id === user.id && row.work_date === entry.date);
      if (!sheet) { sheet = { id: randomUUID(), user_id: user.id, work_date: entry.date }; tables.worksheets.push(sheet); }
      if (tables.work_logs.some(row => row.worksheet_id === sheet.id && (row.project_id || null) === entry.project_id && row.content === entry.content)) skipped++;
      else { tables.work_logs.push({ id: randomUUID(), user_id: user.id, worksheet_id: sheet.id, project_id: entry.project_id, content: entry.content, created_at: new Date().toISOString() }); added++; }
      for (const kind of ['prioritise', 'next_step']) {
        if (!entry[kind].trim()) continue;
        if (tables.worksheet_items.some(row => row.worksheet_id === sheet.id && row.kind === kind && row.content === entry[kind])) skipped++;
        else { tables.worksheet_items.push({ id: randomUUID(), user_id: user.id, worksheet_id: sheet.id, kind, content: entry[kind], created_at: new Date().toISOString() }); added++; }
      }
    }
    return send({ added, skipped, rejected: 0, rejections: [] });
  }
  const table = url.pathname.split('/').at(-1);
  if (!Object.hasOwn(tables, table)) return send({ message: 'Not found' }, 404);
  // Simulate existing hosted databases which have not added a completion column.
  if (table === 'worksheet_items' && Object.hasOwn(data, 'completed_lines')) return send({ code: 'PGRST204', message: "Could not find the 'completed_lines' column" }, 400);
  if (table === 'worksheet_items' && typeof data.content === 'string' && data.content.length > 1000) return send({ code: '23514', message: 'worksheet_items_content_check' }, 400);
  if (request.headers.authorization !== `Bearer ${jwt}`) return send({ message: 'Sign in required' }, 401);
  if (failNext && request.method !== 'GET' && table !== 'worksheets') { failNext = false; return send({ message: 'Temporary test save failure' }, 503); }
  const matches = row => [...url.searchParams].every(([key, value]) => value.startsWith('eq.') ? String(row[key]) === value.slice(3) : value.startsWith('in.(') ? value.slice(4, -1).split(',').includes(String(row[key])) : true);
  let result;
  if (request.method === 'POST') {
    if (table === 'notes') {
      const existing = tables.notes.find(row => row.id === data.id && row.user_id === user.id);
      if (existing) { Object.assign(existing, data); return send(existing, 201); }
    }
    const duplicate = table === 'worksheets' && tables.worksheets.find(s => s.user_id === data.user_id && s.work_date === data.work_date);
    if (duplicate) result = [];
    else { const row = { id: randomUUID(), created_at: new Date().toISOString(), ...data }; tables[table].push(row); result = [row]; }
  } else if (request.method === 'PATCH') {
    result = tables[table].filter(matches); result.forEach(row => Object.assign(row, data));
  } else if (request.method === 'DELETE') {
    result = tables[table].filter(matches); tables[table] = tables[table].filter(row => !matches(row));
  } else {
    result = tables[table].filter(matches);
    result = result.slice(Number(url.searchParams.get('offset') || 0), Number(url.searchParams.get('offset') || 0) + Number(url.searchParams.get('limit') || 1000));
  }
  if (request.headers.accept?.includes('application/vnd.pgrst.object+json')) return result.length === 1 ? send(result[0]) : send({ message: 'Expected one row' }, 406);
  return send(result, request.method === 'POST' ? 201 : 200);
}).listen(54329, '127.0.0.1');
