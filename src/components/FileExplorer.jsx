import { useState } from 'react';
import Icon from './Icon';

const Action = ({ icon, label, onClick }) => (
  <button className="icon-btn small" onClick={onClick} title={label} aria-label={label}>
    <Icon name={icon} size={15} />
  </button>
);

const TreeItem = ({ node, label, level, startOpen, activePath, onFileClick, onAction }) => {
  const [expanded, setExpanded] = useState(level === 0 || startOpen);
  const isFolder = node.type === 'directory';

  return (
    <>
      <div className={`row ${!isFolder && node.path === activePath ? 'active' : ''}`}>
        <button className="row-name" style={{ paddingLeft: 10 + level * 14 }}
          onClick={() => (isFolder ? setExpanded(!expanded) : onFileClick(node))}>
          <span className={`chevron ${expanded ? 'open' : ''}`}>
            {isFolder && <Icon name="chevron" size={14} />}
          </span>
          <span className={isFolder ? 'folder-icon' : 'file-icon'}>
            <Icon name={isFolder ? 'folder' : 'file'} size={15} />
          </span>
          <span className="label">{label || node.name}</span>
        </button>
        <div className="row-actions">
          {isFolder && <Action icon="newFile" label="New file" onClick={() => { setExpanded(true); onAction('newFile', node); }} />}
          {isFolder && <Action icon="newFolder" label="New folder" onClick={() => { setExpanded(true); onAction('newFolder', node); }} />}
          <Action icon="trash" label={level === 0 ? 'Delete project' : 'Delete'} onClick={() => onAction('delete', node)} />
        </div>
      </div>
      {isFolder && expanded && node.children.map((child) => (
        <TreeItem key={child.path} node={child} level={level + 1} activePath={activePath}
          startOpen={level === 0 && node.children.length === 1}
          onFileClick={onFileClick} onAction={onAction} />
      ))}
    </>
  );
};

const FileExplorer = ({ fileTree, projectName, activePath, onFileClick, onFileOperation }) => {
  const [dialog, setDialog] = useState(null);
  const [value, setValue] = useState('');

  const handleAction = (type, node) => {
    if (type === 'delete') return onFileOperation(type, node);
    setValue('');
    setDialog({ type, node });
  };

  const submit = (e) => {
    e.preventDefault();
    if (value.trim()) onFileOperation(dialog.type, dialog.node, value.trim());
    setDialog(null);
  };

  return (
    <>
      <div className="panel-title">Explorer</div>
      <div className="tree">
        <TreeItem key={projectName} node={fileTree} label={fileTree.isVirtual ? projectName : 'Files'} level={0}
          activePath={activePath} onFileClick={onFileClick} onAction={handleAction} />
      </div>
      {dialog && (
        <div className="modal" onKeyDown={(e) => e.key === 'Escape' && setDialog(null)}>
          <form className="dialog" onSubmit={submit}>
            <h2>{dialog.type === 'newFile' ? 'New file' : 'New folder'}</h2>
            <input autoFocus value={value} onChange={(e) => setValue(e.target.value)}
              placeholder={dialog.type === 'newFile' ? 'filename.js' : 'folder name'} />
            <div className="dialog-actions">
              <button type="button" className="btn" onClick={() => setDialog(null)}>Cancel</button>
              <button type="submit" className="btn primary">Create</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

export default FileExplorer;
