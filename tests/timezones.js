// Exercise the installed time zone database with local and UTC dates on
// different sides of midnight, once at each solstice. No services are used.
import GLib from 'gi://GLib';
import { zoneTable, selection } from '../summit@local/travel.js';
import { validZone } from '../summit@local/config.js';
import { conditions } from '../summit@local/solar.js';
import { worldTime } from '../summit@local/widgets.js';
import { example } from '../summit@local/render.js';

if (!zoneTable().size) throw Error('Install tzdata for the time zone city tests.');
let cases = 0,
  fractional = 0,
  byDay = 0;
for (const [zone, city] of zoneTable()) {
  if (!validZone(zone)) throw Error(zone);
  const place = selection({ travel: 'timezone', city: null }, null, zone);
  if (place.city !== city || place.zone !== zone) throw Error('No city ' + zone);
  for (const month of [6, 12]) {
    const home = GLib.DateTime.new_utc(2026, month, 21, 23, 55, 0);
    const local = worldTime(home, zone).other;
    const origin = home.to_unix();
    if (local.get_day_of_month() !== home.get_day_of_month()) byDay++;
    const { weather } = example(1);
    const h = origin + 300;
    const forecast = Array.from({ length: 5 }, (_, i) => [h + 3600 * i, i * 25, 17 - i]);
    for (const twelve of [false, true]) {
      const report = conditions(
        local,
        city,
        { ...weather, city, time: origin, forecast },
        { twelve },
      );
      if (!Number.isFinite(report.elevation) || report.outlook.length !== 5 || !report.eventLabel)
        throw Error('Bad sky ' + zone);
      for (const [i, point] of report.outlook.entries()) {
        const t = local.add_seconds(300 + i * 3600);
        const expected = t.format(twelve ? (t.get_minute() ? '%I:%M %p' : '%I %p') : '%H:%M');
        if (point.label !== (twelve ? expected.replace(/^0/, '') : expected))
          throw Error('Bad local hour ' + zone + ' ' + point.label);
        if (t.get_minute()) fractional++;
      }
      cases++;
    }
  }
}
print(
  'Validated',
  zoneTable().size,
  'time zone cities at both solstices,',
  cases,
  'forecast scenarios,',
  fractional,
  'fractional-hour labels,',
  byDay,
  'date changes.',
);
