import GLib from 'gi://GLib';
import { conditions } from './summit@local/sky.js';
import { read } from './summit@local/scene.js';
const city = JSON.parse(read('summit@local/city.json'));
const today = GLib.DateTime.new_now_local();
const base = { city, time: today.to_unix(), temperature_2m: 20, wind_speed_10m: 14 };
function test(ok) {
  if (!ok) throw Error('check failed');
}
for (const [k, flag] of [
  [45, 'fog'],
  [63, 'rain'],
  [75, 'snow'],
  [95, 'storm'],
]) {
  test(conditions(today, city, { ...base, weather_code: k })[flag]);
}
test(!conditions(today.add_hours(2), city, base).label);
test(!conditions(today, city, null).label);
for (const month of [6, 12]) {
  const noon = GLib.DateTime.new_utc(2026, month, 15, 10, 0, 0);
  test(conditions(noon, city, null).height > 0.9);
  test(conditions(noon.add_hours(12), city, null).night === 1);
}
print('Solar, offline, stale data and precipitation checks passed.');
