import { lazy, Suspense, useState } from 'react';
import { FontPanel } from './FontPanel.jsx';
import { PreviewPanel, SharedViewer } from './Preview.jsx';

const ToolsPanel = lazy(() => import('./ToolsPanel.jsx'));

const Panels = ({ previewOpen, fontOpen, toolsOpen, onClosePreview, onCloseFont, onCloseTools, getFiles, activePath, getText, onApply }) => {
  const [shared, setShared] = useState(() => window.location.hash.startsWith('#preview='));
  return (
    <>
      {shared && <SharedViewer onClose={() => setShared(false)} />}
      {previewOpen && <PreviewPanel getFiles={getFiles} activePath={activePath} onClose={onClosePreview} />}
      {fontOpen && <FontPanel onClose={onCloseFont} />}
      {toolsOpen && (
        <Suspense fallback={null}>
          <ToolsPanel onClose={onCloseTools} getText={getText} onApply={onApply} />
        </Suspense>
      )}
    </>
  );
};

export default Panels;
