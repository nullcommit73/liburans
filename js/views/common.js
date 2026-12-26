import { h } from '../util.js';
import {
  formatRange, formatDistance, legDistance, periodStatus, tripPeriod, wrappedWindow, formatDate, allPoints, routeState
} from '../model.js';
import { state, getFile } from '../store.js';

export function statusTag(period) {
  const status = periodStatus(period);
  return h('span', { class: `tag tag-${status.split(' ')[0]}` }, status);
}

export function tripRow(trip) {
  const period = tripPeriod(trip, state.periods);
  const last = trip.legs.pergi[trip.legs.pergi.length - 1];
  const km = legDistance(trip).total;
  return h('li', {},
    h('a', { class: 'log', href: `#/trip/${trip.id}` },
      h('span', { class: 'log-date' }, formatDate(trip.startDate, { day: 'numeric', month: 'short' })),
      h('span', { class: 'log-main' },
        h('strong', {}, trip.favorite ? '★ ' : '', trip.title),
        h('span', { class: 'muted' },
          [last && `ke ${last.label}`, km > 0 && formatDistance(km), `${allPoints(trip).length} titik`, period ? period.name : 'tanpa periode', routeState(trip) === 'manual' && 'garis manual', routeState(trip) === 'belum' && 'belum diconvert']
            .filter(Boolean).join(' · ')))));
}

export function tripList(trips, emptyText) {
  if (!trips.length) return h('p', { class: 'empty' }, emptyText);
  return h('ul', { class: 'logs' }, trips.map(tripRow));
}

export function wrappedCard(period) {
  const w = wrappedWindow(period);
  const title = `Wrapped: ${period.name}`;
  if (w.state === 'open') {
    return h('div', { class: 'wrapped-card open' },
      h('h2', {}, title),
      h('p', {}, `Sudah dibuka. Tersedia sampai ${formatDate(w.last)} (${w.daysLeft} hari lagi).`),
      h('a', { class: 'btn accent', href: `#/wrapped/${period.id}` }, 'Tonton Wrapped'));
  }
  if (w.state === 'locked') {
    return h('div', { class: 'wrapped-card' },
      h('h2', {}, title),
      h('p', {}, `Dibuka ${formatDate(w.opens)} pukul 00.00 WIB, ${w.daysToOpen} hari lagi.`));
  }
  return h('div', { class: 'wrapped-card' },
    h('h2', {}, title),
    h('p', {}, 'Wrapped udah tutup. Data trip tetap aman.'));
}

export function periodRange(period) {
  return formatRange(period.start, period.end);
}

// Loads a stored image into an <img>; object URLs are released with the view.
export function storedImage(id, alt, cleanups) {
  const img = h('img', { alt, loading: 'lazy' });
  getFile(id).then((blob) => {
    if (!blob) { img.alt = `${alt} (file ga ketemu)`; return; }
    const url = URL.createObjectURL(blob);
    cleanups.push(() => URL.revokeObjectURL(url));
    img.src = url;
  });
  return img;
}
