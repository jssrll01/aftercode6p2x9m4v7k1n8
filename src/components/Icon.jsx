const paths = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  file: 'M14 3H6v18h12V7zM14 3v4h4',
  folder: 'M3 6h6l2 2h10v11H3z',
  newFile: 'M14 3H6v18h12V7zM12 11v6M9 14h6',
  newFolder: 'M3 6h6l2 2h10v11H3zM12 11v5M9.5 13.5h5',
  save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  type: 'M4 7V5h16v2M12 5v14M9 19h6',
  font: 'M7 20V4h10M7 12h7',
  tools: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4',
  more: 'M12 5v.01M12 12v.01M12 19v.01',
  caretDown: 'M6 9l6 6 6-6',
  caretUp: 'M6 15l6-6 6 6',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  zip: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  close: 'M6 6l12 12M18 6L6 18',
  chevron: 'M9 6l6 6-6 6',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
};

const Icon = ({ name, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);

export default Icon;
