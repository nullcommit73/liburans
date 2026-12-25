// Hash router, so a refresh on GitHub Pages never returns 404.
import { h, fill } from './util.js';
import { init } from './store.js';
import { homeView } from './views/home.js';
import { periodView, periodFormView } from './views/period.js';
import { tripFormView } from './views/trip-form.js';
import { tripView } from './views/trip-detail.js';
import { exploreView } from './views/explore.js';
import { dataView } from './views/data.js';
import { wrappedView } from './wrapped.js';

const routes = [
  [/^\/$/, homeView, 'Beranda'],
  [/^\/periode-baru$/, periodFormView, 'Periode baru'],
  [/^\/periode\/([\w-]+)$/, periodView, 'Periode'],
  [/^\/periode\/([\w-]+)\/edit$/, periodFormView, 'Ubah periode'],
  [/^\/trip-baru$/, tripFormView, 'Catat perjalanan'],
  [/^\/trip\/([\w-]+)$/, tripView, 'Perjalanan'],
  [/^\/trip\/([\w-]+)\/edit$/, tripFormView, 'Ubah perjalanan'],
  [/^\/kalender$/, exploreView, 'Kalender'],
  [/^\/data$/, dataView, 'Data'],
  [/^\/wrapped\/([\w-]+)$/, wrappedView, 'Rekap']
];

const main = document.getElementById('main');
let cleanups = [];
let started = false;

function render() {
  cleanups.forEach((f) => f());
  cleanups = [];
  const [path, search = ''] = (location.hash.slice(1) || '/').split('?');
  const found = routes.find(([re]) => re.test(path));
  fill(main);
  window.scrollTo(0, 0);
  for (const link of document.querySelectorAll('nav a')) {
    const active = link.getAttribute('href') === `#${path}`;
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (!found) {
    document.title = 'Halaman tidak ada · liburans';
    main.append(h('h1', {}, 'Halaman tidak ada'), h('a', { class: 'btn', href: '#/' }, 'Ke beranda'));
    return;
  }
  const [re, view, title] = found;
  document.title = `${title} · liburans`;
  view(main, path.match(re).slice(1), cleanups, new URLSearchParams(search));
  // Move focus on navigation only, so the first Tab on load still reaches the skip link.
  if (started && view !== wrappedView) main.focus({ preventScroll: true });
  started = true;
}

/* ---------- theme ---------- */

const themeButton = document.getElementById('theme');
const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const theme = localStorage.getItem('liburans-theme') || (dark.matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  themeButton.textContent = theme === 'dark' ? 'Mode terang' : 'Mode gelap';
}
themeButton.addEventListener('click', () => {
  localStorage.setItem('liburans-theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  applyTheme();
});
dark.addEventListener('change', applyTheme);
applyTheme();

// The skip link must not change the route.
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });

init().then(() => {
  window.addEventListener('hashchange', render);
  render();
}).catch((err) => {
  console.error(err);
  fill(main, h('h1', {}, 'Penyimpanan tidak bisa dibuka'), h('p', {}, 'Browser ini menolak penyimpanan lokal. Coba di luar mode privat, lalu muat ulang.'));
});
