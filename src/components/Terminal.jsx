import { useEffect, useMemo, useRef, useState } from 'react';
import { createShell } from '../utils/shell';
import Icon from './Icon';

const API_KEYS = ['tree', 'read', 'write', 'mkdir', 'remove', 'move', 'open'];
const KEYS = ['/', '.', '-', '*', '>', '|', '~'];

const Terminal = ({ api, visible, onClose }) => {
  const apiRef = useRef(api);
  apiRef.current = api;
  const shell = useMemo(
    () => createShell(Object.fromEntries(API_KEYS.map((k) => [k, (...args) => apiRef.current[k](...args)]))),
    [],
  );
  const [lines, setLines] = useState([{ kind: 'info', text: 'AfterCode terminal. Type help to see commands.' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState(false);
  const history = useRef([]);
  const cursor = useRef(-1);
  const inputRef = useRef(null);
  const outRef = useRef(null);

  useEffect(() => {
    if (visible) inputRef.current?.focus();
  }, [visible]);

  useEffect(() => {
    const el = outRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, visible, big]);

  const print = (more) => setLines((l) => [...l, ...more].slice(-500));

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const text = input;
    const line = text.trim();
    const echo = { kind: 'cmd', text: `${shell.label()} $ ${text}` };
    setInput('');
    cursor.current = -1;
    if (!line) return print([echo]);
    if (history.current.at(-1) !== line) history.current.push(line);
    if (line === 'clear') return setLines([]);
    if (line === 'exit') return onClose();
    if (line === 'history') {
      return print([echo, ...history.current.map((h, i) => ({ kind: 'out', text: `${i + 1}  ${h}` }))]);
    }
    setBusy(true);
    const result = await shell.run(line);
    setBusy(false);
    print([echo, ...result]);
    inputRef.current?.focus();
  };

  const recall = (dir) => {
    const h = history.current;
    if (!h.length) return;
    let i = cursor.current === -1 ? h.length : cursor.current;
    i = Math.min(Math.max(i + dir, 0), h.length);
    cursor.current = i === h.length ? -1 : i;
    setInput(i === h.length ? '' : h[i]);
  };

  const complete = () => {
    const r = shell.complete(input);
    if (!r) return;
    setInput(r.line);
    if (r.options) print([{ kind: 'info', text: r.options.join('  ') }]);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      recall(-1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      recall(1);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      complete();
    }
  };

  const add = (s) => {
    setInput((v) => v + s);
    inputRef.current?.focus();
  };
  const keep = (e) => e.preventDefault();

  return (
    <section className={`term ${big ? 'big' : ''}`} hidden={!visible}>
      <div className="term-head">
        <strong>Terminal</strong>
        <span className="term-sp" />
        <button className="btn" onClick={() => setBig(!big)}>{big ? 'Smaller' : 'Larger'}</button>
        <button className="btn" onClick={() => setLines([])}>Clear</button>
        <button className="icon-btn small" onClick={onClose} aria-label="Close terminal">
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="term-out" ref={outRef}
        onClick={() => { if (!window.getSelection()?.toString()) inputRef.current?.focus(); }}>
        {lines.map((l, i) => <div key={i} className={`term-line ${l.kind}`}>{l.text}</div>)}
      </div>
      <form className="term-in" onSubmit={submit}>
        <span className="term-prompt">{shell.label()} $</span>
        <input ref={inputRef} value={input} readOnly={busy} onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown} autoCapitalize="off" autoCorrect="off" autoComplete="off"
          spellCheck={false} enterKeyHint="send" aria-label="Terminal input" />
      </form>
      <div className="term-keys">
        <button type="button" className="btn" onPointerDown={keep} onClick={complete}>Tab</button>
        <button type="button" className="btn" onPointerDown={keep} onClick={() => recall(-1)}>Up</button>
        <button type="button" className="btn" onPointerDown={keep} onClick={() => recall(1)}>Down</button>
        {KEYS.map((k) => (
          <button key={k} type="button" className="btn" onPointerDown={keep} onClick={() => add(k)}>{k}</button>
        ))}
      </div>
    </section>
  );
};

export default Terminal;
