import { createPortal } from 'react-dom';
import { lazy as acLazy, Suspense as AcSuspense } from 'react';
const Panels = acLazy(() => import('./components/Panels.jsx'));
import { buildZip, saveBlob, textBytes } from "./zip.js";
import { useState, useEffect, useRef } from 'react';
import JSZip from 'jszip';
import FileExplorer from './components/FileExplorer';
import TabBar from './components/TabBar';
import Editor from './components/Editor';
import Icon from './components/Icon';
import HeroType from './components/HeroType';
import EditorPane from './components/EditorPane';
import CommandPalette from './components/CommandPalette';
import SnippetPicker from './components/SnippetPicker';
import GlobalSearch from './components/GlobalSearch';
import DiffViewer from './components/DiffViewer';
import Terminal from './components/Terminal';
import { findNode } from './utils/shell';
import { useThemeMode } from './contexts/ThemeContext';
import {
  openDirectoryFallback,
  buildFileTreeFromFiles,
  readFileContentFallback,
  downloadFile,
  getFileExtension,
  getLanguageFromExtension,
} from './utils/fallbackFileSystem';
import { SIZE_LIMIT, readSaved, writeSaved, textOf, makeStorable, restoreTabs } from './utils/storage';

const isSmall = () => window.matchMedia('(max-width: 760px)').matches;

const sortNodes = (a, b) =>
  a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1;

const addNode = (tree, parentPath, node) => {
  if (tree.type !== 'directory') return tree;
  if (tree.path === parentPath) return { ...tree, children: [...tree.children, node].sort(sortNodes) };
  return { ...tree, children: tree.children.map((c) => addNode(c, parentPath, node)) };
};

const removeNode = (tree, path) => {
  if (!tree.children) return tree;
  return { ...tree, children: tree.children.filter((c) => c.path !== path).map((c) => removeNode(c, path)) };
};

const listFiles = (node) =>
  node.type === 'file' ? [node] : (node.children || []).flatMap(listFiles);

const ToolButton = ({ icon, label, primary, ...props }) => (
  <button className={`btn ${primary ? 'primary' : ''}`} title={label} aria-label={label} {...props}>
    <Icon name={icon} />
    <span className="btn-label">{label}</span>
  </button>
);

function AppFallback() {
  const { mode, toggleTheme } = useThemeMode();
  const [saved] = useState(readSaved);
  const [fileTree, setFileTree] = useState(saved?.tree ?? null);
  const [projectName, setProjectName] = useState(saved?.name ?? '');
  const [openFiles, setOpenFiles] = useState(() => restoreTabs(saved));
  const [activePath, setActivePath] = useState(saved?.active ?? null);
  const [stored, setStored] = useState(true);
  const [toast, setToast] = useState(null);
  const [problems, setProblems] = useState({ errors: 0, warnings: 0 });
  const [splitPath, setSplitPath] = useState(null);
  const [palette, setPalette] = useState(false);
  const [snippetsOpen, setSnippetsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  const [termOpen, setTermOpen] = useState(false);
  const treeRef = useRef(fileTree);
  treeRef.current = fileTree;

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setTermOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const apis = useRef({});

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const [sidebarOpen, setSidebarOpen] = useState(() => !isSmall());
  const [unsaved, setUnsaved] = useState(saved?.unsaved ?? false);
  const edits = useRef(new Map(saved?.edits)); // keeps edited text after a tab is closed

  const activeFile = openFiles.find((f) => f.path === activePath) || null;
  const notify = (message, type = 'success') => setToast({ message, type });
  const splitFile = openFiles.find((f) => f.path === splitPath) || null;
  const getApi = () => apis.current[apis.current.last] || apis.current.main || apis.current.split;
  const runEditor = (id) => {
    const api = getApi();
    if (!api) return notify('Open a file first', 'error');
    api.editor.focus();
    api.editor.getAction(id)?.run();
  };
  const toggleSplit = () =>
    setSplitPath(splitFile ? null : (openFiles.find((f) => f.path !== activePath) || activeFile)?.path ?? null);
  const getText = async (node) =>
    edits.current.get(node.path) ?? (node.isVirtual ? textOf(node) : await readFileContentFallback(node));
  const openAt = async (node, line) => {
    await handleFileClick(node);
    setTimeout(() => {
      const api = apis.current.main || getApi();
      if (!api) return;
      api.editor.revealLineInCenter(line);
      api.editor.setPosition({ lineNumber: line, column: 1 });
      api.editor.focus();
    }, 300);
  };
  const under = (p, base) => p === base || p.startsWith(`${base}/`);
  const ensureDirs = (tree, parts) => {
    let cur = '';
    let next = tree;
    for (const name of parts) {
      const path = cur ? `${cur}/${name}` : name;
      const hit = findNode(next, path);
      if (hit && hit.type !== 'directory') throw new Error(`${path}: not a folder`);
      if (!hit) next = addNode(next, cur, { name, type: 'directory', path, isVirtual: true, children: [] });
      cur = path;
    }
    return next;
  };
  const commit = (tree) => {
    treeRef.current = tree;
    setFileTree(tree);
    setUnsaved(true);
  };
  const termMkdir = (path) => commit(ensureDirs(treeRef.current, path.split('/')));
  const termWrite = (path, content) => {
    if (!path) throw new Error('invalid path');
    const parts = path.split('/');
    const tree = ensureDirs(treeRef.current, parts.slice(0, -1));
    const hit = findNode(tree, path);
    if (hit && hit.type === 'directory') throw new Error(`${path}: is a folder`);
    if (hit) {
      edits.current.set(path, content);
      setOpenFiles((files) => files.map((f) =>
        f.path === path ? { ...f, content, modified: content !== f.originalContent } : f));
      commit({ ...tree });
    } else {
      edits.current.delete(path);
      commit(addNode(tree, parts.slice(0, -1).join('/'),
        { name: parts.at(-1), type: 'file', path, isVirtual: true, content }));
    }
  };
  const termRemove = (path) => {
    [...edits.current.keys()].filter((p) => under(p, path)).forEach((p) => edits.current.delete(p));
    setOpenFiles((files) => files.filter((f) => !under(f.path, path)));
    setActivePath((cur) => (cur && under(cur, path) ? null : cur));
    commit(removeNode(treeRef.current, path));
  };
  const repath = (node, from, to) => {
    const path = node.path === from ? to : to + node.path.slice(from.length);
    const name = path.split('/').at(-1);
    return node.children
      ? { ...node, name, path, children: node.children.map((c) => repath(c, from, to)) }
      : { ...node, name, path };
  };
  const termMove = (from, to) => {
    const map = (p) => (under(p, from) ? to + p.slice(from.length) : p);
    const parts = to.split('/');
    const node = findNode(treeRef.current, from);
    let tree = removeNode(treeRef.current, from);
    if (findNode(tree, to)) tree = removeNode(tree, to);
    tree = ensureDirs(tree, parts.slice(0, -1));
    tree = addNode(tree, parts.slice(0, -1).join('/'), repath(node, from, to));
    const moved = [...edits.current].filter(([p]) => under(p, from));
    [...edits.current.keys()].filter((p) => under(p, from) || under(p, to)).forEach((p) => edits.current.delete(p));
    moved.forEach(([p, v]) => edits.current.set(map(p), v));
    setOpenFiles((files) => files
      .filter((f) => under(f.path, from) || !under(f.path, to))
      .map((f) => {
        if (!under(f.path, from)) return f;
        const path = map(f.path);
        const name = path.split('/').at(-1);
        return { ...f, path, name, language: getLanguageFromExtension(getFileExtension(name)) };
      }));
    setActivePath((cur) => (cur ? map(cur) : cur));
    setSplitPath((cur) => (cur ? map(cur) : cur));
    commit(tree);
  };
  const termApi = {
    tree: () => treeRef.current,
    read: getText,
    write: termWrite,
    mkdir: termMkdir,
    remove: termRemove,
    move: termMove,
    open: (node) => handleFileClick(node),
  };
  const [previewOpen, setPreviewOpen] = useState(false);
  const [fontOpen, setFontOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const getProjectFiles = () => {
    const out = [];
    const walk = (n, prefix, root) => {
      if (!n) return;
      if (Array.isArray(n)) { n.forEach((c) => walk(c, prefix, false)); return; }
      if (n.type === 'file') {
        const pending = edits.current && edits.current.get ? edits.current.get(n.path) : undefined;
        let content = pending !== undefined ? pending : (n.content ?? '');
        if (pending === undefined && activeFile && activeFile.path === n.path && typeof activeFile.content === 'string' && !n.base64) {
          content = activeFile.content;
        }
        out.push({ path: prefix + n.name, name: n.name, treePath: n.path, base64: !!n.base64, content: String(content) });
      } else if (n.children) {
        n.children.forEach((c) => walk(c, root ? '' : prefix + n.name + '/', false));
      }
    };
    walk(fileTree, '', true);
    return out;
  };

  const handleExportZip = () => {
    const entries = [];
    const walk = (n, prefix) => {
      if (!n) return;
      if (Array.isArray(n)) { n.forEach((c) => walk(c, prefix)); return; }
      if (n.type === 'file') {
        const pending = edits.current && edits.current.get ? edits.current.get(n.path) : undefined;
        const content = pending !== undefined ? pending : (n.content ?? '');
        let data;
        if (n.base64) {
          const bin = atob(content);
          data = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
        } else {
          data = textBytes(String(content));
        }
        entries.push({ path: prefix + n.name, data });
      } else if (n.children) {
        const next = n.name ? prefix + n.name + '/' : prefix;
        n.children.forEach((c) => walk(c, next));
      }
    };
    walk(fileTree, '');
    if (!entries.length) { notify('Nothing to export'); return; }
    const root = (fileTree && fileTree.name) || 'project';
    saveBlob(buildZip(entries), root + '.zip');
    notify('Exported ' + root + '.zip');
  };

  const saveRef = useRef(null);
  const handleSave = () => {
    if (!activeFile) return;
    const { path, content, name } = activeFile;
    const keepable = activeFile.isVirtual && !activeFile.base64;
    if (keepable) {
      const patch = (n) => (n.type === 'file'
        ? (n.path === path ? { ...n, content } : n)
        : { ...n, children: n.children.map(patch) });
      setFileTree((t) => patch(t));
      edits.current.delete(path);
    }
    setOpenFiles((files) => files.map((f) =>
      f.path === path ? { ...f, originalContent: content, modified: false } : f));
    notify(`Saved: ${name}`);
  };
  saveRef.current = handleSave;

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const insertSnippet = (snippet) => {
    const api = getApi();
    if (!api) return notify('Open a file first', 'error');
    api.editor.focus();
    const controller = api.editor.getContribution('snippetController2');
    if (controller) controller.insert(snippet.body);
    else api.editor.trigger('snippets', 'type', { text: snippet.body.replace(/\$\{\d+:?([^}]*)\}|\$\d+/g, '$1') });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!fileTree) return;
    const ok = writeSaved(fileTree.tooBig ? null : {
      tree: fileTree,
      name: projectName,
      edits: [...edits.current],
      open: openFiles.map((f) => f.path),
      active: activePath,
      unsaved,
    });
    setStored(ok);
    if (!ok) setToast({ message: 'Too large to save here. Export a zip.', type: 'error' });
  }, [fileTree, projectName, openFiles, activePath, unsaved]);

  useEffect(() => {
    if (!unsaved || stored) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved, stored]);

  const canReplace = () =>
    !unsaved || window.confirm('Replace this project? Changes you have not exported will be lost.');

  const loadProject = (tree, name) => {
    edits.current.clear();
    setFileTree(tree);
    setProjectName(name);
    setOpenFiles([]);
    setActivePath(null);
    setUnsaved(false);
    setSidebarOpen(true);
  };

  const handleNewProject = () => {
    if (!canReplace()) return;
    const name = window.prompt('Enter project name:', 'my-project')?.trim();
    if (!name) return;
    loadProject({ name, type: 'directory', path: '', children: [], isVirtual: true }, name);
    notify(`Created project: ${name}`);
  };

  const handleOpenFolder = async () => {
    if (!canReplace()) return;
    try {
      const files = await openDirectoryFallback();
      if (!files?.length) return;
      const name = files[0].webkitRelativePath.split('/')[0] || 'project';
      const tree = buildFileTreeFromFiles(files);
      const size = files.reduce((sum, f) => sum + f.size, 0);
      loadProject(size > SIZE_LIMIT ? { ...tree, tooBig: true } : await makeStorable(tree), name);
      notify(`Loaded ${files.length} files`);
    } catch (error) {
      notify(`Error: ${error.message}`, 'error');
    }
  };

  const handleFileOperation = (operation, node, value) => {
    if (operation === 'delete') {
      if (node === fileTree) {
        if (!window.confirm(`Delete the whole project ${projectName}? Export a zip first if you need it.`)) return;
        edits.current.clear();
        writeSaved(null);
        setFileTree(null);
        setProjectName('');
        setOpenFiles([]);
        setActivePath(null);
        setUnsaved(false);
        setStored(true);
        notify(`Deleted project: ${projectName}`);
        return;
      }
      if (!window.confirm(`Delete ${node.name}?`)) return;
      const gone = (p) => p === node.path || p.startsWith(`${node.path}/`);
      [...edits.current.keys()].filter(gone).forEach((p) => edits.current.delete(p));
      const remaining = openFiles.filter((f) => !gone(f.path));
      setOpenFiles(remaining);
      if (activePath && gone(activePath)) setActivePath(remaining.at(-1)?.path ?? null);
      setFileTree(removeNode(fileTree, node.path));
    } else {
      if (/[\\/]/.test(value) || value === '.' || value === '..') {
        return notify('Names cannot contain slashes or be dots', 'error');
      }
      if (node.children.some((c) => c.name === value)) {
        return notify(`${value} already exists`, 'error');
      }
      const path = node.path ? `${node.path}/${value}` : value;
      const item = operation === 'newFile'
        ? { name: value, type: 'file', path, isVirtual: true, content: '' }
        : { name: value, type: 'directory', path, isVirtual: true, children: [] };
      setFileTree(addNode(fileTree, node.path, item));
    }
    setUnsaved(true);
    notify(operation === 'delete' ? `Deleted: ${node.name}` : `Created: ${value}`);
  };

  const handleFileClick = async (node) => {
    if (isSmall()) setSidebarOpen(false);
    if (!openFiles.some((f) => f.path === node.path)) {
      const original = node.isVirtual ? textOf(node) : await readFileContentFallback(node);
      const content = edits.current.get(node.path) ?? original;
      const file = {
        ...node,
        content,
        originalContent: original,
        modified: content !== original,
        language: getLanguageFromExtension(getFileExtension(node.name)),
      };
      setOpenFiles((files) => (files.some((f) => f.path === file.path) ? files : [...files, file]));
    }
    setActivePath(node.path);
  };

  const handleCodeChange = (content, path = activePath) => {
    edits.current.set(path, content);
    setOpenFiles((files) => files.map((f) =>
      f.path === path ? { ...f, content, modified: content !== f.originalContent } : f));
    setUnsaved(true);
  };

  const handleTabClose = (file) => {
    const remaining = openFiles.filter((f) => f.path !== file.path);
    setOpenFiles(remaining);
    if (activePath === file.path) setActivePath(remaining.at(-1)?.path ?? null);
  };

  const handleDownload = () => {
    downloadFile(activeFile.content, activeFile.name);
    notify(`Downloaded: ${activeFile.name}`);
  };

  const handleDownloadAll = async () => {
    try {
      const zip = new JSZip();
      const add = async (node, parent) => {
        const path = parent ? `${parent}/${node.name}` : node.name;
        if (node.type === 'file') {
          const edited = edits.current.get(node.path);
          if (edited === undefined && node.base64) zip.file(path, node.base64, { base64: true });
          else zip.file(path, edited ?? (node.isVirtual ? node.content || '' : node.file));
        } else {
          zip.folder(path);
          for (const child of node.children) await add(child, path);
        }
      };
      for (const child of fileTree.children) await add(child, '');
      const url = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${projectName || 'project'}-${Date.now()}.zip`;
      link.click();
      URL.revokeObjectURL(url);
      setUnsaved(false);
      notify('Downloaded project as zip');
    } catch (error) {
      notify(`Error creating zip: ${error.message}`, 'error');
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        {fileTree && (
          <button className="icon-btn" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Toggle explorer">
            <Icon name="menu" />
          </button>
        )}
        <div className="brand">
          <span className="logo" style={{ background: 'none', boxShadow: 'none', overflow: 'hidden' }}><img src="/icon.svg" alt="" style={{ width: '100%', height: '100%', display: 'block', borderRadius: 'inherit' }} /></span>
          <span className="brand-name">AfterCode</span>
        </div>
        <div className="toolbar">
          <ToolButton icon="save" label="Save" onClick={() => saveRef.current?.()} disabled={!activeFile} />
          <button type="button" aria-haspopup="menu" aria-expanded={!!menu}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 8,
              border: '1px solid rgba(128,128,128,.4)', background: menu ? 'rgba(128,128,128,.22)' : 'transparent',
              color: 'inherit', font: 'inherit', fontSize: 13, cursor: 'pointer' }}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenu(menu ? null : { top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
            }}>
            <span>Menu</span>
            <Icon name={menu ? 'caretUp' : 'caretDown'} size={16} />
          </button>
          {menu && createPortal(
            <>
              <style>{`.ac-mi:hover:not(:disabled){background:rgba(128,128,128,.18)}`}</style>
              <div onClick={() => setMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
              <div role="menu" style={{
                position: 'fixed', top: menu.top, right: menu.right, zIndex: 9999, minWidth: 220,
                maxWidth: 'calc(100vw - 16px)', maxHeight: `calc(100vh - ${menu.top + 12}px)`, overflowY: 'auto',
                padding: 6, borderRadius: 12, boxShadow: '0 12px 32px rgba(0,0,0,.45)',
                border: '1px solid rgba(128,128,128,.35)',
                background: mode === 'dark' ? '#1f2133' : '#ffffff',
                color: mode === 'dark' ? '#e8e8f0' : '#1a1a22',
              }}>
                {[
                  ['File', [
                    ['newFolder', 'New project', handleNewProject, false, false],
                    ['upload', 'Upload', handleOpenFolder, false, false],
                    ['download', 'Export file', handleDownload, !activeFile, false],
                    ['zip', 'Export zip', handleDownloadAll, !fileTree, false],
                  ]],
                  ['View', [
                    ['code', 'Terminal', () => setTermOpen((o) => !o), false, typeof termOpen !== 'undefined' && !!termOpen],
                    ['eye', 'Preview', () => setPreviewOpen((o) => !o), false, previewOpen],
                  ]],
                  ['Settings', [
                    ['font', 'Font', () => setFontOpen((o) => !o), false, fontOpen],
                    ['tools', 'Tools', () => setToolsOpen((o) => !o), false, toolsOpen],
                  ]],
                ].map(([title, list]) => (
                  <div key={title}>
                    <div style={{ fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', opacity: 0.55, padding: '8px 12px 4px' }}>{title}</div>
                    {list.map(([icon, label, run, off, on]) => (
                      <button key={label} type="button" role="menuitem" className="ac-mi" disabled={off}
                        onClick={() => { setMenu(null); run(); }}
                        style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 12px',
                          border: 0, borderRadius: 8, background: 'transparent', color: 'inherit', font: 'inherit',
                          fontSize: 14, textAlign: 'left', opacity: off ? 0.4 : 1, cursor: off ? 'default' : 'pointer' }}>
                        <Icon name={icon} />
                        <span style={{ flex: 1 }}>{label}</span>
                        {on && <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#6fdc8c' }} />}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </>,
            document.body
          )}
          <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
            <Icon name={mode === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>

      <div className="workspace">
        {fileTree && (
          <>
            <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
              <FileExplorer fileTree={fileTree} projectName={projectName} activePath={activePath}
                onFileClick={handleFileClick} onFileOperation={handleFileOperation} />
            </aside>
            {sidebarOpen && <div className="scrim" onClick={() => setSidebarOpen(false)} />}
          </>
        )}
        <main className="main">
          <TabBar openFiles={openFiles} activeFile={activeFile}
            onTabClick={(f) => setActivePath(f.path)} onTabClose={handleTabClose} />
          {activeFile ? (
            <div className="editor">
              <div className="editor-tools">
                <button className="btn" onClick={() => setPalette(true)}>Palette</button>
                {[['Find', 'actions.find'], ['Replace', 'editor.action.startFindReplace'],
                  ['Format', 'editor.action.formatDocument'], ['Fold all', 'editor.foldAll'],
                  ['Unfold all', 'editor.unfoldAll']].map(([label, id]) => (
                  <button key={id} className="btn" onClick={() => runEditor(id)}>{label}</button>
                ))}
                <button className="btn" onClick={() => setSearchOpen(true)}>Search</button>
                <button className="btn" onClick={() => setDiffOpen(true)}>Diff</button>
                <button className="btn" onClick={() => setSnippetsOpen(true)}>Snippets</button>
                <button className={`btn ${splitFile ? 'primary' : ''}`} onClick={toggleSplit}>Split</button>
              </div>
              <div className="panes">
                <EditorPane file={activeFile} paneId="main" tree={fileTree} projectName={projectName}
                  openFiles={openFiles} apis={apis} onOpen={handleFileClick}
                  onChange={handleCodeChange} onProblems={setProblems} />
                {splitFile && (
                  <EditorPane key="split" file={splitFile} paneId="split" tree={fileTree} projectName={projectName}
                    openFiles={openFiles} apis={apis} onOpen={handleFileClick}
                    onChange={handleCodeChange} onPick={setSplitPath} onClose={() => setSplitPath(null)} />
                )}
              </div>
            </div>
          ) : (
            <div className="empty">
              {fileTree && <span className="logo large" style={{ background: 'none', boxShadow: 'none', overflow: 'hidden' }}><img src="/icon.svg" alt="" style={{ width: '100%', height: '100%', display: 'block', borderRadius: 'inherit' }} /></span>}
              {fileTree ? <h1>Select a file</h1> : <HeroType text="AFTERCODEDEV" wrapAt={0} size="min(96vw, 1100px)" />}
              <p>{fileTree
                ? 'Pick a file in the explorer, or create a new one.'
                : 'Edit code in your browser, then export your project as a zip.'}</p>
              <div className="empty-actions">
                {fileTree ? (
                  <button className="btn primary" onClick={() => setSidebarOpen(true)}>Show explorer</button>
                ) : (
                  <>
                    <button className="btn primary" onClick={handleNewProject}>
                      <Icon name="newFolder" />New project
                    </button>
                    <button className="btn" onClick={handleOpenFolder}>
                      <Icon name="upload" />Upload folder
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
          <Terminal api={termApi} visible={termOpen} onClose={() => setTermOpen(false)} />
          {(previewOpen || fontOpen || toolsOpen || window.location.hash.startsWith('#preview=')) && (
            <AcSuspense fallback={null}>
              <Panels
                previewOpen={previewOpen}
                fontOpen={fontOpen}
                toolsOpen={toolsOpen}
                onCloseTools={() => setToolsOpen(false)}
                onClosePreview={() => setPreviewOpen(false)}
                onCloseFont={() => setFontOpen(false)}
                getFiles={getProjectFiles}
                getText={() => (activeFile ? activeFile.content : '')}
                onApply={(t) => { if (activeFile) handleCodeChange(t, activeFile.path); }}
                activePath={activeFile ? activeFile.path : null}
              />
            </AcSuspense>
          )}
        </main>
      </div>

      <footer className="statusbar">
        <span>{!fileTree ? 'Ready' : stored ? 'Saved in browser' : 'Not saved'}</span>
        <button className="status-btn" onClick={() => setTermOpen((open) => !open)}>Terminal</button>
        <span className="status-path">{activeFile?.path}</span>
        {activeFile && <span>{activeFile.content.split('\n').length} lines</span>}
        {activeFile && (
          <span className={problems.errors ? 'problems bad' : 'problems'}>
            {problems.errors} errors, {problems.warnings} warnings
          </span>
        )}
        {activeFile && <span>{activeFile.language}</span>}
      </footer>

      {palette && (
        <CommandPalette
          commands={[
            ...(activeFile ? [
              { label: 'Find in file', run: () => runEditor('actions.find') },
              { label: 'Replace in file', run: () => runEditor('editor.action.startFindReplace') },
              { label: 'Format document', run: () => runEditor('editor.action.formatDocument') },
              { label: 'Fold all', run: () => runEditor('editor.foldAll') },
              { label: 'Unfold all', run: () => runEditor('editor.unfoldAll') },
              { label: 'Toggle split screen', run: toggleSplit },
              { label: 'Compare files (diff)', run: () => setDiffOpen(true) },
              { label: 'Insert snippet', run: () => setSnippetsOpen(true) },
              { label: 'Editor command list', run: () => runEditor('editor.action.quickCommand') },
              { label: 'Save file', run: handleSave },
    { label: 'Export file', run: handleDownload },
    { label: 'Export folder as ZIP', run: handleExportZip },
    { label: 'Toggle live preview', run: () => setPreviewOpen((o) => !o) },
    { label: 'Font settings', run: () => setFontOpen((o) => !o) },
    { label: 'Format & validate (JSON/YAML/XML)', run: () => setToolsOpen((o) => !o) },
            ] : []),
            ...(fileTree ? [{ label: 'Search in project', run: () => setSearchOpen(true) }] : []),
            { label: 'Toggle terminal', run: () => setTermOpen((open) => !open) },
            { label: 'Toggle theme', run: toggleTheme },
            { label: 'Toggle explorer', run: () => setSidebarOpen((open) => !open) },
            { label: 'New project', run: handleNewProject },
            { label: 'Upload folder', run: handleOpenFolder },
            ...(fileTree ? [{ label: 'Export project as zip', run: handleDownloadAll }] : []),
          ]}
          files={fileTree ? listFiles(fileTree) : []}
          onOpenFile={handleFileClick}
          onClose={() => setPalette(false)}
        />
      )}
      {searchOpen && fileTree && (
        <GlobalSearch
          files={listFiles(fileTree)}
          getText={getText}
          onOpen={openAt}
          onClose={() => setSearchOpen(false)}
        />
      )}
      {diffOpen && activeFile && (
        <DiffViewer
          file={activeFile}
          files={listFiles(fileTree)}
          getText={getText}
          onClose={() => setDiffOpen(false)}
        />
      )}
      {snippetsOpen && (
        <SnippetPicker
          language={activeFile?.language}
          onPick={(s) => { setSnippetsOpen(false); setTimeout(() => insertSnippet(s), 0); }}
          onClose={() => setSnippetsOpen(false)}
        />
      )}
      {toast && <div className={`toast ${toast.type}`} role="status">{toast.message}</div>}
    </div>
  );
}

export default AppFallback;
