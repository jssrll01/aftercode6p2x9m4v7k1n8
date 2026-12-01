import { useEffect } from 'react';
import Panel, { miniBtn } from './Panel.jsx';
import { FONTS, ensureWebFont, fontFamilyFor, setPrefs, usePrefs } from '../utils/prefs.js';

const input = {
  background: 'rgba(255,255,255,.08)', color: 'inherit', border: '1px solid rgba(255,255,255,.22)',
  borderRadius: 6, padding: '6px 8px', fontSize: 13, width: '100%', boxSizing: 'border-box',
};

export function FontPanel({ onClose }) {
  const p = usePrefs();
  const fam = fontFamilyFor(p);
  const auto = window.matchMedia('(max-width: 760px)').matches ? 13 : 14;
  const size = p.fontSize || auto;
  const setSize = (n) => setPrefs({ fontSize: Math.max(10, Math.min(28, n)) });

  useEffect(() => { ensureWebFont(p); }, [p.fontKey]);

  return (
    <Panel
      id="font" title="Editor font" onClose={onClose} minW={240} minH={230}
      defaultRect={() => {
        const w = Math.min(320, window.innerWidth - 12);
        return { x: window.innerWidth - w - 6, y: 70, w, h: 330 };
      }}
    >
      <div style={{ padding: 12, display: 'grid', gap: 12, overflow: 'auto', fontSize: 13, alignContent: 'start' }}>
        <label style={{ display: 'grid', gap: 4 }}>
          Font
          <select style={input} value={p.fontKey} onChange={(e) => setPrefs({ fontKey: e.target.value })}>
            {FONTS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        {p.fontKey === 'custom' && (
          <input style={input} placeholder="Installed font name, e.g. Cascadia Code" value={p.customFont}
            onChange={(e) => setPrefs({ customFont: e.target.value })} />
        )}
        <div style={{ display: 'grid', gap: 6 }}>
          <span>Size: {size}px{p.fontSize ? '' : ' (auto)'}</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button style={miniBtn} onClick={() => setSize(size - 1)}>&minus;</button>
            <input type="range" min="10" max="28" value={size} onChange={(e) => setSize(Number(e.target.value))} style={{ flex: 1 }} />
            <button style={miniBtn} onClick={() => setSize(size + 1)}>+</button>
          </div>
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={p.ligatures} onChange={(e) => setPrefs({ ligatures: e.target.checked })} />
          Ligatures (Fira Code, JetBrains Mono)
        </label>
        <pre style={{ margin: 0, padding: 8, borderRadius: 6, background: '#111', fontFamily: fam, fontSize: size, overflow: 'auto' }}>
{'const ok = (a, b) => a !== b;\n// 0O 1lI {}[]'}
        </pre>
        <button style={miniBtn} onClick={() => setPrefs({ fontSize: 0, fontKey: 'default', customFont: '', ligatures: false })}>Reset</button>
      </div>
    </Panel>
  );
}
