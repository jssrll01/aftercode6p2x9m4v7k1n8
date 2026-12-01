import { useState } from 'react';
import { SNIPPETS } from '../utils/snippets';

const SnippetPicker = ({ language, onPick, onClose }) => {
  const [query, setQuery] = useState('');
  const lang = (language || '').replace('react', '');
  const q = query.trim().toLowerCase();
  const list = SNIPPETS
    .filter((s) => !q || `${s.label} ${s.prefix} ${s.languages.join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.languages.includes(lang)) - Number(a.languages.includes(lang)));

  return (
    <div className="modal palette-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <input autoFocus value={query} placeholder="Search snippets" onChange={(e) => setQuery(e.target.value)} />
        <div className="palette-list">
          {list.map((s, i) => (
            <button key={`${s.prefix}-${s.languages[0]}-${i}`} className="palette-item" onClick={() => onPick(s)}>
              <span className="label">{s.label}</span>
              <small>{s.prefix} · {s.languages[0]}</small>
            </button>
          ))}
          {!list.length && <div className="palette-empty">No snippets found</div>}
        </div>
      </div>
    </div>
  );
};

export default SnippetPicker;
