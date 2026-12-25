// Calendar with filters and sorting.
import { h, fill, field } from '../util.js';
import { addDays, todayJakarta, formatDate, tripsOfPeriod, allPoints, byDate } from '../model.js';
import { state } from '../store.js';
import { tripList } from './common.js';

const filters = { month: '', day: '', period: '', text: '', order: 'baru' };

const coversDay = (t, d) => t.startDate <= d && d <= (t.endDate || t.startDate);

export function exploreView(root) {
  if (!filters.month) filters.month = todayJakarta().slice(0, 7);
  const calendar = h('div', { class: 'calendar' });
  const listBox = h('div');
  const heading = h('h2');

  function filtered() {
    let trips = [...state.trips];
    if (filters.period) {
      const period = state.periods.find((p) => p.id === filters.period);
      trips = period ? tripsOfPeriod(period, trips) : trips;
    }
    const q = filters.text.trim().toLowerCase();
    if (q) {
      trips = trips.filter((t) => [t.title, t.transport, ...allPoints(t).flatMap((p) => [p.label, p.admin?.kota, p.admin?.provinsi])]
        .some((s) => s && s.toLowerCase().includes(q)));
    }
    trips.sort(byDate);
    return filters.order === 'baru' ? trips.reverse() : trips;
  }

  function shiftMonth(step) {
    const [y, m] = filters.month.split('-').map(Number);
    filters.month = new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
    filters.day = '';
    render();
  }

  function render() {
    const trips = filtered();
    const first = `${filters.month}-01`;
    const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
    const days = [];
    for (let d = first; d.startsWith(filters.month); d = addDays(d, 1)) days.push(d);

    fill(calendar,
      h('div', { class: 'row between' },
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => shiftMonth(-1) }, '← Sebelumnya'),
        h('h2', { 'aria-live': 'polite' }, formatDate(first, { month: 'long', year: 'numeric' })),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => shiftMonth(1) }, 'Berikutnya →')),
      h('div', { class: 'days' },
        ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((n) => h('span', { class: 'dow' }, n)),
        Array.from({ length: offset }, () => h('span')),
        days.map((d) => {
          const count = trips.filter((t) => coversDay(t, d)).length;
          return h('button', {
            type: 'button',
            class: ['day', count && 'has', d === todayJakarta() && 'today'].filter(Boolean).join(' '),
            'aria-pressed': String(filters.day === d),
            'aria-label': `${formatDate(d)}, ${count} perjalanan`,
            onclick: () => { filters.day = filters.day === d ? '' : d; render(); }
          }, String(Number(d.slice(8))), count > 0 && h('small', {}, count));
        })));

    const shown = filters.day ? trips.filter((t) => coversDay(t, filters.day)) : trips;
    heading.textContent = filters.day ? formatDate(filters.day) : `${shown.length} perjalanan`;
    fill(listBox, tripList(shown, state.trips.length ? 'Tidak ada yang cocok dengan filter.' : 'Belum ada perjalanan.'));
  }

  const set = (key) => (e) => { filters[key] = e.target.value; render(); };
  root.append(
    h('h1', {}, 'Kalender'),
    h('div', { class: 'filters' },
      field('Periode', h('select', { value: state.periods.some((p) => p.id === filters.period) ? filters.period : '', onchange: set('period') },
        h('option', { value: '' }, 'Semua'), state.periods.map((p) => h('option', { value: p.id }, p.name))), { id: 'f-period' }),
      field('Lokasi atau judul', h('input', { type: 'search', value: filters.text, oninput: set('text') }), { id: 'f-text' }),
      field('Urutan', h('select', { value: filters.order, onchange: set('order') },
        h('option', { value: 'baru' }, 'Terbaru'), h('option', { value: 'lama' }, 'Terlama')), { id: 'f-order' })),
    calendar,
    h('section', {}, heading, listBox));
  render();
}
