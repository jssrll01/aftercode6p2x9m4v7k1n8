import Editor from './Editor';
import Breadcrumbs from './Breadcrumbs';
import Icon from './Icon';

const EditorPane = ({
  file, tree, projectName, openFiles, apis, paneId, onOpen, onChange, onProblems, onPick, onClose,
}) => (
  <section className="pane">
    <div className="pane-head">
      <Breadcrumbs path={file.path} projectName={projectName} tree={tree} onOpen={onOpen} />
      {paneId === 'split' && (
        <>
          <select className="pane-select" value={file.path} aria-label="File in this pane"
            onChange={(e) => onPick(e.target.value)}>
            {openFiles.map((f) => <option key={f.path} value={f.path}>{f.name}</option>)}
          </select>
          <button className="icon-btn small" onClick={onClose} aria-label="Close split">
            <Icon name="close" size={14} />
          </button>
        </>
      )}
    </div>
    <div className="pane-body">
      <Editor path={file.path} code={file.content} language={file.language}
        onChange={onChange} onProblems={onProblems} apis={apis} paneId={paneId} />
    </div>
  </section>
);

export default EditorPane;
