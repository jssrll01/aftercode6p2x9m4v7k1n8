import { useEffect, useRef, useState } from 'react';

const MAX = 300;

const GlobalSearch = ({ files, getText, onOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useRef(0);
  const filesRef = useRef(files);
  const textRef = useRef(getText);
  filesRef.current = files;
  textRef.current = getText;

  useEffect(() => {
    const id = ++run.current;
    if (!query) {
      setResults([]);
      setError('');
      setBusy(false);
      return undefined;
    }
    let re;
    try {
      const source = useRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      re = new RegExp(source, matchCase ? 'g' : 'gi');
      setError('');
    } catch {
      setError('Invalid regular expression');
      return undefined;
    }
    setBusy(true);
    const timer = setTimeout(async () => {
      const out = [];
      let total = 0;
      for (const file of filesRef.current) {
        if (id !== run.current) return;
        if (file.base64) continue;
        let text;
        try {
          text = await textRef.current(file);
        } catch {
          continue;
        }
        if (typeof text !== 'string' || text.length > 1500000) continue;
        const lines = text.split('\n');
        const hits = [];
        for (let i = 0; i < lines.length; i++) {
          re.lastIndex = 0;
          const m = re.exec(lines[i]);
          if (m) {
            hits.push({ line: i + 1, text: lines[i], start: m.index, end: m.index + Math.max(m[0].length, 1) });
            total += 1;
            if (total >= MAX) break;
          }
        }
        if (hits.length) out.push({ file, hits });
        if (total >= MAX) break;
      }
      if (id === run.current) {
        setResults(out);
        setBusy(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, matchCase, useRegex]);

  const total = results.reduce((sum, r) => sum + r.hits.length, 0);

  const open = (file, line) => {
    onClose();
    onOpen(file, line);
  };

  return (
    <div className="modal palette-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette wide" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <input autoFocus value={query} placeholder="Search in all files"
          onChange={(e) => setQuery(e.target.value)} />
        <div className="search-opts">
          <button className={`btn ${matchCase ? 'primary' : ''}`} onClick={() => setMatchCase(!matchCase)}>Aa</button>
          <button className={`btn ${useRegex ? 'primary' : ''}`} onClick={() => setUseRegex(!useRegex)}>.*</button>
          <button className="btn" onClick={onClose}>Close</button>
          <small>{error || (busy ? 'Searching...' : query ? `${total}${total >= MAX ? '+' : ''} results` : '')}</small>
        </div>
        <div className="palette-list">
          {results.map(({ file, hits }) => (
            <div key={file.path}>
              <div className="hit-file">{file.path} ({hits.length})</div>
              {hits.map((h) => {
                const from = Math.max(0, h.start - 30);
                return (
                  <button key={h.line} className="hit" onClick={() => open(file, h.line)}>
                    <small>{h.line}</small>
                    <span>
                      {h.text.slice(from, h.start)}
                      <mark>{h.text.slice(h.start, h.end)}</mark>
                      {h.text.slice(h.end, h.end + 120)}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {query && !busy && !error && !results.length && <div className="palette-empty">No results</div>}
        </div>
      </div>
    </div>
  );
};

export default GlobalSearch;
