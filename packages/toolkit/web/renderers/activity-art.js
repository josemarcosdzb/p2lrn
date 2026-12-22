// Decorative artwork stays inside the Player. No external fonts or image requests.
const drawings = {
  quiz: [
    'M33 17h44a6 6 0 0 1 6 6v50a6 6 0 0 1-6 6H33a6 6 0 0 1-6-6V23a6 6 0 0 1 6-6Z',
    'M39 37l4 4 7-9m-11 20 4 4 7-9m6-10h15m-15 15h10m-26 14h17',
    'M69 64l23-23 8 8-23 23-11 3Z M87 46l8 8',
  ],
  game: [
    'M42 28h36c11 0 16 6 19 18l5 22c2 11-7 15-14 8L75 63H45L32 76c-7 7-16 3-14-8l5-22c3-12 8-18 19-18Z',
    'M35 46h16m-8-8v16M75 49h.5m7-8h.5',
    'M52 28v-5q0-7 7-7h4q7 0 7-7',
  ],
  cubes: [
    'M39 21 59 10 79 21v23L59 55 39 44Z M39 21l20 11 20-11M59 32v23',
    'M17 56 37 45 57 56v23L37 90 17 79Z M17 56l20 11 20-11M37 67v23',
    'M61 56 81 45 101 56v23L81 90 61 79Z M61 56l20 11 20-11M81 67v23',
  ],
};

export function activityArt(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'p2lrn-activity-art');
  svg.setAttribute('viewBox', '0 0 120 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const paths = [...drawings[kind], 'M12 19h10m-5-5v10M94 21h14m-7-7v14M9 85h6m-3-3v6'];
  paths.forEach((d, index) => {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', index === 0 || kind === 'cubes' ? '#ffffff12' : 'none');
    path.setAttribute('stroke', ['#eff6ff', '#85fbdf', '#b6d6ff', '#ffdb8d'][index]);
    path.setAttribute('stroke-width', kind === 'game' && index === 1 ? '5' : '2.7');
    svg.append(path);
  });
  return svg;
}
