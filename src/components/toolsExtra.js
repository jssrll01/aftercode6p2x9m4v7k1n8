/* ---------- Cron ---------- */
const CRON_MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const CRON_DAYS = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
const CRON_ALIAS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
const cronNorm = (e) => { const t = e.trim().replace(/\s+/g, ' '); return CRON_ALIAS[t.toLowerCase()] || t; };

function parseCronField(f, min, max, names) {
  const set = new Set();
  for (const part of f.split(',')) {
    const [range, step] = part.split('/');
    const st = step === undefined ? 1 : Number(step);
    if (!Number.isInteger(st) || st < 1) throw new Error('Bad step in "' + part + '"');
    const val = (x) => {
      const u = x.toUpperCase();
      if (names && names.indexOf(u) >= 0) return names.indexOf(u) + (names === CRON_MONTHS ? 1 : 0);
      if (!/^\d+$/.test(x)) throw new Error('Bad value "' + x + '"');
      return Number(x);
    };
    let lo, hi;
    if (range === '*') { lo = min; hi = max; }
    else if (range.includes('-')) { const [a, b] = range.split('-'); lo = val(a); hi = val(b); }
    else { lo = val(range); hi = step !== undefined ? max : lo; }
    if (lo < min || hi > max || lo > hi) throw new Error('Out of range (' + min + '-' + max + '): "' + part + '"');
    for (let v = lo; v <= hi; v += st) set.add(v);
  }
  return set;
}

function parseCron(expr) {
  const f = cronNorm(expr).split(' ');
  if (f.length !== 5) throw new Error('Need 5 fields: minute hour day month weekday');
  const dow = parseCronField(f[4], 0, 7, CRON_DAYS);
  if (dow.has(7)) { dow.delete(7); dow.add(0); }
  return {
    mins: parseCronField(f[0], 0, 59), hours: parseCronField(f[1], 0, 23),
    dom: parseCronField(f[2], 1, 31), months: parseCronField(f[3], 1, 12, CRON_MONTHS), dow,
    domStar: f[2].startsWith('*'), dowStar: f[4].startsWith('*'),
  };
}

function cronNext(expr, count, from) {
  const c = parseCron(expr);
  const d = new Date((from || new Date()).getTime());
  d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  const res = []; let guard = 0;
  while (res.length < count && guard++ < 300000) {
    if (!c.months.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0, 0); continue; }
    const dm = c.dom.has(d.getDate()), dw = c.dow.has(d.getDay());
    const dayOk = (c.domStar || c.dowStar) ? (dm && dw) : (dm || dw);
    if (!dayOk) { d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); continue; }
    if (!c.hours.has(d.getHours())) { d.setHours(d.getHours() + 1, 0, 0, 0); continue; }
    if (!c.mins.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1, 0, 0); continue; }
    res.push(new Date(d.getTime())); d.setMinutes(d.getMinutes() + 1);
  }
  return res;
}

const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function cronNames(f, names, base) {
  const nm = (x) => (/^\d+$/.test(x) ? (names[(Number(x) - base) % names.length] || x) : x);
  return f.split(',').map((p) => {
    if (p.includes('/')) return p;
    if (p.includes('-')) { const [a, b] = p.split('-'); return nm(a) + ' through ' + nm(b); }
    return nm(p);
  }).join(', ');
}
function describeCron(expr) {
  const [mi, ho, dm, mo, dw] = cronNorm(expr).split(' ');
  const num = (x) => /^\d+$/.test(x), step = (x) => /^\*\/\d+$/.test(x);
  let t;
  if (mi === '*' && ho === '*') t = 'Every minute';
  else if (step(mi) && ho === '*') t = 'Every ' + mi.slice(2) + ' minutes';
  else if (num(mi) && ho === '*') t = 'At minute ' + mi + ' of every hour';
  else if (num(mi) && num(ho)) t = 'At ' + ho.padStart(2, '0') + ':' + mi.padStart(2, '0');
  else if (num(mi) && step(ho)) t = 'At minute ' + mi + ' of every ' + ho.slice(2) + ' hours';
  else t = 'At minute ' + mi + ', hour ' + ho;
  if (dm !== '*') t += ', on day-of-month ' + dm;
  if (mo !== '*') t += ', in ' + cronNames(mo, MONTH_NAMES, 1);
  if (dw !== '*') t += ', on ' + cronNames(dw, DAY_NAMES, 0);
  return t;
}

/* ---------- Timestamp ---------- */
function tsParse(input) {
  const s = input.trim();
  if (!s) throw new Error('Enter a Unix timestamp or a date');
  const d = /^-?\d+(\.\d+)?$/.test(s) ? new Date(Math.abs(Number(s)) >= 1e11 ? Number(s) : Number(s) * 1000) : new Date(s);
  if (isNaN(d.getTime())) throw new Error('Could not parse "' + s + '"');
  return d;
}
function relTime(d, now) {
  const diff = d.getTime() - (now === undefined ? Date.now() : now);
  const a = Math.abs(diff);
  const units = [['year', 31557600000], ['month', 2629800000], ['day', 86400000], ['hour', 3600000], ['minute', 60000], ['second', 1000]];
  for (const [n, ms] of units) {
    if (a >= ms) { const v = Math.floor(a / ms); return diff < 0 ? v + ' ' + n + (v > 1 ? 's' : '') + ' ago' : 'in ' + v + ' ' + n + (v > 1 ? 's' : ''); }
  }
  return 'now';
}
function tsReport(d) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return [
    'Unix (s)   ' + Math.floor(d.getTime() / 1000),
    'Unix (ms)  ' + d.getTime(),
    'ISO 8601   ' + d.toISOString(),
    'UTC        ' + d.toUTCString(),
    'Local      ' + d.toLocaleString() + ' (' + tz + ')',
    'Relative   ' + relTime(d),
  ].join('\n');
}

/* ---------- Webhook signing ---------- */
async function hmacHex(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function signPayload(scheme, secret, body) {
  if (scheme === 'github') return { name: 'X-Hub-Signature-256', value: 'sha256=' + await hmacHex(secret, body) };
  if (scheme === 'stripe') {
    const t = Math.floor(Date.now() / 1000);
    return { name: 'Stripe-Signature', value: 't=' + t + ',v1=' + await hmacHex(secret, t + '.' + body) };
  }
  return { name: 'X-Signature', value: await hmacHex(secret, body) };
}
async function verifySig(scheme, secret, body, given) {
  const g = given.trim();
  if (scheme === 'stripe') {
    const t = /(?:^|,)t=(\d+)/.exec(g), v = /(?:^|,)v1=([0-9a-f]+)/i.exec(g);
    if (!t || !v) throw new Error('Expected t=...,v1=... format');
    return (await hmacHex(secret, t[1] + '.' + body)) === v[1].toLowerCase();
  }
  const want = (scheme === 'github' ? 'sha256=' : '') + await hmacHex(secret, body);
  return want === g.toLowerCase();
}

/* ---------- HTTP response parsing ---------- */
const HDR_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
function parseHttpResponse(raw) {
  const t = raw.replace(/\r\n/g, '\n').trim();
  const idx = t.indexOf('\n\n');
  const head = idx === -1 ? t : t.slice(0, idx);
  let body = idx === -1 ? '' : t.slice(idx + 2);
  const lines = head.split('\n');
  let status = null, start = 0;
  const m = /^HTTP\/[\d.]+\s+(\d{3})\s*(.*)$/i.exec(lines[0]);
  if (m) { status = { code: Number(m[1]), text: m[2] }; start = 1; }
  const headers = [];
  for (const l of lines.slice(start)) {
    const i = l.indexOf(':');
    if (i > 0 && HDR_NAME.test(l.slice(0, i).trim())) headers.push([l.slice(0, i).trim(), l.slice(i + 1).trim()]);
  }
  if (!status && !headers.length) body = t;
  return { status, headers, body };
}
const STATUS_CLASS = { 1: 'Informational', 2: 'Success', 3: 'Redirect', 4: 'Client error', 5: 'Server error' };
function inspectHttp(raw) {
  const r = parseHttpResponse(raw);
  const H = (n) => { const x = r.headers.filter(([k]) => k.toLowerCase() === n.toLowerCase()); return x.length ? x.map((y) => y[1]) : null; };
  const L = [];
  if (r.status) L.push('STATUS  ' + r.status.code + ' ' + r.status.text + '  (' + (STATUS_CLASS[Math.floor(r.status.code / 100)] || 'Unknown') + ')');
  if (r.status && r.status.code >= 300 && r.status.code < 400 && H('location')) L.push('Redirects to  ' + H('location')[0]);
  if (r.headers.length) {
    L.push('', 'HEADERS (' + r.headers.length + ')');
    r.headers.forEach(([k, v]) => L.push('  ' + k + ': ' + v));
    L.push('', 'SUMMARY');
    if (H('content-type')) L.push('  Type      ' + H('content-type')[0]);
    if (H('content-length')) L.push('  Length    ' + H('content-length')[0] + ' bytes declared, ' + new TextEncoder().encode(r.body).length + ' in pasted body');
    if (H('content-encoding')) L.push('  Encoding  ' + H('content-encoding')[0]);
    const cc = H('cache-control');
    L.push('  Caching   ' + (cc ? cc[0] : 'no Cache-Control header'));
    const leaks = ['server', 'x-powered-by'].filter((n) => H(n)).map((n) => n + ': ' + H(n)[0]);
    if (leaks.length) L.push('  Reveals   ' + leaks.join(', '));
    L.push('', 'SECURITY HEADERS');
    const csp = H('content-security-policy');
    [['Strict-Transport-Security', !!H('strict-transport-security')], ['Content-Security-Policy', !!csp],
     ['X-Content-Type-Options', !!H('x-content-type-options')],
     ['Clickjacking (X-Frame-Options / frame-ancestors)', !!H('x-frame-options') || !!(csp && /frame-ancestors/i.test(csp.join(' ')))],
     ['Referrer-Policy', !!H('referrer-policy')], ['Permissions-Policy', !!H('permissions-policy')]]
      .forEach(([n, ok]) => L.push('  ' + (ok ? '[ok]      ' : '[missing] ') + n));
    const ck = H('set-cookie');
    if (ck) {
      L.push('', 'COOKIES (' + ck.length + ')');
      ck.forEach((c) => {
        const parts = c.split(';').map((x) => x.trim());
        const attrs = parts.slice(1).map((a) => a.toLowerCase());
        const warn = [];
        if (!attrs.includes('secure')) warn.push('no Secure');
        if (!attrs.includes('httponly')) warn.push('no HttpOnly');
        if (!attrs.some((a) => a.startsWith('samesite'))) warn.push('no SameSite');
        L.push('  ' + parts[0].split('=')[0] + (parts.slice(1).length ? '  [' + parts.slice(1).join('; ') + ']' : '') + (warn.length ? '  WARN: ' + warn.join(', ') : ''));
      });
    }
  }
  if (r.body) {
    let b = r.body;
    try { b = JSON.stringify(JSON.parse(r.body), null, 2); L.push('', 'BODY (JSON, formatted)'); } catch { L.push('', 'BODY'); }
    L.push(b);
  }
  if (!L.length) L.push('Nothing to inspect');
  return L.join('\n');
}

/* ---------- SQL minify ---------- */
function minifySql(sql) {
  const re = /('(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\/|\s+|[^\s'"`\-\/]+|[\-\/])/g;
  let out = '';
  for (const tk of sql.match(re) || []) {
    if (/^--/.test(tk) || /^\/\*/.test(tk) || /^\s+$/.test(tk)) { if (!out.endsWith(' ')) out += ' '; }
    else out += tk;
  }
  return out.trim();
}

/* ---------- Presets / templates ---------- */
const CRON_PRESETS = [
  ['Every minute', '* * * * *'], ['Every 5 minutes', '*/5 * * * *'], ['Every hour', '0 * * * *'],
  ['Daily at midnight', '0 0 * * *'], ['Daily at 09:00', '0 9 * * *'], ['Weekdays at 09:00', '0 9 * * 1-5'],
  ['Weekly (Mon 08:00)', '0 8 * * 1'], ['Monthly (1st, 00:00)', '0 0 1 * *'], ['Yearly (Jan 1)', '0 0 1 1 *'],
];
const WH_EVENTS = ['ping', 'order.created', 'user.signup'];
function whTemplate(name) {
  const id = 'evt_' + Math.random().toString(36).slice(2, 12);
  const created = Math.floor(Date.now() / 1000);
  const T = {
    ping: { id, type: 'ping', created, data: { message: 'Hello from AfterCode' } },
    'order.created': { id, type: 'order.created', created, data: { order_id: '1001', amount: 4999, currency: 'usd' } },
    'user.signup': { id, type: 'user.signup', created, data: { user_id: 'u_42', email: 'test@example.com' } },
  };
  return JSON.stringify(T[name], null, 2);
}

export {
  cronNorm, cronNext, describeCron, CRON_PRESETS,
  tsParse, tsReport, signPayload, verifySig,
  inspectHttp, minifySql, whTemplate, WH_EVENTS,
};
