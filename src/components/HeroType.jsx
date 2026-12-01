import { useEffect, useId, useState } from 'react';
import { GLYPHS, GLYPH_W, GLYPH_H } from './heroGlyphs.js';
import './HeroType.css';

function useNarrow(px) {
  const q = '(max-width: ' + px + 'px)';
  const [n, setN] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setN(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return n;
}

export default function HeroType({
  text = 'CODEDEV', segmentThickness = 22, gap = 3, letterSpacing = 12,
  size = 'min(92vw, 640px)', color = '#00ff00', edgeColor = '#008f00',
  glowIntensity = 1, animation = 'reveal flicker', wrapAt = 560,
}) {
  const fid = 'ht' + useId().replace(/:/g, '');
  const narrow = useNarrow(wrapAt);
  const U = segmentThickness;
  const chars = text.toUpperCase().split('').filter((c) => GLYPHS[c]);
  const mid = Math.ceil(chars.length / 2);
  const lines = narrow && chars.length > 4 ? [chars.slice(0, mid), chars.slice(mid)] : [chars];
  const lineW = (l) => l.length * GLYPH_W * U + Math.max(0, l.length - 1) * letterSpacing;
  const W = Math.max(...lines.map(lineW));
  const lineH = GLYPH_H * U;
  const lineGap = U * 1.2;
  const H = lines.length * lineH + (lines.length - 1) * lineGap;
  const pad = 14;
  const fx = animation.split(/\s+/).filter(Boolean);
  const g = glowIntensity;
  const glow = g > 0
    ? 'drop-shadow(0 0 ' + (4 * g).toFixed(1) + 'px ' + color + ') drop-shadow(0 0 ' + (14 * g).toFixed(1) + 'px rgba(0,255,0,0.55))'
    : 'none';

  const nodes = [];
  lines.forEach((l, li) => {
    const ox0 = (W - lineW(l)) / 2;
    const oy = li * (lineH + lineGap);
    l.forEach((ch, ci) => {
      const ox = ox0 + ci * (GLYPH_W * U + letterSpacing);
      GLYPHS[ch].forEach((r, ri) => {
        const [gx, gy, gw, gh, hollow] = r;
        const x = ox + gx * U + gap / 2;
        const y = oy + gy * U + gap / 2;
        const w = gw * U - gap;
        const h = gh * U - gap;
        const delay = (ci * 0.13 + ri * 0.025 + li * 0.5).toFixed(3);
        nodes.push(
          <g key={li + '-' + ci + '-' + ri} className="ht-b" style={{ animationDelay: delay + 's' }}
            filter={hollow ? undefined : 'url(#' + fid + ')'}>
            {hollow ? (
              <rect x={x} y={y} width={w} height={h} fill="none" stroke={edgeColor} strokeOpacity="0.7" strokeWidth="2" />
            ) : (
              <>
                <rect x={x} y={y} width={w} height={h} fill={color} stroke={edgeColor} strokeWidth="1.6" />
                <rect x={x + 4} y={y + 4} width={Math.max(0, w - 8)} height={Math.max(0, h - 8)}
                  fill="none" stroke={edgeColor} strokeOpacity="0.55" strokeWidth="1.2" />
              </>
            )}
          </g>
        );
      });
    });
  });

  return (
    <div className={'hero-type ' + fx.map((a) => 'ht-' + a).join(' ')} role="img" aria-label={text}>
      <svg viewBox={-pad + ' ' + -pad + ' ' + (W + 2 * pad) + ' ' + (H + 2 * pad)}
        style={{ width: size, maxWidth: '100%', height: 'auto', filter: glow }} aria-hidden="true">
        <defs>
          <filter id={fid} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
            <feComponentTransfer in="SourceAlpha" result="inv"><feFuncA type="table" tableValues="1 0" /></feComponentTransfer>
            <feGaussianBlur in="inv" stdDeviation="2.2" result="blur" />
            <feOffset in="blur" dx="1.5" dy="2" result="off" />
            <feFlood floodColor="#003300" floodOpacity="0.8" result="col" />
            <feComposite in="col" in2="off" operator="in" result="sh" />
            <feComposite in="sh" in2="SourceAlpha" operator="in" result="clip" />
            <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="clip" /></feMerge>
          </filter>
        </defs>
        {nodes}
      </svg>
    </div>
  );
}
