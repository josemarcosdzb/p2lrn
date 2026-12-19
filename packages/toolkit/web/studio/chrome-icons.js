// Decorative, local, dependency-free vectors. Keep the adjacent real label.
const ICONS=Object.freeze({
  book:'M4 5h5a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H4z M20 5h-5a3 3 0 0 0-3 3v12a3 3 0 0 1 3-3h5z',
  unit:'M3 7h7l2 2h9v10H3z M3 7V5h7l2 2h7',
  lesson:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6m-6 4h6',
  quiz:'M8 5H5v16h14V5h-3 M8 3h8v4H8z M8 13l2 2 4-4 M8 18h6',
  video:'M3 5h18v14H3z M10 9l5 3-5 3z',
  audio:'M4 9v6h4l5 4V5L8 9z M17 9a5 5 0 0 1 0 6 M19 6a9 9 0 0 1 0 12',
  image:'M3 4h18v16H3z M3 17l5-5 4 4 3-3 6 6 M16 9h.01',
  puzzle:'M4 4h6v3a2 2 0 0 0 4 0V4h6v6h-3a2 2 0 0 0 0 4h3v6h-6v-3a2 2 0 0 0-4 0v3H4v-6h3a2 2 0 0 0 0-4H4z',
  package:'M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10 M8 5l8 4',
  link:'M10 13l4-4 M9 15l-2 2a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0 M13 15a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-2 2',
  people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 7 M22 21v-2a4 4 0 0 0-3-4',
  plus:'M12 5v14 M5 12h14',
  save:'M5 3h12l3 3v15H4V3z M8 3v6h8V3 M8 21v-7h8v7',
  export:'M12 3v12 M8 11l4 4 4-4 M4 15v5h16v-5',
  edit:'M4 20l5-1L20 8l-4-4L5 15z M13 7l4 4',
  preview:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  outline:'M4 5h16v14H4z M9 5v14 M12 9h5m-5 4h5',
  expand:'M9 4H4v5 M15 4h5v5 M20 15v5h-5 M4 15v5h5',
  settings:'M5 4v16 M12 4v16 M19 4v16 M3 9h4 M10 15h4 M17 8h4',
  next:'M5 12h14 M13 6l6 6-6 6',
  prev:'M19 12H5 M11 6l-6 6 6 6',
  check:'M5 12l4 4L19 6',
  lock:'M6 10h12v10H6z M9 10V7a3 3 0 0 1 6 0v3',
});

export function chromeIcon(doc,key){
  const namespace='http://www.w3.org/2000/svg';
  const svg=doc.createElementNS(namespace,'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('width','18');
  svg.setAttribute('height','18');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  svg.setAttribute('class','p2lrn-chrome-icon');
  svg.setAttribute('fill','none');
  svg.setAttribute('stroke','currentColor');
  svg.setAttribute('stroke-width','1.75');
  svg.setAttribute('stroke-linecap','round');
  svg.setAttribute('stroke-linejoin','round');
  const path=doc.createElementNS(namespace,'path');
  path.setAttribute('d',Object.prototype.hasOwnProperty.call(ICONS,key)?ICONS[key]:ICONS.lesson);
  svg.append(path);
  return svg;
}
