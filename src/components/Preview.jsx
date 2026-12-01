import { useCallback, useEffect, useRef, useState } from 'react';
import { saveBlob } from '../zip.js';
import Panel, { miniBtn } from './Panel.jsx';

/* ---------- build a self-contained page from project files ---------- */
const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif', mp3: 'audio/mpeg', mp4: 'video/mp4',
  webm: 'video/webm', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf',
};
const extOf = (n) => (n.split('.').pop() || '').toLowerCase();
const toDataUri = (f) => {
  const mime = MIME[extOf(f.name)] || 'application/octet-stream';
  return f.base64 ? `data:${mime};base64,${f.content}` : `data:${mime};charset=utf-8,${encodeURIComponent(f.content)}`;
};
const isExternal = (ref) => !ref || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref);
const join = (dir, rel) => {
  const out = [];
  for (const part of (dir + rel).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop(); else out.push(part);
  }
  return out.join('/');
};
const lookup = (files, ref, base) => {
  if (isExternal(ref)) return null;
  const clean = ref.split(/[?#]/)[0];
  const dir = base.path.includes('/') ? base.path.slice(0, base.path.lastIndexOf('/') + 1) : '';
  const want = clean.startsWith('/') ? join('', clean) : join(dir, clean);
  return files.find((f) => f.path === want) || files.find((f) => f.path.toLowerCase() === want.toLowerCase()) || null;
};

export const pickEntry = (files, activePath) => {
  const isHtml = (f) => /\.html?$/i.test(f.name);
  const active = files.find((f) => f.treePath === activePath);
  if (active && isHtml(active)) return active;
  return files.find((f) => f.path.toLowerCase() === 'index.html') || files.find(isHtml) || null;
};

export const buildSrcDoc = (files, entry) => {
  if (!entry) {
    return '<!DOCTYPE html><body style="font:14px sans-serif;color:#888;padding:16px">No HTML file to preview. Create an index.html.</body>';
  }
  const doc = new DOMParser().parseFromString(entry.content, 'text/html');

  doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach((el) => {
    const f = lookup(files, el.getAttribute('href'), entry);
    if (!f || f.base64) return;
    const style = doc.createElement('style');
    style.textContent = f.content.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g, (m, q, u) => {
      const asset = lookup(files, u, f);
      return asset ? `url("${toDataUri(asset)}")` : m;
    });
    el.replaceWith(style);
  });

  doc.querySelectorAll('script[src]').forEach((el) => {
    const f = lookup(files, el.getAttribute('src'), entry);
    if (!f || f.base64) return;
    const s = doc.createElement('script');
    for (const a of Array.from(el.attributes)) if (a.name !== 'src') s.setAttribute(a.name, a.value);
    s.textContent = f.content.replace(/<\/script/gi, '<\\/script');
    el.replaceWith(s);
  });

  doc.querySelectorAll('img[src], source[src], audio[src], video[src], video[poster], link[rel~="icon"][href]').forEach((el) => {
    ['src', 'poster', 'href'].forEach((attr) => {
      const v = el.getAttribute(attr);
      if (!v) return;
      const f = lookup(files, v, entry);
      if (f) el.setAttribute(attr, toDataUri(f));
    });
  });

  return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
};

const hash = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h;
};

/* ---------- share-link encoding ---------- */
const b64url = (bytes) => {
  let s = '';
  bytes.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (str) => {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const compress = async (text) => {
  const raw = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') return { mode: 'p', data: b64url(raw) };
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  w.write(raw);
  w.close();
  return { mode: 'z', data: b64url(new Uint8Array(await new Response(cs.readable).arrayBuffer())) };
};
const decompress = async (mode, data) => {
  const bytes = fromB64url(data);
  if (mode === 'p') return new TextDecoder().decode(bytes);
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  w.write(bytes);
  w.close();
  return new TextDecoder().decode(await new Response(ds.readable).arrayBuffer());
};

/* ---------- devices ---------- */
const PRESETS = {
  mobile: [['iPhone SE', 375, 667], ['iPhone 14', 390, 844], ['Pixel 7', 412, 915], ['Galaxy S20', 360, 800]],
  tablet: [['iPad Mini', 768, 1024], ['iPad Air', 820, 1180], ['iPad Pro 11"', 834, 1194]],
  desktop: [['Laptop', 1280, 800], ['Desktop HD', 1440, 900], ['Full HD', 1920, 1080]],
};
const BREAKPOINTS = [320, 375, 768, 1024, 1440];
const KINDS = [['responsive', 'Responsive'], ['mobile', 'Mobile'], ['tablet', 'Tablet'], ['desktop', 'Desktop']];

const field = {
  background: 'rgba(255,255,255,.08)', color: 'inherit', border: '1px solid rgba(255,255,255,.22)',
  borderRadius: 6, padding: '3px 6px', fontSize: 12,
};
const chip = (on) => ({
  ...miniBtn, whiteSpace: 'nowrap', flex: 'none',
  background: on ? '#4f46e5' : 'transparent', borderColor: on ? '#4f46e5' : 'rgba(255,255,255,.22)', color: on ? '#fff' : 'inherit',
});

const useDevice = () => {
  const [dev, set] = useState({ kind: 'responsive', model: 1, rotated: false, cw: null, ch: null });
  return [dev, (patch) => set((o) => ({ ...o, ...patch }))];
};

function DeviceBar({ dev, setDev }) {
  const list = PRESETS[dev.kind];
  const num = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? Math.min(n, 4000) : null; };
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 8px', overflowX: 'auto', flex: 'none', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
      {KINDS.map(([k, l]) => (
        <button key={k} style={chip(dev.kind === k)} onClick={() => setDev({ kind: k, model: k === 'mobile' ? 1 : 0, rotated: false })}>{l}</button>
      ))}
      {list && (
        <select style={{ ...field, flex: 'none' }} value={dev.model} onChange={(e) => setDev({ model: Number(e.target.value) })}>
          {list.map((d, i) => <option key={d[0]} value={i}>{d[0]} {d[1]}x{d[2]}</option>)}
        </select>
      )}
      {list && dev.kind !== 'desktop' && <button style={chip(dev.rotated)} onClick={() => setDev({ rotated: !dev.rotated })}>Rotate</button>}
      {dev.kind === 'responsive' && (
        <>
          <input aria-label="Width" inputMode="numeric" placeholder="Fit" style={{ ...field, width: 54, flex: 'none' }}
            value={dev.cw ?? ''} onChange={(e) => setDev({ cw: num(e.target.value) })} />
          <span>x</span>
          <input aria-label="Height" inputMode="numeric" placeholder="Auto" style={{ ...field, width: 54, flex: 'none' }}
            value={dev.ch ?? ''} onChange={(e) => setDev({ ch: num(e.target.value) })} />
          {BREAKPOINTS.map((b) => <button key={b} style={chip(dev.cw === b)} onClick={() => setDev({ cw: b, ch: null })}>{b}</button>)}
          <button style={chip(false)} onClick={() => setDev({ cw: null, ch: null })}>Fit</button>
        </>
      )}
    </div>
  );
}

function Stage({ srcdoc, dev, dragging = false }) {
  const boxRef = useRef(null);
  const [box, setBox] = useState({ w: 320, h: 320 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { kind, model, rotated, cw, ch } = dev;
  const list = PRESETS[kind];
  const bezel = kind === 'mobile' ? 10 : kind === 'tablet' ? 12 : 0;
  const bar = kind === 'desktop' ? 26 : 0;
  const availW = Math.max(120, box.w - 16);
  const availH = Math.max(120, box.h - 16);
  let w; let h; let scale;
  if (list) {
    const [, pw, ph] = list[model] || list[0];
    [w, h] = rotated && kind !== 'desktop' ? [ph, pw] : [pw, ph];
    scale = Math.min(1, availW / (w + bezel * 2), availH / (h + bezel * 2 + bar));
  } else if (!cw) {
    w = availW; h = availH; scale = 1;
  } else {
    scale = Math.min(1, availW / cw);
    w = cw;
    h = ch ?? Math.floor(availH / scale);
  }
  scale = Math.max(scale, 0.1);
  const totalW = w + bezel * 2;
  const totalH = h + bezel * 2 + bar;
  const framed = bezel > 0 || bar > 0;

  return (
    <>
      <div ref={boxRef} style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', justifyContent: 'center', alignItems: list ? 'center' : 'flex-start', padding: 8, background: '#0f0f14' }}>
        <div style={{ width: totalW * scale, height: totalH * scale, flex: 'none' }}>
          <div style={{
            width: totalW, height: totalH, transform: `scale(${scale})`, transformOrigin: '0 0', boxSizing: 'border-box',
            position: 'relative', padding: bezel, paddingTop: bezel + bar, overflow: 'hidden',
            background: framed ? '#07070a' : 'transparent',
            borderRadius: kind === 'mobile' ? 38 : kind === 'tablet' ? 26 : kind === 'desktop' ? 10 : 0,
            boxShadow: framed ? '0 0 0 1px #2a2a33, 0 10px 30px rgba(0,0,0,.5)' : 'none',
          }}>
            {kind === 'desktop' && (
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 26, display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px' }}>
                {['#ff5f57', '#febc2e', '#28c840'].map((c) => <i key={c} style={{ width: 9, height: 9, borderRadius: '50%', background: c, display: 'block' }} />)}
              </div>
            )}
            {kind === 'mobile' && (
              <div style={{ position: 'absolute', top: bezel + 6, left: '50%', transform: 'translateX(-50%)', width: Math.min(110, w * 0.28), height: 18, background: '#07070a', borderRadius: 12, zIndex: 1, pointerEvents: 'none' }} />
            )}
            <iframe
              title="Preview" srcDoc={srcdoc}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              style={{ width: w, height: h, border: 0, display: 'block', background: '#fff', borderRadius: kind === 'mobile' ? 28 : kind === 'tablet' ? 14 : 0, pointerEvents: dragging ? 'none' : 'auto' }}
            />
          </div>
        </div>
      </div>
      <div style={{ flex: 'none', textAlign: 'center', font: '11px sans-serif', color: '#8a8a96', padding: '2px 0' }}>
        {w} x {h} &middot; {Math.round(scale * 100)}%
      </div>
    </>
  );
}

/* ---------- live preview panel ---------- */
export function PreviewPanel({ getFiles, activePath, onClose }) {
  const [dev, setDev] = useDevice();
  const [live, setLive] = useState(true);
  const [srcdoc, setSrcdoc] = useState('');
  const [note, setNote] = useState('');
  const getFilesRef = useRef(getFiles);
  getFilesRef.current = getFiles;
  const pathRef = useRef(activePath);
  pathRef.current = activePath;
  const sig = useRef('');

  const build = useCallback((force) => {
    let files = [];
    try { files = getFilesRef.current() || []; } catch { files = []; }
    try {
      const eds = (window.monaco && window.monaco.editor && window.monaco.editor.getEditors && window.monaco.editor.getEditors()) || [];
      const target = files.find((f) => f.treePath === pathRef.current);
      if (eds.length === 1 && target && !target.base64) target.content = eds[0].getValue();
    } catch { /* ignore */ }
    const entry = pickEntry(files, pathRef.current);
    const s = entry
      ? entry.path + '#' + files.map((f) => f.path + ':' + (f.base64 ? f.content.length : hash(f.content))).join('|')
      : 'none';
    if (!force && s === sig.current) return;
    sig.current = s;
    setSrcdoc(buildSrcDoc(files, entry));
  }, []);

  useEffect(() => {
    build(true);
    if (!live) return undefined;
    const t = setInterval(() => build(false), 700);
    return () => clearInterval(t);
  }, [build, live]);

  const makeLink = async () => {
    const { mode, data } = await compress(srcdoc);
    return `${window.location.origin}${window.location.pathname}#preview=${mode}.${data}`;
  };
  const hostNote = () => {
    const h = window.location.hostname;
    if (/^(localhost|127\.|0\.0\.0\.0)/.test(h)) return ' Opens on this device only. Use HTML to send it elsewhere.';
    if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return ' Opens on your Wi-Fi only.';
    return '';
  };
  const copy = async () => {
    try {
      const u = await makeLink();
      await navigator.clipboard.writeText(u);
      setNote(`Link copied (${Math.ceil(u.length / 1024)} KB).` + (u.length > 30000 ? ' Large: may not paste in some apps.' : '') + hostNote());
    } catch { setNote('Could not copy the link.'); }
  };
  const share = async () => {
    try { await navigator.share({ title: 'Preview', url: await makeLink() }); } catch { /* cancelled */ }
  };
  const openTab = () => {
    const url = URL.createObjectURL(new Blob([srcdoc], { type: 'text/html' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const download = () => {
    saveBlob(new Blob([srcdoc], { type: 'text/html' }), 'preview.html');
    setNote('Saved preview.html, a standalone copy you can send anywhere.');
  };

  return (
    <Panel
      id="preview" title="Preview" onClose={onClose} minW={260} minH={220}
      defaultRect={() => {
        const W = window.innerWidth;
        const H = window.innerHeight;
        if (W < 760) return { x: 6, y: Math.round(H * 0.42), w: W - 12, h: Math.round(H * 0.56) };
        const w = Math.min(520, Math.round(W * 0.42));
        return { x: W - w - 16, y: 96, w, h: H - 120 };
      }}
      actions={(
        <>
          <button style={miniBtn} title="Refresh" onClick={() => build(true)}>&#x21BB;</button>
          <button style={chip(live)} title="Auto-refresh" onClick={() => setLive((l) => !l)}>Live</button>
        </>
      )}
    >
      {(dragging) => (
        <>
          <DeviceBar dev={dev} setDev={setDev} />
          <Stage srcdoc={srcdoc} dev={dev} dragging={dragging} />
          <div style={{ flex: 'none', padding: '6px 8px', borderTop: '1px solid rgba(255,255,255,.1)', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
            <button style={miniBtn} onClick={copy}>Copy link</button>
            {typeof navigator.share === 'function' && <button style={miniBtn} onClick={share}>Share</button>}
            <button style={miniBtn} onClick={openTab}>Open tab</button>
            <button style={miniBtn} onClick={download}>HTML</button>
            {note && <span style={{ opacity: 0.75, flexBasis: '100%' }}>{note}</span>}
          </div>
        </>
      )}
    </Panel>
  );
}

/* ---------- full-screen viewer for shared links ---------- */
export function SharedViewer({ onClose }) {
  const [dev, setDev] = useDevice();
  const [srcdoc, setSrcdoc] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    const raw = window.location.hash.slice('#preview='.length);
    const i = raw.indexOf('.');
    decompress(raw.slice(0, i), raw.slice(i + 1)).then(setSrcdoc).catch(() => setErr('This preview link is invalid or was cut off.'));
  }, []);

  const close = () => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    onClose();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', flexDirection: 'column', background: '#0f0f14', color: '#e8e8ee' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', flex: 'none' }}>
        <strong style={{ flex: 1, fontSize: 13 }}>Shared preview (snapshot)</strong>
        <button style={miniBtn} onClick={close}>Close</button>
      </div>
      <DeviceBar dev={dev} setDev={setDev} />
      {err ? <p style={{ padding: 16 }}>{err}</p> : srcdoc === null ? <p style={{ padding: 16 }}>Loading...</p> : <Stage srcdoc={srcdoc} dev={dev} />}
    </div>
  );
}
