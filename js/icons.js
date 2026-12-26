// Own icon set, drawn on a 24x24 grid. Built with DOM calls, so no markup is parsed.
const NS = 'http://www.w3.org/2000/svg';
const PATHS = {
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  star: 'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.500l6.300-.8z',
  data: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  filter: 'M4 5h16l-6 7v6l-4 2v-8z',
  help: 'M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 18h.01',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
  moon: 'M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6',
  car: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v3M17 16v3M7.500 14h.01M16.500 14h.01',
  motor: 'M5.500 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18.500 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM5.500 17l4-7h5l4 7M14.500 10L13 6h3M9.500 10H7',
  train: 'M7 3h10a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 11h14M8.500 14.500h.01M15.500 14.500h.01M9 18l-2 3M15 18l2 3',
  walk: 'M13 3.500a1.500 1.500 0 1 0 .01 0M12 8l-2 6 3 3v5M10 14l-2 7M12 8l3 4h3M12 8l-4 2v3',
  bike: 'M6 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM18 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM6 17l4-7h6l2 7M10 10l3 7h-7M14 6h3l-1 4',
  plane: 'M12 3c1 0 1.500 1 1.500 3v3l7.500 5v2l-7.500-2v4l2 1.500v1.500L12 20l-3.500 1v-1.500l2-1.500v-4L3 16v-2l7.500-5V6c0-2 .5-3 1.500-3z',
  ship: 'M3 15h18l-2.500 5h-13zM6 15V9h12v6M9 9V5h6v4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6',
  check: 'M4 12l5 5L20 6',
  close: 'M6 6l12 12M18 6L6 18',
  route: 'M6 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM9 19h7a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h7',
  back: 'M15 5l-7 7 7 7',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  home: 'M3 11l9-8 9 8M6 9v11h12V9',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  share: 'M12 3v12M8 7l4-4 4 4M5 13v8h14v-8',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12',
  mute: 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4'
};

export function icon(name, className = 'ico') {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name] || PATHS.map);
  svg.append(path);
  return svg;
}
