import { DiffEditor } from '@monaco-editor/react';
import { useEffect, useState } from 'react';
import { useThemeMode } from '../contexts/ThemeContext';
import Icon from './Icon';

const DiffViewer = ({ file, files, getText, onClose }) => {
  const { mode } = useThemeMode();
  const [base, setBase] = useState('original');
  const [left, setLeft] = useState(file.originalContent ?? '');
  const small = window.matchMedia('(max-width: 760px)').matches;
  const others = files.filter((f) => f.path !== file.path && !f.base64);

  useEffect(() => {
    let live = true;
    if (base === 'original') {
      setLeft(file.originalContent ?? '');
    } else {
      const other = files.find((f) => f.path === base);
      if (other) Promise.resolve(getText(other)).then((text) => live && setLeft(text));
    }
    return () => { live = false; };
  }, [base]);

  return (
    <div className="diff-modal" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="diff-head">
        <strong>Diff</strong>
        <select className="pane-select" value={base} onChange={(e) => setBase(e.target.value)}
          aria-label="Compare against">
          <option value="original">{file.name}: as opened</option>
          {others.map((f) => <option key={f.path} value={f.path}>{f.path}</option>)}
        </select>
        <button className="icon-btn small" onClick={onClose} aria-label="Close diff">
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="diff-body">
        <DiffEditor
          height="100%"
          original={left}
          modified={file.content}
          language={file.language}
          theme={mode === 'dark' ? 'vs-dark' : 'light'}
          loading={<span className="muted">Loading diff...</span>}
          options={{
            readOnly: true,
            originalEditable: false,
            renderSideBySide: !small,
            automaticLayout: true,
            fontSize: small ? 13 : 14,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'on',
          }}
        />
      </div>
    </div>
  );
};

export default DiffViewer;
