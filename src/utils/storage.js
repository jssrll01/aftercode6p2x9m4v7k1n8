import { getFileExtension, getLanguageFromExtension } from './fallbackFileSystem';

const KEY = 'aftercode-project';
export const SIZE_LIMIT = 3 * 1024 * 1024;

export const readSaved = () => {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(data?.tree?.children) ? data : null;
  } catch {
    return null;
  }
};

export const writeSaved = (data) => {
  try {
    if (data) localStorage.setItem(KEY, JSON.stringify(data));
    else localStorage.removeItem(KEY);
    return Boolean(data);
  } catch {
    return false;
  }
};

export const textOf = (node) =>
  node.base64
    ? new TextDecoder().decode(Uint8Array.from(atob(node.base64), (c) => c.charCodeAt(0)))
    : node.content || '';

// Uploaded File objects cannot be saved, so copy their contents into the tree.
export const makeStorable = async (node) => {
  if (node.type === 'directory') {
    return { ...node, children: await Promise.all(node.children.map(makeStorable)) };
  }
  const { name, type, path, file } = node;
  const base = { name, type, path, isVirtual: true };
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    if (bytes.includes(0)) throw new Error('binary');
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    return { ...base, content: decoder.decode(bytes) };
  } catch {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    }
    return { ...base, base64: btoa(binary) };
  }
};

export const restoreTabs = (saved) => {
  if (!saved) return [];
  const nodes = new Map();
  const walk = (node) => {
    if (node.type === 'file') nodes.set(node.path, node);
    else node.children.forEach(walk);
  };
  walk(saved.tree);
  const edits = new Map(saved.edits);
  return saved.open.filter((path) => nodes.has(path)).map((path) => {
    const node = nodes.get(path);
    const originalContent = textOf(node);
    const content = edits.get(path) ?? originalContent;
    return {
      ...node,
      content,
      originalContent,
      modified: content !== originalContent,
      language: getLanguageFromExtension(getFileExtension(node.name)),
    };
  });
};
