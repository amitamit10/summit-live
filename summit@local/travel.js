import GLib from 'gi://GLib';
import { validCity, validZone } from './config.js';
import { read } from './telemetry.js';

// tzdata stores a representative point for each zone, in compact ISO 6709
// degrees, minutes and optional seconds. There is no network lookup here.
function angle(value, digits) {
  const degrees = Number(value.slice(1, digits + 1));
  const minutes = Number(value.slice(digits + 1, digits + 3));
  const seconds = Number(value.slice(digits + 3));
  if (minutes >= 60 || seconds >= 60) return NaN;
  const number = degrees + minutes / 60 + seconds / 3600;
  return ((value[0] === '-' ? -1 : 1) * Math.round(number * 1000)) / 1000;
}
export function zoneCities(table) {
  const entries = new Map();
  for (const line of table.split('\n')) {
    if (line.startsWith('#')) continue;
    const [, coords, zone] = line.split('\t');
    const fields = /^([+-]\d{4}(?:\d\d)?)([+-]\d{5}(?:\d\d)?)$/.exec(coords);
    if (!fields || !zone) continue;
    const city = {
      name: zone.split('/').at(-1).replaceAll('_', ' '),
      lat: angle(fields[1], 2),
      lon: angle(fields[2], 3),
    };
    if (validCity(city)) entries.set(zone, city);
  }
  return entries;
}
let zones;
export function zoneTable() {
  zones ??= zoneCities(
    read('/usr/share/zoneinfo/zone.tab') || read('/usr/share/zoneinfo/zone1970.tab'),
  );
  return zones;
}
export function isFix(data) {
  return validCity(data) && validZone(data.zone);
}
export function sameCity(a, b) {
  return !!a && !!b && a.name === b.name && a.lat === b.lat && a.lon === b.lon;
}

// Neither automatic mode writes to the user's saved city or the system clock.
export function selection(options, fix, systemZone) {
  if (options.travel === 'network' && isFix(fix)) {
    const { name, lat, lon, zone } = fix;
    return { city: { name, lat, lon }, zone, source: 'network' };
  }
  if (options.travel === 'timezone') {
    const city = zoneTable().get(systemZone);
    if (city) return { city, zone: systemZone, source: 'timezone' };
  }
  return { city: options.city, zone: systemZone, source: 'manual' };
}
