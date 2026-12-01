import Icon from './Icon';

const TabBar = ({ openFiles, activeFile, onTabClick, onTabClose }) => {
  if (openFiles.length === 0) return null;

  return (
    <div className="tabs">
      {openFiles.map((file) => (
        <div key={file.path} className={`tab ${activeFile?.path === file.path ? 'active' : ''}`}>
          <button className="tab-name" onClick={() => onTabClick(file)} title={file.path}>
            <Icon name="file" size={14} />
            <span>{file.name}</span>
            {file.modified && <i className="dot" />}
          </button>
          <button className="icon-btn small" onClick={() => onTabClose(file)} aria-label={`Close ${file.name}`}>
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
};

export default TabBar;
