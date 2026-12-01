import { useEffect, useRef, useState } from 'react';

const matches = (text, query) => {
  const t = text.toLowerCase();
  let at = 0;
  for (const ch of query) {
    at = t.indexOf(ch, at);
    if (at < 0) return false;
    at += 1;
  }
  return true;
};

const CommandPalette = ({ commands, files, onOpenFile, onClose }) => {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);

  const q = query.trim().toLowerCase();
  const all = [
    ...commands.map((c) => ({ key: `c:${c.label}`, label: c.label, hint: 'Command', run: c.run })),
    ...files.map((f) => ({ key: `f:${f.path}`, label: f.path, hint: 'File', run: () => onOpenFile(f) })),
  ];
  const items = (q ? all.filter((i) => matches(i.label, q)) : all).slice(0, 60);

  useEffect(() => {
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const choose = (item) => {
    if (!item) return;
    onClose();
    setTimeout(item.run, 0);
  };

  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(items[index]);
    }
  };

  return (
    <div className="modal palette-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" onKeyDown={onKey}>
        <input autoFocus value={query} placeholder="Type a command or file name"
          onChange={(e) => { setQuery(e.target.value); setIndex(0); }} />
        <div className="palette-list" ref={listRef}>
          {items.map((item, i) => (
            <button key={item.key} className={`palette-item ${i === index ? 'on' : ''}`}
              onMouseEnter={() => setIndex(i)} onClick={() => choose(item)}>
              <span className="label">{item.label}</span>
              <small>{item.hint}</small>
            </button>
          ))}
          {!items.length && <div className="palette-empty">No matches</div>}
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
