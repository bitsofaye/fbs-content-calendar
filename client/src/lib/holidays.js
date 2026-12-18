import { isDayOff, OCCASIONS } from './occasions';

// Philippine holidays shown as an overlay on the calendar.
// Based on the usual regular / special non-working days. Movable dates marked (tentative) depend on
// the official proclamation — update this list when Malacañang releases it.
export const PH_HOLIDAYS = {
  '2026-01-01': "New Year's Day",
  '2026-02-17': 'Chinese New Year',
  '2026-02-25': 'EDSA People Power Anniversary',
  '2026-03-20': "Eid'l Fitr (tentative)",
  '2026-04-02': 'Maundy Thursday',
  '2026-04-03': 'Good Friday',
  '2026-04-04': 'Black Saturday',
  '2026-04-09': 'Araw ng Kagitingan',
  '2026-05-01': 'Labor Day',
  '2026-05-27': "Eid'l Adha (tentative)",
  '2026-06-12': 'Independence Day',
  '2026-08-21': 'Ninoy Aquino Day',
  '2026-08-31': 'National Heroes Day',
  '2026-11-01': "All Saints' Day",
  '2026-11-02': "All Souls' Day",
  '2026-11-30': 'Bonifacio Day',
  '2026-12-08': 'Feast of the Immaculate Conception',
  '2026-12-24': 'Christmas Eve',
  '2026-12-25': 'Christmas Day',
  '2026-12-30': 'Rizal Day',
  '2026-12-31': 'Last Day of the Year',
  '2027-01-01': "New Year's Day",
};

// 2027 on: the day-off holidays from the Holidays & occasions list
for (const o of OCCASIONS) if (!o.end && isDayOff(o) && !PH_HOLIDAYS[o.start]) PH_HOLIDAYS[o.start] = o.name;
