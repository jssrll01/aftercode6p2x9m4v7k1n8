import { useRef, useState } from 'react';
import Panel, { miniBtn } from './Panel.jsx';
import {
  cronNorm, cronNext, describeCron, CRON_PRESETS, tsParse, tsReport, signPayload, verifySig,
  inspectHttp, minifySql, whTemplate, WH_EVENTS,
} from './toolsExtra.js';

const PH = {
  sql: 'Paste SQL here', ts: '1700000000, 1700000000000 or 2026-12-01T10:00:00Z',
  jwt: 'Paste a JWT', api: 'Request body (for POST / PUT / PATCH)',
  wh: 'Webhook payload (JSON): pick an event or paste your own',
  http: 'Paste a raw HTTP response (status line, headers, body)',
};

const box = {
  background: 'rgba(255,255,255,.08)', color: 'inherit', border: '1px solid rgba(255,255,255,.22)',
  borderRadius: 6, padding: 8, fontSize: 12, width: '100%', boxSizing: 'border-box',
  fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
};

const sortKeys = (v) =>
  Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]))
    : v;

function jsonError(text, e) {
  const m = /position (\d+)/.exec(e.message);
  if (!m) return e.message;
  const before = text.slice(0, Number(m[1]));
  const line = before.split('\n').length;
  const col = before.length - before.lastIndexOf('\n');
  return `${e.message} (line ${line}, col ${col})`;
}

function formatXml(xml, indent) {
  const tokens = xml.trim().replace(/>\s*</g, '>\n<').split('\n');
  let depth = 0;
  return tokens.map((t) => {
    if (/^<\//.test(t)) depth = Math.max(0, depth - 1);
    const out = indent.repeat(depth) + t;
    if (/^<[^!?/][^>]*>$/.test(t) && !/\/>$/.test(t)) depth++;
    return out;
  }).join('\n');
}

function checkXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  return err ? err.textContent.split('\n')[0] : null;
}

/* ---------- Markdown (small, safe renderer: HTML is escaped first) ---------- */
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(s) {
  s = esc(s);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s"]+|mailto:[^)\s"]+)\)/g,
    '<a href="$2" target="_blank" rel="noreferrer noopener">$1</a>');
  return s;
}

function renderMd(src) {
  const out = []; let para = []; let list = null; let code = null;
  const flushP = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } };
  const flushL = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of src.split('\n')) {
    if (code !== null) {
      if (/^```/.test(line)) { out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>'); code = null; }
      else code.push(line);
      continue;
    }
    if (/^```/.test(line)) { flushP(); flushL(); code = []; continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) { flushP(); flushL(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if (/^\s*([-*_])\1\1+\s*$/.test(line)) { flushP(); flushL(); out.push('<hr/>'); continue; }
    if ((m = /^\s*>\s?(.*)$/.exec(line))) { flushP(); flushL(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); continue; }
    if ((m = /^\s*([-*+]|\d+\.)\s+(.*)$/.exec(line))) {
      flushP();
      const t = /\d/.test(m[1]) ? 'ol' : 'ul';
      if (list !== t) { flushL(); out.push(`<${t}>`); list = t; }
      out.push('<li>' + inline(m[2]) + '</li>');
      continue;
    }
    if (!line.trim()) { flushP(); flushL(); continue; }
    flushL(); para.push(line.trim());
  }
  if (code !== null) out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
  flushP(); flushL();
  return out.join('\n');
}

const mdCss = `
.md-prev{padding:8px 10px;border-radius:6px;background:rgba(255,255,255,.05);overflow:auto;line-height:1.5;font-size:13px}
.md-prev h1,.md-prev h2,.md-prev h3{margin:.6em 0 .3em}
.md-prev code{background:rgba(255,255,255,.12);padding:1px 4px;border-radius:4px;font-size:12px}
.md-prev pre{background:#111;padding:8px;border-radius:6px;overflow:auto}
.md-prev pre code{background:none;padding:0}
.md-prev blockquote{margin:6px 0;padding-left:10px;border-left:3px solid rgba(255,255,255,.35);opacity:.85}
.md-prev a{color:#8ab4ff}
.md-prev hr{border:0;border-top:1px solid rgba(255,255,255,.25)}
`;

/* ---------- Base64 (UTF-8 safe) ---------- */
function b64enc(s, urlSafe) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  let r = btoa(bin);
  if (urlSafe) r = r.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return r;
}
function b64dec(s) {
  let t = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  const bin = atob(t);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/* ---------- MD5 (not in Web Crypto) ---------- */
function md5(bytes) {
  const K = new Uint32Array(64);
  const S = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const len = bytes.length;
  const total = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(total);
  buf.set(bytes); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, (len * 8) >>> 0, true);
  dv.setUint32(total - 4, Math.floor(len / 536870912), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let off = 0; off < total; off += 64) {
    const M = new Uint32Array(16);
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D; D = C; C = B;
      const sh = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((F << sh) | (F >>> (32 - sh)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const o = new DataView(new ArrayBuffer(16));
  [a0, b0, c0, d0].forEach((v, i) => o.setUint32(i * 4, v, true));
  return [...new Uint8Array(o.buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- JWT ---------- */
function b64urlToText(x) {
  let t = x.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  const bin = atob(t);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function decodeJwt(tok) {
  const parts = tok.trim().split('.');
  if (parts.length < 2) throw new Error('Not a JWT (needs header.payload[.signature])');
  const header = JSON.parse(b64urlToText(parts[0]));
  const payload = JSON.parse(b64urlToText(parts[1]));
  const dates = [];
  for (const k of ['iat', 'nbf', 'exp']) {
    if (typeof payload[k] === 'number') dates.push(k + ': ' + new Date(payload[k] * 1000).toISOString());
  }
  return { header, payload, dates, sig: parts[2] || '' };
}

const TABS = [
  ['json', 'JSON'], ['yaml', 'YAML'], ['xml', 'XML'],
  ['mde', 'Markdown editor'], ['mdp', 'Markdown preview'],
  ['rx', 'Regex tester'], ['b64', 'Base64'],
  ['url', 'URL encode/decode'], ['jwt', 'JWT decoder'],
  ['uuid', 'UUID generator'], ['hash', 'Hash generator'],
  ['sql', 'SQL formatter'], ['cron', 'Cron generator'], ['ts', 'Timestamp converter'],
  ['api', 'API request tester'], ['wh', 'Webhook tester'], ['http', 'HTTP response inspector'],
];

export default function ToolsPanel({ onClose, getText, onApply }) {
  const [tab, setTab] = useState('json');
  const [text, setText] = useState('');
  const [indent, setIndent] = useState('2');
  const [status, setStatus] = useState(null);
  const [pat, setPat] = useState('');
  const [flags, setFlags] = useState('g');
  const [repl, setRepl] = useState('');
  const [matches, setMatches] = useState(null);
  const [urlSafe, setUrlSafe] = useState(false);
  const ta = useRef(null);
  const [out, setOut] = useState('');
  const [urlFull, setUrlFull] = useState(false);
  const [uuidN, setUuidN] = useState('5');
  const [uuidUpper, setUuidUpper] = useState(false);
  const [uuidNoDash, setUuidNoDash] = useState(false);
  const [sqlLang, setSqlLang] = useState('sql');
  const [sqlUpper, setSqlUpper] = useState(true);
  const [cron, setCron] = useState(['*/15', '*', '*', '*', '*']);
  const [cronImport, setCronImport] = useState('');
  const [apiMethod, setApiMethod] = useState('GET');
  const [apiUrl, setApiUrl] = useState('');
  const [apiHeaders, setApiHeaders] = useState('Accept: application/json');
  const [apiBusy, setApiBusy] = useState(false);
  const [lastRaw, setLastRaw] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whSecret, setWhSecret] = useState('');
  const [whScheme, setWhScheme] = useState('github');
  const [whSig, setWhSig] = useState('');

  const ind = indent === 'tab' ? '\t' : ' '.repeat(Number(indent));
  const ok = (msg) => setStatus({ ok: true, msg });
  const bad = (msg) => setStatus({ ok: false, msg });

  const jsonRun = (mode) => {
    try {
      let v = JSON.parse(text);
      if (mode === 'validate') return ok('Valid JSON');
      if (mode === 'sort') v = sortKeys(v);
      setText(mode === 'minify' ? JSON.stringify(v) : JSON.stringify(v, null, ind));
      ok('Done');
    } catch (e) { bad(jsonError(text, e)); }
  };

  const yamlRun = async (toJson) => {
    try {
      const yaml = await import('js-yaml');
      const docs = yaml.loadAll(text);
      if (toJson) setText(JSON.stringify(docs.length === 1 ? docs[0] : docs, null, ind));
      ok(`Valid YAML (${docs.length} document${docs.length === 1 ? '' : 's'})`);
    } catch (e) {
      const l = e.mark ? ` (line ${e.mark.line + 1}, col ${e.mark.column + 1})` : '';
      bad((e.reason || e.message) + l);
    }
  };

  const xmlRun = (mode) => {
    const e = checkXml(text);
    if (e) return bad(e);
    if (mode === 'validate') return ok('Valid XML');
    setText(mode === 'minify' ? text.trim().replace(/>\s+</g, '><') : formatXml(text, ind));
    ok('Done');
  };

  /* markdown helpers */
  const wrap = (a, b = a) => {
    const el = ta.current; if (!el) return;
    const s = el.selectionStart, e = el.selectionEnd;
    setText(text.slice(0, s) + a + text.slice(s, e) + b + text.slice(e));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + a.length, e + a.length); });
  };
  const prefix = (p) => {
    const el = ta.current; if (!el) return;
    const s = el.selectionStart, e = el.selectionEnd;
    const start = text.lastIndexOf('\n', s - 1) + 1;
    const block = text.slice(start, e).split('\n').map((l) => p + l).join('\n');
    setText(text.slice(0, start) + block + text.slice(e));
    requestAnimationFrame(() => el.focus());
  };

  /* regex */
  const runRegex = () => {
    try {
      const f = flags.includes('g') ? flags : flags + 'g';
      const re = new RegExp(pat, f);
      const ms = [];
      for (const m of text.matchAll(re)) {
        ms.push({ i: m.index, t: m[0], g: m.slice(1) });
        if (ms.length >= 200) break;
      }
      setMatches(ms);
      ok(`${ms.length}${ms.length >= 200 ? '+' : ''} match${ms.length === 1 ? '' : 'es'}`);
    } catch (e) { setMatches(null); bad(e.message); }
  };
  const runReplace = () => {
    try {
      const f = flags.includes('g') ? flags : flags + 'g';
      setText(text.replace(new RegExp(pat, f), repl));
      ok('Replaced');
    } catch (e) { bad(e.message); }
  };

  /* base64 */
  const encode = () => { try { setText(b64enc(text, urlSafe)); ok('Encoded'); } catch (e) { bad(e.message); } };
  const decode = () => { try { setText(b64dec(text)); ok('Decoded'); } catch { bad('Not valid Base64 / UTF-8 text'); } };

  /* url */
  const urlRun = (dir) => {
    try {
      const f = dir === 'enc' ? (urlFull ? encodeURI : encodeURIComponent) : (urlFull ? decodeURI : decodeURIComponent);
      setText(f(text)); ok('Done');
    } catch { bad('Malformed URL encoding'); }
  };

  /* jwt */
  const jwtRun = () => {
    try {
      const d = decodeJwt(text);
      setOut('HEADER\n' + JSON.stringify(d.header, null, 2) +
        '\n\nPAYLOAD\n' + JSON.stringify(d.payload, null, 2) +
        (d.dates.length ? '\n\n' + d.dates.join('\n') : '') +
        '\n\nSIGNATURE (not verified)\n' + (d.sig || '(none)'));
      if (typeof d.payload.exp === 'number' && d.payload.exp * 1000 < Date.now()) bad('Decoded. Token is EXPIRED');
      else ok('Decoded (signature not verified)');
    } catch (e) { setOut(''); bad(/JWT/.test(e.message) ? e.message : 'Invalid JWT'); }
  };

  /* uuid */
  const genUuid = () => {
    const n = Math.max(1, Math.min(50, Number(uuidN) || 1));
    const one = () => {
      let u = (crypto.randomUUID && crypto.randomUUID()) ||
        '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
          (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
      if (uuidNoDash) u = u.replace(/-/g, '');
      return uuidUpper ? u.toUpperCase() : u;
    };
    setOut(Array.from({ length: n }, one).join('\n'));
    ok(n + ' UUID' + (n === 1 ? '' : 's') + ' (v4)');
  };

  /* hash */
  const hashAll = async () => {
    try {
      const bytes = new TextEncoder().encode(text);
      const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
      const lines = ['MD5      ' + md5(bytes)];
      if (crypto.subtle) {
        for (const a of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) {
          lines.push(a.padEnd(8) + ' ' + hex(await crypto.subtle.digest(a, bytes)));
        }
      } else lines.push('(SHA needs HTTPS or localhost)');
      setOut(lines.join('\n')); ok('Hashed');
    } catch (e) { bad(e.message); }
  };

  const copyOut = async () => {
    try { await navigator.clipboard.writeText(out); ok('Copied'); } catch { bad('Copy failed'); }
  };

  const copyStr = async (t) => {
    try { await navigator.clipboard.writeText(t); ok('Copied'); } catch { bad('Copy failed'); }
  };

  const clearAll = () => {
    setText(''); setOut(''); setStatus(null); setMatches(null);
    setPat(''); setRepl(''); setApiUrl(''); setApiHeaders(''); setWhUrl(''); setWhSecret(''); setWhSig('');
    setCron(['', '', '', '', '']); setCronImport('');
  };

  /* sql */
  const sqlRun = async (mode) => {
    try {
      if (mode === 'minify') { setText(minifySql(text)); return ok('Minified'); }
      const { format } = await import('sql-formatter');
      setText(format(text, {
        language: sqlLang, tabWidth: indent === 'tab' ? 2 : Number(indent),
        useTabs: indent === 'tab', keywordCase: sqlUpper ? 'upper' : 'preserve',
      }));
      ok('Formatted');
    } catch (e) { bad(String(e.message).split('\n')[0]); }
  };

  /* timestamp */
  const tsRun = (now) => {
    try {
      const d = now ? new Date() : tsParse(text);
      if (now) setText(String(Math.floor(d.getTime() / 1000)));
      setOut(tsReport(d)); ok('Converted');
    } catch (e) { setOut(''); bad(e.message); }
  };

  /* api tester */
  const sendApi = async () => {
    const url = apiUrl.trim();
    if (!/^https?:\/\//i.test(url)) return bad('Enter a full URL starting with http:// or https://');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    setApiBusy(true); setOut(''); setStatus(null);
    const t0 = performance.now();
    try {
      const headers = {};
      apiHeaders.split('\n').forEach((l) => {
        const i = l.indexOf(':');
        if (i > 0) headers[l.slice(0, i).trim()] = l.slice(i + 1).trim();
      });
      const init = { method: apiMethod, headers, signal: ctrl.signal };
      if (!['GET', 'HEAD'].includes(apiMethod) && text) init.body = text;
      const r = await fetch(url, init);
      const body = await r.text();
      const ms = Math.round(performance.now() - t0);
      const hl = [...r.headers.entries()].map(([k, v]) => k + ': ' + v);
      let shown = body;
      try { shown = JSON.stringify(JSON.parse(body), null, 2); } catch { /* not JSON */ }
      setLastRaw('HTTP/1.1 ' + r.status + ' ' + r.statusText + '\n' + hl.join('\n') + '\n\n' + body);
      setOut(r.status + ' ' + r.statusText + '   ' + ms + ' ms   ' + new TextEncoder().encode(body).length + ' bytes\n\n' +
        (hl.join('\n') || '(no readable headers)') + '\n\n' + shown);
      (r.ok ? ok : bad)(r.status + ' ' + r.statusText + ' in ' + ms + ' ms');
    } catch (e) {
      setOut('');
      if (e.name === 'AbortError') bad('Timed out after 20 s');
      else if (e instanceof TypeError && /header/i.test(e.message)) bad('Invalid header: ' + e.message);
      else bad('Request failed: network error, or the server blocks this origin (CORS)');
    } finally { clearTimeout(timer); setApiBusy(false); }
  };

  /* webhook tester */
  const whSign = async () => {
    try {
      if (!whSecret) return bad('Enter a signing secret');
      const sg = await signPayload(whScheme, whSecret, text);
      setWhSig(sg.value); setOut(sg.name + ': ' + sg.value); ok('Signed');
    } catch (e) { bad(e.message); }
  };
  const whSend = async () => {
    const url = whUrl.trim();
    if (!/^https?:\/\//i.test(url)) return bad('Enter a full URL starting with http:// or https://');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (whSecret) { const sg = await signPayload(whScheme, whSecret, text); headers[sg.name] = sg.value; setWhSig(sg.value); }
      const t0 = performance.now();
      const r = await fetch(url, { method: 'POST', headers, body: text, signal: ctrl.signal });
      const body = await r.text();
      setOut('Delivered: ' + r.status + ' ' + r.statusText + '   ' + Math.round(performance.now() - t0) + ' ms\n\nSent headers:\n' +
        Object.entries(headers).map(([k, v]) => '  ' + k + ': ' + v).join('\n') + '\n\nResponse body:\n' + (body || '(empty)'));
      (r.ok ? ok : bad)('Receiver answered ' + r.status);
    } catch (e) {
      bad(e.name === 'AbortError' ? 'Timed out after 15 s'
        : 'Not delivered: receiver unreachable, or it blocks this origin (CORS). Try the listener script.');
    } finally { clearTimeout(timer); }
  };
  const whVerify = async () => {
    try {
      if (!whSecret || !whSig.trim()) return bad('Enter the secret and the signature to check');
      const good = await verifySig(whScheme, whSecret, text, whSig);
      (good ? ok : bad)(good ? 'Signature is VALID' : 'Signature does NOT match (check the secret and the exact body)');
    } catch (e) { bad(e.message); }
  };

  /* http inspector */
  const inspectRun = () => { setOut(inspectHttp(text)); ok('Inspected'); };
  const useLast = () => {
    if (!lastRaw) return bad('Send a request in API request tester first');
    setText(lastRaw); setStatus(null);
  };

  /* cron (live) */
  const cronStr = cron.join(' ');
  let cronInfo = null;
  if (tab === 'cron') {
    if (cron.some((x) => !x.trim())) cronInfo = { err: 'Fill all 5 fields (use * for any value)' };
    else {
      try { const runs = cronNext(cronStr, 5); cronInfo = { desc: describeCron(cronStr), runs }; }
      catch (e) { cronInfo = { err: e.message }; }
    }
  }

  const row = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' };

  return (
    <Panel
      id="tools" title="Tools" onClose={onClose} minW={260} minH={320}
      defaultRect={() => {
        const w = Math.min(400, window.innerWidth - 12);
        return { x: window.innerWidth - w - 6, y: 70, w, h: 500 };
      }}
    >
      <style>{mdCss}</style>
      <div style={{ padding: 12, display: 'grid', gap: 8, overflow: 'auto', fontSize: 13, alignContent: 'start' }}>
        <select style={{ ...box, padding: 8, fontSize: 13 }} value={tab}
          onChange={(e) => { setTab(e.target.value); setStatus(null); setOut(''); }}>
          {TABS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>

        {tab === 'mdp'
          ? <div className="md-prev" style={{ minHeight: 170, maxHeight: 260 }} dangerouslySetInnerHTML={{ __html: renderMd(text) || '<em>Nothing to preview</em>' }} />
          : tab === 'cron' ? null : (
              <div style={{ position: 'relative' }}>
                <textarea ref={ta} style={{ ...box, height: 170, resize: 'vertical', paddingRight: 34 }} value={text} spellCheck={false}
                  placeholder={PH[tab] || 'Paste here, or tap Load'} onChange={(e) => setText(e.target.value)} />
                {text && (
                  <button type="button" aria-label="Clear input" title="Clear input" onClick={clearAll}
                    style={{ position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: '50%', border: 0,
                      background: 'rgba(255,255,255,.2)', color: 'inherit', cursor: 'pointer', padding: 0, fontSize: 13, lineHeight: '24px' }}>&#10005;</button>
                )}
              </div>
            )}

        <div style={row}>
          {getText && <button style={miniBtn} onClick={() => { setText(getText() || ''); setStatus(null); }}>Load</button>}
          {onApply && <button style={miniBtn} onClick={() => { onApply(text); ok('Applied to editor'); }}>Apply</button>}
          <button style={{ ...miniBtn, color: '#ff9b9b' }} onClick={clearAll}>Clear all</button>
          <select style={{ ...box, width: 'auto', padding: 4 }} value={indent} onChange={(e) => setIndent(e.target.value)}>
            <option value="2">2 spaces</option><option value="4">4 spaces</option><option value="tab">Tab</option>
          </select>
        </div>

        <div style={row}>
          {tab === 'json' && <>
            <button style={miniBtn} onClick={() => jsonRun('format')}>Format</button>
            <button style={miniBtn} onClick={() => jsonRun('minify')}>Minify</button>
            <button style={miniBtn} onClick={() => jsonRun('sort')}>Sort keys</button>
            <button style={miniBtn} onClick={() => jsonRun('validate')}>Validate</button>
          </>}
          {tab === 'yaml' && <>
            <button style={miniBtn} onClick={() => yamlRun(false)}>Validate</button>
            <button style={miniBtn} onClick={() => yamlRun(true)}>To JSON</button>
          </>}
          {tab === 'xml' && <>
            <button style={miniBtn} onClick={() => xmlRun('format')}>Format</button>
            <button style={miniBtn} onClick={() => xmlRun('minify')}>Minify</button>
            <button style={miniBtn} onClick={() => xmlRun('validate')}>Validate</button>
          </>}
          {tab === 'mde' && <>
            <button style={miniBtn} onClick={() => wrap('**')}>B</button>
            <button style={miniBtn} onClick={() => wrap('*')}>I</button>
            <button style={miniBtn} onClick={() => wrap('`')}>Code</button>
            <button style={miniBtn} onClick={() => wrap('[', '](https://)')}>Link</button>
            <button style={miniBtn} onClick={() => prefix('# ')}>H1</button>
            <button style={miniBtn} onClick={() => prefix('## ')}>H2</button>
            <button style={miniBtn} onClick={() => prefix('- ')}>List</button>
            <button style={miniBtn} onClick={() => prefix('> ')}>Quote</button>
            <button style={miniBtn} onClick={() => wrap('\n```\n', '\n```\n')}>Block</button>
            <button style={miniBtn} onClick={() => setTab('mdp')}>Preview</button>
          </>}
          {tab === 'mdp' && <button style={miniBtn} onClick={() => setTab('mde')}>Edit</button>}
          {tab === 'url' && <>
            <button style={miniBtn} onClick={() => urlRun('enc')}>Encode</button>
            <button style={miniBtn} onClick={() => urlRun('dec')}>Decode</button>
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={urlFull} onChange={(e) => setUrlFull(e.target.checked)} /> Full URL (keep : / ? &amp;)
            </label>
          </>}
          {tab === 'jwt' && <button style={miniBtn} onClick={jwtRun}>Decode</button>}
          {tab === 'uuid' && <>
            <button style={miniBtn} onClick={genUuid}>Generate</button>
            <input style={{ ...box, width: 56 }} type="number" min="1" max="50" value={uuidN} onChange={(e) => setUuidN(e.target.value)} />
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={uuidUpper} onChange={(e) => setUuidUpper(e.target.checked)} /> UPPER
            </label>
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={uuidNoDash} onChange={(e) => setUuidNoDash(e.target.checked)} /> No dashes
            </label>
          </>}
          {tab === 'hash' && <button style={miniBtn} onClick={hashAll}>Hash text</button>}
          {tab === 'b64' && <>
            <button style={miniBtn} onClick={encode}>Encode</button>
            <button style={miniBtn} onClick={decode}>Decode</button>
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={urlSafe} onChange={(e) => setUrlSafe(e.target.checked)} /> URL-safe
            </label>
          </>}
        </div>

        {tab === 'sql' && (
          <div style={row}>
            <button style={miniBtn} onClick={() => sqlRun('format')}>Format</button>
            <button style={miniBtn} onClick={() => sqlRun('minify')}>Minify</button>
            <select style={{ ...box, width: 'auto', padding: 4 }} value={sqlLang} onChange={(e) => setSqlLang(e.target.value)}>
              <option value="sql">Standard SQL</option><option value="mysql">MySQL</option>
              <option value="postgresql">PostgreSQL</option><option value="sqlite">SQLite</option>
              <option value="transactsql">SQL Server</option>
            </select>
            <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={sqlUpper} onChange={(e) => setSqlUpper(e.target.checked)} /> UPPERCASE keywords
            </label>
          </div>
        )}

        {tab === 'cron' && (
          <div style={{ display: 'grid', gap: 8 }}>
            <select style={{ ...box, padding: 8, fontSize: 13 }} value=""
              onChange={(e) => { if (e.target.value) setCron(e.target.value.split(' ')); }}>
              <option value="">Presets...</option>
              {CRON_PRESETS.map(([l, v]) => <option key={v} value={v}>{l} ({v})</option>)}
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
              {['minute', 'hour', 'day', 'month', 'weekday'].map((n, i) => (
                <label key={n} style={{ display: 'grid', gap: 2, fontSize: 11, opacity: 0.85 }}>{n}
                  <input style={{ ...box, padding: 6, textAlign: 'center' }} value={cron[i]} spellCheck={false}
                    onChange={(e) => setCron(cron.map((x, j) => (j === i ? e.target.value.replace(/\s/g, '') : x)))} />
                </label>
              ))}
            </div>
            <input style={box} placeholder="Or paste a full expression, e.g. 0 9 * * 1-5 or @daily" value={cronImport}
              onChange={(e) => {
                setCronImport(e.target.value);
                const f = cronNorm(e.target.value).split(' ');
                if (f.length === 5) setCron(f);
              }} />
            {cronInfo && (cronInfo.err
              ? <div style={{ color: '#ff7b7b' }}>{cronInfo.err}</div>
              : (
                <pre style={{ ...box, margin: 0, whiteSpace: 'pre-wrap' }}>
                  {cronStr + '\n' + cronInfo.desc + '\n\nNext runs (your local time):\n' +
                    (cronInfo.runs.length
                      ? cronInfo.runs.map((d) => '  ' + d.toLocaleString([], { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })).join('\n')
                      : '  never within the next few years')}
                </pre>
              ))}
            <div style={row}><button style={miniBtn} onClick={() => copyStr(cronStr)}>Copy expression</button></div>
          </div>
        )}

        {tab === 'ts' && (
          <div style={row}>
            <button style={miniBtn} onClick={() => tsRun(false)}>Convert</button>
            <button style={miniBtn} onClick={() => tsRun(true)}>Now</button>
          </div>
        )}

        {tab === 'api' && (
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={row}>
              <select style={{ ...box, width: 'auto', padding: 6 }} value={apiMethod} onChange={(e) => setApiMethod(e.target.value)}>
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((m) => <option key={m}>{m}</option>)}
              </select>
              <input style={{ ...box, flex: 1, minWidth: 140 }} placeholder="https://api.example.com/items" value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)} />
            </div>
            <textarea style={{ ...box, height: 70, resize: 'vertical' }} spellCheck={false} value={apiHeaders}
              placeholder={'Headers, one per line\nAuthorization: Bearer ...'} onChange={(e) => setApiHeaders(e.target.value)} />
            <div style={row}>
              <button style={miniBtn} disabled={apiBusy} onClick={sendApi}>{apiBusy ? 'Sending...' : 'Send'}</button>
              <span style={{ opacity: 0.65, fontSize: 11 }}>Browser requests need CORS enabled on the server.</span>
            </div>
          </div>
        )}

        {tab === 'wh' && (
          <div style={{ display: 'grid', gap: 6 }}>
            <input style={box} placeholder="Receiver URL, e.g. http://localhost:8787/hook" value={whUrl} onChange={(e) => setWhUrl(e.target.value)} />
            <div style={row}>
              <select style={{ ...box, width: 'auto', padding: 6 }} value="" onChange={(e) => { if (e.target.value) setText(whTemplate(e.target.value)); }}>
                <option value="">Event template...</option>
                {WH_EVENTS.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <select style={{ ...box, width: 'auto', padding: 6 }} value={whScheme} onChange={(e) => setWhScheme(e.target.value)}>
                <option value="github">GitHub style (sha256=)</option>
                <option value="stripe">Stripe style (t=, v1=)</option>
                <option value="plain">Plain hex (X-Signature)</option>
              </select>
            </div>
            <input style={box} placeholder="Signing secret (optional for Send)" value={whSecret} onChange={(e) => setWhSecret(e.target.value)} />
            <input style={box} placeholder="Signature (filled by Sign/Send, or paste one to Verify)" value={whSig} onChange={(e) => setWhSig(e.target.value)} />
            <div style={row}>
              <button style={miniBtn} onClick={whSend}>Send</button>
              <button style={miniBtn} onClick={whSign}>Sign</button>
              <button style={miniBtn} onClick={whVerify}>Verify</button>
            </div>
          </div>
        )}

        {tab === 'http' && (
          <div style={row}>
            <button style={miniBtn} onClick={inspectRun}>Inspect</button>
            <button style={miniBtn} onClick={useLast}>Use last API response</button>
          </div>
        )}

        {tab === 'rx' && (
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={row}>
              <input style={{ ...box, flex: 1, minWidth: 120 }} placeholder="Pattern, e.g. (\d+)-(\w+)" value={pat}
                onChange={(e) => setPat(e.target.value)} />
              <input style={{ ...box, width: 56 }} placeholder="flags" value={flags}
                onChange={(e) => setFlags(e.target.value.replace(/[^dgimsuvy]/g, ''))} />
            </div>
            <input style={box} placeholder="Replace with (use $1, $2)" value={repl} onChange={(e) => setRepl(e.target.value)} />
            <div style={row}>
              <button style={miniBtn} onClick={runRegex}>Test</button>
              <button style={miniBtn} onClick={runReplace}>Replace all</button>
            </div>
            {matches && matches.length > 0 && (
              <pre style={{ ...box, margin: 0, maxHeight: 140, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
                {matches.map((m, n) => `#${n + 1} @${m.i}  "${m.t}"${m.g.length ? '  [' + m.g.map((x) => x ?? 'undefined').join(', ') + ']' : ''}`).join('\n')}
              </pre>
            )}
          </div>
        )}

        {out && (
          <div style={{ display: 'grid', gap: 6 }}>
            <pre style={{ ...box, margin: 0, maxHeight: 320, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{out}</pre>
            <div style={row}><button style={miniBtn} onClick={copyOut}>Copy</button></div>
          </div>
        )}
        {status && <div style={{ color: status.ok ? '#6fdc8c' : '#ff7b7b', wordBreak: 'break-word' }}>{status.msg}</div>}
      </div>
    </Panel>
  );
}
