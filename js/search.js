// Place search and place names from Photon (OpenStreetMap data).
export const PHOTON = 'https://photon.komoot.io';
const BBOX = '94.9,-11.2,141.1,6.3';

const KINDS = {
  'railway:station': 'Stasiun', 'railway:halt': 'Halte kereta', 'railway:stop': 'Stasiun', 'public_transport:station': 'Stasiun',
  'amenity:place_of_worship': 'Tempat ibadah', 'amenity:school': 'Sekolah', 'amenity:university': 'Kampus', 'amenity:restaurant': 'Tempat makan',
  'amenity:cafe': 'Kafe', 'amenity:fuel': 'SPBU', 'amenity:bus_station': 'Terminal', 'amenity:hospital': 'Rumah sakit',
  'highway:bus_stop': 'Halte', 'highway:rest_area': 'Rest area', 'aeroway:aerodrome': 'Bandara', 'leisure:park': 'Taman',
  'tourism:museum': 'Museum', 'tourism:attraction': 'Wisata', 'tourism:hotel': 'Hotel', 'tourism:theme_park': 'Taman hiburan',
  'natural:beach': 'Pantai', 'natural:peak': 'Gunung', 'shop:mall': 'Mall', 'boundary:administrative': 'Wilayah'
};
const GROUPS = { historic: 'Cagar budaya / bersejarah', place: 'Kota / daerah', shop: 'Toko', highway: 'Jalan', tourism: 'Wisata', natural: 'Alam', leisure: 'Rekreasi' };

export const kindOf = (p) => KINDS[`${p.osm_key}:${p.osm_value}`] || GROUPS[p.osm_key] || 'Tempat';

const adminOf = (p) => ({
  // Photon puts the city in "city", a regency in "county".
  kota: (p.county && /^kab/i.test(p.county) ? p.county : p.city) || p.county || '',
  provinsi: p.state || ''
});

export function toPlace(feature) {
  const p = feature.properties || {};
  const [lng, lat] = feature.geometry?.coordinates || [];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const label = p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || p.district || p.city || 'Titik';
  return {
    label, lat, lng, kind: kindOf(p), admin: adminOf(p),
    detail: [...new Set([p.street, p.district, p.city, p.county, p.state].filter((x) => x && x !== label))].join(', ')
  };
}

async function ask(path, params, signal) {
  let res;
  try {
    res = await fetch(`${PHOTON}${path}?${new URLSearchParams(params)}`, { signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error('Ga bisa nyambung ke pencarian. Cek internet.');
  }
  if (!res.ok) throw new Error(res.status === 429 ? 'Pencarian lagi dibatasi. Tunggu sebentar.' : 'Layanan pencarian lagi bermasalah.');
  return ((await res.json()).features || []).map(toPlace).filter(Boolean);
}

export function searchPlaces(query, near, signal) {
  const params = { q: query, limit: '8', bbox: BBOX };
  if (near) { params.lat = near.lat.toFixed(3); params.lon = near.lng.toFixed(3); }
  return ask('/api/', params, signal);
}

export async function reverseLookup(lat, lng) {
  return (await ask('/reverse', { lat: lat.toFixed(5), lon: lng.toFixed(5) }))[0] || null;
}
