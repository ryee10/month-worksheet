/*
 * Month Worksheet: pure logic (no DOM).
 * Time maths, formatting and the report model shared by the screen and the exports.
 * Works in the browser (window.MWCore) and in Node (module.exports) for testing.
 */
(function (root) {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function daysInMonth(year, month /* 1-12 */) {
    return new Date(year, month, 0).getDate();
  }

  function monthKey(year, month) { return year + '-' + pad2(month); }

  /** Turn what was typed ("433", "0433", "4:33", "04:33", "16") into "HH:MM", or null if invalid. */
  function normalizeTime(raw) {
    if (raw == null) return null;
    var s = String(raw).trim();
    if (!s) return null;
    var h, m;
    var parts = s.match(/^(\d{1,2})[:.](\d{1,2})$/);
    if (parts) {
      h = +parts[1]; m = +parts[2];
      if (parts[2].length === 1) m = m * 10; // "4:3" -> 04:30
    } else {
      var d = s.replace(/\D/g, '');
      if (d.length !== s.length) return null;
      if (d.length <= 2) { h = +d; m = 0; }
      else if (d.length === 3) { h = +d.slice(0, 1); m = +d.slice(1); }
      else if (d.length === 4) { h = +d.slice(0, 2); m = +d.slice(2); }
      else return null;
    }
    if (!(h >= 0 && h <= 23 && m >= 0 && m <= 59)) return null;
    return pad2(h) + ':' + pad2(m);
  }

  function toMinutes(hhmm) {
    var p = hhmm.split(':');
    return (+p[0]) * 60 + (+p[1]);
  }

  /** Minutes worked between two "HH:MM" times. Same rule as the spreadsheet: an end time before the start means the next day. */
  function shiftMinutes(start, end) {
    var s = normalizeTime(start), e = normalizeTime(end);
    if (!s || !e) return null;
    return ((toMinutes(e) - toMinutes(s)) % 1440 + 1440) % 1440;
  }

  function endsNextDay(start, end) {
    var s = normalizeTime(start), e = normalizeTime(end);
    return !!(s && e && toMinutes(e) < toMinutes(s));
  }

  /** "19 hours and 22 mins" (the spreadsheet's format). */
  function fmtLong(mins) {
    mins = Math.round(mins);
    return Math.floor(mins / 60) + ' hours and ' + pad2(mins % 60) + ' mins';
  }

  /** "19 h 22 min" (compact, for the screen). */
  function fmtShort(mins) {
    mins = Math.round(mins);
    var h = Math.floor(mins / 60), m = mins % 60;
    if (h && m) return h + ' h ' + m + ' min';
    if (h || !m) return h + ' h';
    return m + ' min';
  }

  /** "08:00" */
  function fmtClock(mins) {
    mins = Math.round(mins);
    return pad2(Math.floor(mins / 60)) + ':' + pad2(mins % 60);
  }

  /** 8 -> "8", 7.5 -> "7.5" */
  function fmtNum(n) {
    return String(Math.round(n * 100) / 100);
  }

  /** Hours (number) for a leave day, falling back to the default. */
  function leaveHoursOf(entry, settings) {
    var h = entry && entry.hours != null && entry.hours !== '' ? +entry.hours : NaN;
    if (!(h >= 0 && h <= 24)) h = +(settings && settings.leaveHours) || 8;
    return h;
  }

  /** Minutes counted for one day entry. */
  function entryMinutes(entry, settings) {
    if (!entry) return 0;
    if (entry.status === 'work') return shiftMinutes(entry.start, entry.end) || 0;
    if (entry.status === 'leave') return Math.round(leaveHoursOf(entry, settings) * 60);
    return 0;
  }

  /** Sums for one month. */
  function totals(days, year, month, settings) {
    var n = daysInMonth(year, month);
    var work = 0, leave = 0, leaveDays = 0, workDays = 0, offDays = 0, filled = 0;
    for (var d = 1; d <= n; d++) {
      var e = days[d];
      if (!e) continue;
      filled++;
      if (e.status === 'work') { work += shiftMinutes(e.start, e.end) || 0; workDays++; }
      else if (e.status === 'leave') { leave += Math.round(leaveHoursOf(e, settings) * 60); leaveDays++; }
      else if (e.status === 'off') { offDays++; }
    }
    return { work: work, leave: leave, grand: work + leave, leaveDays: leaveDays, workDays: workDays, offDays: offDays, filled: filled, daysInMonth: n };
  }

  /**
   * Everything the PDF / Word export needs, laid out like the spreadsheet template.
   * rows[].kind: 'work' | 'off' | 'leave' | 'empty'
   */
  function buildReport(days, year, month, settings) {
    settings = settings || {};
    var n = daysInMonth(year, month);
    var monthName = MONTHS[month - 1];
    var rows = [];
    var leaves = [];
    for (var d = 1; d <= n; d++) {
      var e = days[d];
      if (!e) { rows.push({ lp: d, line: '', shift: '', total: '', comment: '', kind: 'empty' }); continue; }
      if (e.status === 'work') {
        var s = normalizeTime(e.start), en = normalizeTime(e.end);
        var mins = shiftMinutes(s, en);
        rows.push({
          lp: d,
          line: e.line || '',
          shift: s && en ? s + '-' + en : '',
          total: mins == null ? '' : fmtLong(mins),
          comment: e.comment || '',
          kind: 'work'
        });
      } else if (e.status === 'leave') {
        var lh = leaveHoursOf(e, settings);
        rows.push({ lp: d, line: 'OFF', shift: '-', total: '', comment: e.comment || 'LEAVE', kind: 'leave' });
        leaves.push({
          date: monthName + ' ' + d,
          type: 'Leave',
          hours: fmtClock(lh * 60),
          notes: fmtNum(lh) + ' Hr'
        });
      } else {
        rows.push({ lp: d, line: 'OFF', shift: '-', total: '', comment: e.comment || 'OFF', kind: 'off' });
      }
    }
    var t = totals(days, year, month, settings);
    return {
      title: 'Month Worksheet',
      name: (settings.name || '').trim(),
      dateLabel: monthName + ' 1-' + n + ', ' + year,
      monthName: monthName,
      monthUpper: monthName.toUpperCase(),
      year: year,
      month: month,
      rows: rows,
      totalWork: fmtLong(t.work),
      leaves: leaves,
      leaveDaysLabel: t.leaveDays + (t.leaveDays === 1 ? ' Day' : ' Days'),
      leaveHoursLabel: fmtNum(t.leave / 60) + ' hours',
      grandTotal: fmtLong(t.grand),
      totals: t
    };
  }

  function fileBaseName(report) {
    var who = report.name ? report.name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') + '_' : '';
    return 'Month_Worksheet_' + who + report.monthName + '_' + report.year;
  }

  var api = {
    MONTHS: MONTHS,
    WEEKDAYS: WEEKDAYS,
    WEEKDAYS_LONG: WEEKDAYS_LONG,
    pad2: pad2,
    daysInMonth: daysInMonth,
    monthKey: monthKey,
    normalizeTime: normalizeTime,
    shiftMinutes: shiftMinutes,
    endsNextDay: endsNextDay,
    fmtLong: fmtLong,
    fmtShort: fmtShort,
    fmtClock: fmtClock,
    fmtNum: fmtNum,
    leaveHoursOf: leaveHoursOf,
    entryMinutes: entryMinutes,
    totals: totals,
    buildReport: buildReport,
    fileBaseName: fileBaseName
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MWCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
