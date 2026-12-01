const A = 'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"';

const ICONS = {
  'shape-box': `<path ${A} d="M12 2.8 21 7.5v9.4L12 21.7 3 16.9V7.5Z"/><path ${A} d="M3 7.5l9 4.7 9-4.7M12 12.2v9.5"/>`,
  'shape-cylinder': `<ellipse ${A} cx="12" cy="6.6" rx="7.2" ry="2.7"/><path ${A} d="M4.8 6.6v10.8c0 1.5 3.2 2.7 7.2 2.7s7.2-1.2 7.2-2.7V6.6"/>`,
  'shape-sphere': `<circle ${A} cx="12" cy="12" r="8.8"/><ellipse ${A} cx="12" cy="12" rx="8.8" ry="3.4" opacity=".65"/>`,
  'shape-cone': `<path ${A} d="M12 3.2 4.2 19.1M12 3.2l7.8 15.9"/><ellipse ${A} cx="12" cy="19.1" rx="7.8" ry="2.4"/>`,
  'shape-torus': `<ellipse ${A} cx="12" cy="12" rx="9" ry="5.6"/><ellipse ${A} cx="12" cy="12" rx="3.7" ry="1.9" opacity=".8"/>`,
  'shape-tube': `<ellipse ${A} cx="12" cy="6.6" rx="7.2" ry="2.7"/><ellipse ${A} cx="12" cy="6.6" rx="3.7" ry="1.4"/><path ${A} d="M4.8 6.6v10.8c0 1.5 3.2 2.7 7.2 2.7s7.2-1.2 7.2-2.7V6.6M8.3 6.6v10.4c0 .9 1.6 1.6 3.7 1.6s3.7-.7 3.7-1.6V6.6"/>`,
  'shape-wedge': `<path ${A} d="M4 20V7.5L20 20H4Z"/><path ${A} d="M8.5 20V4.6L20 15.2V20" opacity=".55"/>`,
  'shape-text': `<path ${A} d="M5.5 6.2V4h13v2.2M12 4v16M8.5 20h7"/>`,
  'shape-pyramid': `<path ${A} d="M12 3.2 4 19.2M12 3.2l8 16M4 19.2h16"/><path ${A} d="m4 19.2 8-4 8 4" opacity=".6"/>`,
  'shape-hemisphere': `<path ${A} d="M3.4 16a8.6 8.6 0 1 1 17.2 0"/><path ${A} d="M3.4 16h17.2"/><path ${A} d="M3.4 18.5h17.2" opacity=".5"/>`,
  'shape-capsule': `<rect ${A} x="6.5" y="3.5" width="11" height="17" rx="5.5"/><path ${A} d="M6.5 9.5h11M6.5 14.5h11" opacity=".45"/>`,
  'shape-prism': `<path ${A} d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4Z"/><path ${A} d="m4 7.4 8 4.6 8-4.6M12 12v9.2" opacity=".6"/>`,
  'shape-thread': `<path ${A} d="M9 3.5h6M9 20.5h6"/><path ${A} d="M10 3.5v17M14 3.5v17"/><path ${A} d="M9 7.5h6M9 11.5h6M9 15.5h6" opacity=".8"/>`,
  'shape-quickConnect': `<path ${A} d="M6 4v16M18 4v16M6 7h12M6 17h12M9 10l-2 2 2 2m6-4 2 2-2 2"/>`,
  'shape-bolt': `<path ${A} d="m8 3 8 0 4 4-4 4H8L4 7zM10 11v10m4-10v10M8 15h8M8 18h8"/>`,
  'shape-jar': `<path ${A} d="M8 4h8v3l2 2v10l-2 2H8l-2-2V9l2-2zM8 4h8M7 10h10"/>`,
  'shape-bracket': `<path ${A} d="M5 4v16h15M8 8v8h8"/>`,
  'shape-flexHinge': `<path ${A} d="M4 5h16v14H4zM7 8h4m2 0h4m-10 4h4m2 0h4m-10 4h4m2 0h4"/>`,
  'shape-ventilation': `<rect ${A} x="3.5" y="4.5" width="17" height="15" rx="1"/><circle ${A} cx="8" cy="9" r="1"/><circle ${A} cx="12" cy="9" r="1"/><circle ${A} cx="16" cy="9" r="1"/><circle ${A} cx="8" cy="15" r="1"/><circle ${A} cx="12" cy="15" r="1"/><circle ${A} cx="16" cy="15" r="1"/>`,
  'shape-cableGland': `<path ${A} d="M9 3h6v4h4v5h-3v9H8v-9H5V7h4zM8 12h8"/>`,
  'shape-washer': `<circle ${A} cx="12" cy="12" r="8.5"/><circle ${A} cx="12" cy="12" r="3.2"/>`,
  'shape-knob': `<path ${A} d="M7 5h10l3 4v8l-3 2H7l-3-2V9z"/><path ${A} d="M8 5v14m4-14v14m4-14v14"/>`,
  'shape-pipeClamp': `<path ${A} d="M18 6a8 8 0 1 0 0 12"/><path ${A} d="M18 6v4m0-4h-4m4 12v-4m0 4h-4"/>`,
  'shape-star': `<path ${A} d="m12 2.8 2.7 5.9 6.4.7-4.8 4.3 1.3 6.3-5.6-3.2-5.6 3.2 1.3-6.3-4.8-4.3 6.4-.7Z"/>`,
  'shape-roof': `<path ${A} d="M3.5 19.5V13L12 4l8.5 9v6.5z"/><path ${A} d="M3.5 13h17M12 4v15.5" opacity=".6"/>`,
  'shape-roundroof': `<path ${A} d="M3.5 18.5v-4a8.5 8.5 0 0 1 17 0v4z"/><path ${A} d="M3.5 14.5h17" opacity=".55"/>`,
  'shape-gear': `<circle ${A} cx="12" cy="12" r="7.5"/><circle ${A} cx="12" cy="12" r="2.4"/><path ${A} d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1m8.8 8.8 2.1 2.1m0-13-2.1 2.1m-8.8 8.8-2.1 2.1"/>`,
  'shape-spring': `<path ${A} d="M12 3v2l5 2-10 3 10 3-10 3 10 3-5 2v1"/>`,
  'shape-enclosure': `<path ${A} d="M4 7 12 3l8 4v11l-8 3-8-3z"/><path ${A} d="M4 7l8 4 8-4M12 11v10M7 5.5v-2m10 4v-2"/>`,
  'shape-sketch': `<path ${A} d="M4 18V6h12l4 4v8z"/><path ${A} d="M4 18l7-7 4 4 5-5"/>`,
  face: `<rect ${A} x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path ${A} fill="currentColor" opacity=".22" d="M8 8h8v8H8z"/><path ${A} d="M8 8h8v8H8z"/>`,
  bevel: `<path ${A} d="M4 20V9l5-5h11"/><path ${A} d="M4 9h5V4M4 20h16V4" opacity=".55"/><path ${A} d="M9 14h5v5" opacity=".8"/>`,
  move: `<path ${A} d="M12 3v18M3 12h18"/><path ${A} d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>`,
  rotate: `<path ${A} d="M20 12a8 8 0 1 1-2.35-5.65"/><path ${A} d="M20 4v5h-5"/>`,
  scale: `<path ${A} d="M4 9V4h5M20 15v5h-5M4 4l6.5 6.5M20 20l-6.5-6.5"/>`,
  undo: `<path ${A} d="M8.5 5 4 9.5 8.5 14"/><path ${A} d="M4.5 9.5h9a5.5 5.5 0 0 1 0 11H9"/>`,
  redo: `<path ${A} d="M15.5 5 20 9.5 15.5 14"/><path ${A} d="M19.5 9.5h-9a5.5 5.5 0 0 0 0 11H15"/>`,
  group: `<rect ${A} x="3.5" y="3.5" width="9" height="9" rx="1.5"/><rect ${A} x="11.5" y="11.5" width="9" height="9" rx="1.5" opacity=".72"/>`,
  ungroup: `<path ${A} d="M9 4H4v5M15 20h5v-5"/><rect ${A} x="4" y="12" width="7" height="7" rx="1.2" opacity=".65"/><rect ${A} x="13" y="5" width="7" height="7" rx="1.2" opacity=".65"/>`,
  hole: `<path ${A} stroke-dasharray="3 2.4" d="M4 4h16v16H4z"/><path ${A} opacity=".5" d="m5 15 10-10M9 19 19 9M13 19l6-6"/>`,
  duplicate: `<rect ${A} x="8.5" y="8.5" width="11.5" height="11.5" rx="1.6"/><path ${A} d="M15.5 8.5V4h-11v11h4.5" opacity=".7"/>`,
  trash: `<path ${A} d="M4.5 7h15M9 7V4.5h6V7M6.5 7l.8 12.2h9.4L17.5 7M10 10.5v6M14 10.5v6"/>`,
  import: `<path ${A} d="M12 3v11M8 10.5l4 4 4-4"/><path ${A} d="M4 16.5V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-2.5"/>`,
  export: `<path ${A} d="M12 14V3M8 6.5l4-4 4 4"/><path ${A} d="M4 16.5V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-2.5"/>`,
  save: `<path ${A} d="M5 3.5h11L20.5 8v12.5h-16z"/><path ${A} d="M8 3.5v6h8v-6M8 20.5v-6h8v6"/>`,
  open: `<path ${A} d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2.5h8A1.5 1.5 0 0 1 20.5 10v8A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z"/>`,
  check: `<path ${A} d="M12 2.8 19 6v6.1c0 4.1-2.9 6.9-7 9.1-4.1-2.2-7-5-7-9.1V6z"/><path ${A} d="m8.6 11.8 2.3 2.3 4.5-4.6"/>`,
  eye: `<path ${A} d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle ${A} cx="12" cy="12" r="3"/>`,
  'eye-off': `<path ${A} d="M4 4l16 16M9.9 6.2A9.6 9.6 0 0 1 12 5.8c6 0 9.5 6.2 9.5 6.2a17 17 0 0 1-3.2 4M6.3 8.1A16.9 16.9 0 0 0 2.5 12S6 18.2 12 18.2c1.3 0 2.5-.3 3.6-.8"/><path ${A} d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>`,
  fit: `<path ${A} d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>`,
  plus: `<path ${A} d="M12 5v14M5 12h14"/>`,
  minus: `<path ${A} d="M5 12h14"/>`,
  close: `<path ${A} d="M6 6l12 12M18 6 6 18"/>`,
  warning: `<path ${A} d="M12 3.5 21.5 20h-19z"/><path ${A} d="M12 9v5M12 17.2v.1"/>`,
  info: `<circle ${A} cx="12" cy="12" r="9"/><path ${A} d="M12 11v5.5M12 7.8v.1"/>`,
  lightbulb: `<path ${A} d="M9 17.5a6.5 6.5 0 1 1 6 0c-.7.4-1 1.1-1 1.9v.6H10v-.6c0-.8-.3-1.5-1-1.9Z"/><path ${A} d="M10 22h4"/>`,
  cursor: `<path ${A} d="m5 3 14 8.2-6.3 1.5L10 19z"/>`,
  settings: `<path ${A} d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle ${A} cx="16" cy="7" r="2.2"/><circle ${A} cx="8" cy="17" r="2.2"/>`,
  chevron: `<path ${A} d="m9 6 6 6-6 6"/>`,
  'chevron-down': `<path ${A} d="m6 9 6 6 6-6"/>`,
  cube: `<path ${A} d="M12 2.8 21 7.5v9.4L12 21.7 3 16.9V7.5Z"/><path ${A} d="M3 7.5l9 4.7 9-4.7M12 12.2v9.5"/>`,
  mesh: `<path ${A} d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path ${A} d="M4 8.5 12 13l8-4.5M12 13v7" opacity=".6"/>`,
  layers: `<path ${A} d="m12 3 9 5-9 5-9-5z"/><path ${A} d="m3 12 9 5 9-5M3 16l9 5 9-5" opacity=".6"/>`,
};

export function icon(name, size = 18, extra = '') {
  const body = ICONS[name] || ICONS.info;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ${extra} aria-hidden="true">${body}</svg>`;
}

export function shapeIcon(kind, size = 30) {
  return icon(`shape-${kind}`, size);
}

export function alignIcon(axis, mode) {
  const color = { x: '#e07676', y: '#75c98f', z: '#6f9fe8' }[axis];
  const vertical = axis === 'x' ? false : true;
  let bars;
  if (mode === 'min') {
    bars = vertical
      ? `<rect x="4" y="5" width="7" height="4" rx="1" fill="currentColor"/><rect x="4" y="12" width="12" height="4" rx="1" fill="currentColor" opacity=".55"/>`
      : `<rect x="5" y="4" width="4" height="7" rx="1" fill="currentColor"/><rect x="12" y="4" width="4" height="12" rx="1" fill="currentColor" opacity=".55"/>`;
  } else if (mode === 'max') {
    bars = vertical
      ? `<rect x="13" y="5" width="7" height="4" rx="1" fill="currentColor"/><rect x="8" y="12" width="12" height="4" rx="1" fill="currentColor" opacity=".55"/>`
      : `<rect x="15" y="4" width="4" height="7" rx="1" fill="currentColor"/><rect x="8" y="4" width="4" height="12" rx="1" fill="currentColor" opacity=".55"/>`;
  } else {
    bars = vertical
      ? `<rect x="7" y="5" width="10" height="4" rx="1" fill="currentColor"/><rect x="4" y="12" width="16" height="4" rx="1" fill="currentColor" opacity=".55"/>`
      : `<rect x="5" y="7" width="4" height="10" rx="1" fill="currentColor"/><rect x="12" y="4" width="4" height="16" rx="1" fill="currentColor" opacity=".55"/>`;
  }
  const guide = vertical ? `<path d="M2 7v10" stroke="${color}" stroke-width="1.2" opacity=".7"/>` : `<path d="M7 2h10" stroke="${color}" stroke-width="1.2" opacity=".7"/>`;
  return `<svg viewBox="0 0 24 24" width="17" height="17">${guide}${bars}</svg>`;
}
