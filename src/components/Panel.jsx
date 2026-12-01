import { useEffect, useRef, useState } from 'react';

let zTop = 60;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const VW = () => window.innerWidth;
const VH = () => window.innerHeight;

export const miniBtn = {
  background: 'transparent',
  color: 'inherit',
  border: '1px solid rgba(255,255,255,.22)',
  borderRadius: 6,
  padding: '2px 8px',
  fontSize: 12,
  lineHeight: '18px',
  cursor: 'pointer',
};

const fit = (r, minW, minH) => {
  const w = clamp(r.w, minW, VW());
  const h = clamp(r.h, minH, VH());
  return { w, h, x: clamp(r.x, 0, VW() - w), y: clamp(r.y, 0, VH() - h) };
};
const valid = (r) => r && ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(r[k]));

const Panel = ({ id, title, onClose, defaultRect, minW = 240, minH = 160, actions, children }) => {
  const [state, setState] = useState(() => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('ac-panel-' + id)); } catch { /* ignore */ }
    const rect = saved && valid(saved.rect) ? saved.rect : defaultRect();
    return { rect: fit(rect, minW, minH), max: false };
  });
  const [drag, setDrag] = useState(false);
  const [z, setZ] = useState(() => ++zTop);
  const gesture = useRef(null);
  const dockIdx = useRef(0);

  useEffect(() => {
    try { localStorage.setItem('ac-panel-' + id, JSON.stringify({ rect: state.rect })); } catch { /* ignore */ }
  }, [id, state.rect]);

  useEffect(() => {
    const onResize = () => setState((s) => ({ ...s, rect: fit(s.rect, minW, minH) }));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [minW, minH]);

  const front = () => setZ(++zTop);

  const start = (mode) => (e) => {
    if (state.max) return;
    if (e.target.closest && e.target.closest('button, input, select, a, label')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { mode, sx: e.clientX, sy: e.clientY, r: state.rect };
    setDrag(true);
    front();
  };

  const move = (e) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.sx;
    const dy = e.clientY - g.sy;
    setState((s) => ({
      ...s,
      rect: g.mode === 'move'
        ? fit({ ...g.r, x: g.r.x + dx, y: g.r.y + dy }, minW, minH)
        : { ...g.r, w: clamp(g.r.w + dx, minW, VW() - g.r.x), h: clamp(g.r.h + dy, minH, VH() - g.r.y) },
    }));
  };

  const end = (e) => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    setDrag(false);
    if (g.mode !== 'move' || VW() < 760) return;
    const W = VW();
    const H = VH();
    const edge = 28;
    if (e.clientX < edge) setState((s) => ({ ...s, rect: { x: 0, y: 0, w: Math.round(W / 2), h: H } }));
    else if (e.clientX > W - edge) setState((s) => ({ ...s, rect: { x: Math.round(W / 2), y: 0, w: W - Math.round(W / 2), h: H } }));
  };

  const dock = () => {
    const W = VW();
    const H = VH();
    const top = Math.round(H * 0.45);
    const list = [defaultRect(), { x: 0, y: top, w: W, h: H - top }];
    if (W >= 760) list.push({ x: Math.round(W / 2), y: 0, w: W - Math.round(W / 2), h: H });
    dockIdx.current = (dockIdx.current + 1) % list.length;
    setState({ rect: fit(list[dockIdx.current], minW, minH), max: false });
  };

  const r = state.rect;
  const pos = state.max
    ? { left: 0, top: 0, width: '100vw', height: '100dvh' }
    : { left: r.x, top: r.y, width: r.w, height: r.h };

  return (
    <section
      onPointerDown={front}
      style={{
        position: 'fixed', zIndex: z, display: 'flex', flexDirection: 'column',
        background: '#1c1c24', color: '#e8e8ee', border: '1px solid rgba(255,255,255,.15)',
        borderRadius: state.max ? 0 : 10, boxShadow: '0 8px 30px rgba(0,0,0,.5)', overflow: 'hidden', ...pos,
      }}
    >
      <header
        onPointerDown={start('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        style={{
          display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', flex: 'none',
          cursor: state.max ? 'default' : 'grab', touchAction: 'none', userSelect: 'none',
          background: 'rgba(127,127,127,.14)',
        }}
      >
        <strong style={{ fontSize: 13, flex: 1 }}>&#x283F; {title}</strong>
        {actions}
        <button style={miniBtn} title="Dock" onClick={dock}>&#x21F2;</button>
        <button style={miniBtn} title="Maximize" onClick={() => setState((s) => ({ ...s, max: !s.max }))}>&#x2922;</button>
        <button style={miniBtn} title="Close" onClick={onClose}>&#x2715;</button>
      </header>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {typeof children === 'function' ? children(drag) : children}
      </div>
      {!state.max && (
        <div
          onPointerDown={start('resize')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
          style={{
            position: 'absolute', right: 0, bottom: 0, width: 28, height: 28, cursor: 'nwse-resize', touchAction: 'none',
            background: 'linear-gradient(135deg,transparent 55%,rgba(255,255,255,.4) 55% 62%,transparent 62% 72%,rgba(255,255,255,.4) 72% 79%,transparent 79%)',
          }}
        />
      )}
    </section>
  );
};

export default Panel;
