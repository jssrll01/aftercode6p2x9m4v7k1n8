import { useState } from 'react';

const find = (node, path) => {
  if (node.path === path) return node;
  for (const child of node.children || []) {
    const hit = find(child, path);
    if (hit) return hit;
  }
  return null;
};

const Breadcrumbs = ({ path, projectName, tree, onOpen }) => {
  const [menu, setMenu] = useState(null);
  const parts = path.split('/');
  const crumbs = [
    { label: projectName || 'project', node: tree },
    ...parts.slice(0, -1).map((label, i) => ({ label, node: find(tree, parts.slice(0, i + 1).join('/')) })),
  ];

  const choose = (child) => {
    if (child.type === 'directory') setMenu({ crumb: menu.crumb, node: child });
    else {
      setMenu(null);
      onOpen(child);
    }
  };

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        {crumbs.map((c, i) => (
          <span key={i} className="crumb-wrap">
            {i > 0 && <span className="crumb-sep">/</span>}
            <button className="crumb" disabled={!c.node}
              onClick={() => setMenu(menu?.crumb === i ? null : { crumb: i, node: c.node })}>
              {c.label}
            </button>
          </span>
        ))}
        <span className="crumb-sep">/</span>
        <span className="crumb current">{parts.at(-1)}</span>
      </nav>
      {menu?.node && (
        <>
          <div className="crumb-scrim" onClick={() => setMenu(null)} />
          <div className="crumb-menu">
            {(menu.node.children || []).map((child) => (
              <button key={child.path} className="crumb-item" onClick={() => choose(child)}>
                {child.type === 'directory' ? `${child.name}/` : child.name}
              </button>
            ))}
            {!(menu.node.children || []).length && <div className="palette-empty">Empty folder</div>}
          </div>
        </>
      )}
    </>
  );
};

export default Breadcrumbs;
