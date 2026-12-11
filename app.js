/* Month Worksheet: screen logic. Data is kept on the phone in localStorage. */
(function () {
  'use strict';

  var Core = window.MWCore;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- Storage ---------------- */

  var PREFIX = 'mw.month.';
  var store = {
    get: function (key, fallback) {
      try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    }
  };

  var settings = Object.assign({ name: '', leaveHours: 8 }, store.get('mw.settings', {}));
  function saveSettings() { store.set('mw.settings', settings); }

  function loadDays(y, m) { return store.get(PREFIX + Core.monthKey(y, m), {}); }
  function saveDays(y, m, days) {
    var key = PREFIX + Core.monthKey(y, m);
    if (Object.keys(days).length) return store.set(key, days);
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
    return true;
  }

  var persistAsked = false;
  function askPersistentStorage() {
    if (persistAsked) return;
    persistAsked = true;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
  }

  /** Most recently used Line (Duty) values and shifts, newest first. */
  function recentValues() {
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(PREFIX) === 0) keys.push(k);
      }
    } catch (e) { /* ignore */ }
    keys.sort().reverse();
    var lines = [], shifts = [];
    keys.forEach(function (k) {
      var days = store.get(k, {});
      Object.keys(days).map(Number).sort(function (a, b) { return b - a; }).forEach(function (d) {
        var e = days[d];
        if (!e || e.status !== 'work') return;
        if (e.line && lines.indexOf(e.line) < 0) lines.push(e.line);
        var s = Core.normalizeTime(e.start), en = Core.normalizeTime(e.end);
        if (s && en) { var sh = s + '-' + en; if (shifts.indexOf(sh) < 0) shifts.push(sh); }
      });
    });
    return { lines: lines.slice(0, 4), shifts: shifts.slice(0, 4) };
  }

  /* ---------------- State ---------------- */

  var now = new Date();
  var view = { y: now.getFullYear(), m: now.getMonth() + 1 };
  var days = loadDays(view.y, view.m);

  function today() {
    var d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
  }
  function isCurrentMonth() { var t = today(); return t.y === view.y && t.m === view.m; }

  /* ---------------- Toast ---------------- */

  var toastTimer;
  function toast(msg, bad) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast' + (bad ? ' bad' : ''); }, bad ? 4500 : 2600);
  }

  /* ---------------- Main screen ---------------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function renderHeader() {
    $('monthLabel').textContent = Core.MONTHS[view.m - 1] + ' ' + view.y;
    $('nameBtn').textContent = settings.name ? 'Name: ' + settings.name : 'Tap to add your name';
    $('nameCard').hidden = !!settings.name;

    var fill = $('fillToday');
    if (isCurrentMonth()) {
      var t = today();
      var dt = new Date(t.y, t.m - 1, t.d);
      $('fillTodayLabel').textContent = days[t.d] ? 'Change today' : 'Fill in today';
      $('fillTodaySub').textContent = Core.WEEKDAYS_LONG[dt.getDay()] + ', ' + t.d + ' ' + Core.MONTHS[t.m - 1];
    } else {
      $('fillTodayLabel').textContent = 'Go back to this month';
      var c = today();
      $('fillTodaySub').textContent = Core.MONTHS[c.m - 1] + ' ' + c.y;
    }
    fill.hidden = false;
  }

  function renderTotals() {
    var t = Core.totals(days, view.y, view.m, settings);
    $('totWork').textContent = Core.fmtShort(t.work);
    $('totLeave').textContent = t.leaveDays + (t.leaveDays === 1 ? ' day' : ' days') + (t.leaveDays ? ' · ' + Core.fmtShort(t.leave) : '');
    $('totGrand').textContent = Core.fmtShort(t.grand);
    $('exportNote').textContent = t.filled + ' of ' + t.daysInMonth + ' days filled in for ' + Core.MONTHS[view.m - 1] + '.';
  }

  function renderList() {
    var list = $('dayList');
    list.textContent = '';
    var n = Core.daysInMonth(view.y, view.m);
    var t = today();
    for (var d = 1; d <= n; d++) {
      var e = days[d];
      var dt = new Date(view.y, view.m - 1, d);
      var isToday = t.y === view.y && t.m === view.m && t.d === d;

      var btn = el('button', 'day');
      btn.type = 'button';
      btn.dataset.day = d;

      var num = el('span', 'day-num');
      num.appendChild(el('b', null, d));
      num.appendChild(el('small', null, isToday ? 'Today' : Core.WEEKDAYS[dt.getDay()]));

      var main = el('span', 'day-main');
      var hrs = el('span', 'day-hrs', '');

      if (!e) {
        btn.classList.add('empty');
        main.appendChild(el('span', 'l1', 'Tap to fill in'));
      } else if (e.status === 'work') {
        var l1 = el('span', 'l1', e.line || 'Work');
        main.appendChild(l1);
        if (e.comment) l1.appendChild(el('span', 'tag', e.comment));
        var s = Core.normalizeTime(e.start), en = Core.normalizeTime(e.end);
        main.appendChild(el('div', 'l2', s && en ? s + ' – ' + en : 'Times missing'));
        var mins = Core.shiftMinutes(s, en);
        hrs.textContent = mins == null ? '' : Core.fmtShort(mins);
      } else if (e.status === 'leave') {
        btn.classList.add('leave');
        main.appendChild(el('span', 'l1', 'Leave'));
        main.appendChild(el('div', 'l2', Core.fmtNum(Core.leaveHoursOf(e, settings)) + ' h' + (e.comment ? ' · ' + e.comment : '')));
        hrs.textContent = Core.fmtShort(Core.entryMinutes(e, settings));
      } else {
        btn.classList.add('off');
        main.appendChild(el('span', 'l1', 'Day OFF'));
        if (e.comment && e.comment !== 'OFF') main.appendChild(el('div', 'l2', e.comment));
      }
      if (isToday) btn.classList.add('today');

      btn.appendChild(num);
      btn.appendChild(main);
      btn.appendChild(hrs);
      var li = el('li');
      li.appendChild(btn);
      list.appendChild(li);
    }
  }

  function renderAll() {
    renderHeader();
    renderTotals();
    renderList();
  }

  function changeMonth(delta) {
    var m = view.m + delta, y = view.y;
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    view.y = y; view.m = m;
    days = loadDays(y, m);
    renderAll();
    window.scrollTo(0, 0);
  }

  function flashDay(d) {
    var b = document.querySelector('.day[data-day="' + d + '"]');
    if (!b) return;
    b.scrollIntoView({ block: 'center', behavior: 'smooth' });
    b.classList.remove('flash');
    void b.offsetWidth;
    b.classList.add('flash');
  }

  /* ---------------- Editor ---------------- */

  var editor = $('editor');
  var form = $('editForm');
  var fLine = $('fLine'), fStart = $('fStart'), fEnd = $('fEnd'), fComment = $('fComment'), fLeave = $('fLeaveHours');
  var editDay = null;
  var status = 'work';

  function setStatus(s) {
    status = s;
    Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (b) {
      b.setAttribute('aria-checked', b.dataset.status === s ? 'true' : 'false');
    });
    $('workFields').hidden = s !== 'work';
    $('leaveFields').hidden = s !== 'leave';
    renderCommentChips();
    $('edErr').textContent = '';
  }

  function chip(label, onTap) {
    var b = el('button', 'chip', label);
    b.type = 'button';
    b.addEventListener('click', onTap);
    return b;
  }

  function renderChips() {
    var r = recentValues();
    var lc = $('lineChips'); lc.textContent = '';
    r.lines.forEach(function (v) {
      lc.appendChild(chip(v, function () { fLine.value = v; fLine.classList.remove('invalid'); if (!fStart.value) fStart.focus(); }));
    });
    var sc = $('shiftChips'); sc.textContent = '';
    r.shifts.forEach(function (v) {
      var p = v.split('-');
      sc.appendChild(chip(p[0] + ' – ' + p[1], function () {
        fStart.value = p[0]; fEnd.value = p[1];
        fStart.classList.remove('invalid'); fEnd.classList.remove('invalid');
        updateHours();
      }));
    });
  }

  function renderCommentChips() {
    var cc = $('commentChips'); cc.textContent = '';
    var opts = status === 'work' ? ['FULL'] : [];
    opts.forEach(function (v) {
      cc.appendChild(chip(v, function () { fComment.value = v; }));
    });
  }

  function updateHours() {
    var out = $('hoursOut');
    var s = Core.normalizeTime(fStart.value), e = Core.normalizeTime(fEnd.value);
    var mins = s && e ? Core.shiftMinutes(s, e) : null;
    out.textContent = '';
    if (mins == null) {
      out.appendChild(document.createTextNode('Total: —'));
      out.appendChild(el('small', null, 'Type the start and end time'));
      return;
    }
    out.appendChild(document.createTextNode('Total: ' + Core.fmtShort(mins)));
    if (Core.endsNextDay(s, e)) out.appendChild(el('small', null, 'Ends after midnight (next day)'));
  }

  /* Typing "0433" shows "04:33". */
  function onTimeInput(ev) {
    var input = ev.target;
    var digits = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = digits.length > 2 ? digits.slice(0, 2) + ':' + digits.slice(2) : digits;
    input.classList.remove('invalid');
    updateHours();
    if (digits.length === 4) {
      if (!Core.normalizeTime(input.value)) { input.classList.add('invalid'); return; }
      if (input === fStart) fEnd.focus();
      else input.blur();
    }
  }

  function onTimeBlur(ev) {
    var input = ev.target;
    if (!input.value) return;
    var n = Core.normalizeTime(input.value);
    if (n) { input.value = n; input.classList.remove('invalid'); }
    else input.classList.add('invalid');
    updateHours();
  }

  function openEditor(d) {
    editDay = d;
    var e = days[d];
    var dt = new Date(view.y, view.m - 1, d);
    $('edTitle').textContent = 'Day ' + d;
    $('edSub').textContent = Core.WEEKDAYS_LONG[dt.getDay()] + ', ' + d + ' ' + Core.MONTHS[view.m - 1] + ' ' + view.y;
    $('edErr').textContent = '';
    [fLine, fStart, fEnd, fComment, fLeave].forEach(function (i) { i.classList.remove('invalid'); });

    renderChips();
    if (e) {
      fLine.value = e.line || '';
      fStart.value = e.start || '';
      fEnd.value = e.end || '';
      fComment.value = e.status === 'work' || (e.comment && e.comment !== 'OFF' && e.comment !== 'LEAVE') ? (e.comment || '') : '';
      fLeave.value = Core.fmtNum(Core.leaveHoursOf(e, settings));
      setStatus(e.status);
    } else {
      // New day: start from the last Line (Duty) used, as it rarely changes.
      fLine.value = recentValues().lines[0] || '';
      fStart.value = ''; fEnd.value = ''; fComment.value = '';
      fLeave.value = Core.fmtNum(+settings.leaveHours || 8);
      setStatus('work');
    }
    $('clearBtn').hidden = !e;
    updateHours();

    if (typeof editor.showModal === 'function') editor.showModal();
    else editor.setAttribute('open', '');
    editor.scrollTop = 0;
  }

  function closeEditor() {
    if (typeof editor.close === 'function') editor.close();
    else editor.removeAttribute('open');
  }

  function saveEditor(ev) {
    if (ev) ev.preventDefault();
    var err = $('edErr');
    var entry = { status: status };
    var comment = fComment.value.trim();

    if (status === 'work') {
      var s = Core.normalizeTime(fStart.value), e = Core.normalizeTime(fEnd.value);
      fStart.classList.toggle('invalid', !s);
      fEnd.classList.toggle('invalid', !e);
      if (!s || !e) {
        err.textContent = !fStart.value || !fEnd.value
          ? 'Please type the time started and the time ended.'
          : 'That time does not look right. Use 4 numbers, e.g. 0433 or 2355.';
        (!s ? fStart : fEnd).focus();
        return;
      }
      entry.line = fLine.value.trim();
      entry.start = s;
      entry.end = e;
      if (comment) entry.comment = comment;
    } else if (status === 'leave') {
      var h = parseFloat(String(fLeave.value).replace(',', '.'));
      if (!(h >= 0 && h <= 24)) {
        fLeave.classList.add('invalid');
        err.textContent = 'Leave hours must be a number from 0 to 24.';
        fLeave.focus();
        return;
      }
      entry.hours = h;
      if (comment) entry.comment = comment;
    } else if (comment) {
      entry.comment = comment;
    }

    days[editDay] = entry;
    if (!saveDays(view.y, view.m, days)) {
      err.textContent = 'Could not save on this phone (storage is full or blocked).';
      return;
    }
    askPersistentStorage();
    var d = editDay;
    closeEditor();
    renderAll();
    var label = status === 'work' ? Core.fmtShort(Core.entryMinutes(entry, settings)) : status === 'leave' ? 'Leave' : 'Day OFF';
    toast('Saved ✓  Day ' + d + ': ' + label);
    flashDay(d);
  }

  function clearDay() {
    if (!days[editDay]) { closeEditor(); return; }
    if (!window.confirm('Clear everything for day ' + editDay + '?')) return;
    delete days[editDay];
    saveDays(view.y, view.m, days);
    var d = editDay;
    closeEditor();
    renderAll();
    toast('Day ' + d + ' cleared');
  }

  /* ---------------- Name ---------------- */

  function saveName() {
    var v = $('nameInput').value.trim();
    if (!v) { $('nameInput').classList.add('invalid'); $('nameInput').focus(); return; }
    settings.name = v;
    saveSettings();
    $('nameInput').classList.remove('invalid');
    renderHeader();
    toast('Name saved ✓');
  }

  function editName() {
    $('nameInput').value = settings.name || '';
    $('nameCard').hidden = false;
    $('nameCard').scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(function () { $('nameInput').focus(); }, 250);
  }

  /* ---------------- Export ---------------- */

  function downloadFile(file) {
    var url = URL.createObjectURL(file);
    var a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function canShareFiles() {
    try {
      return !!(navigator.canShare && navigator.share &&
        navigator.canShare({ files: [new File(['x'], 'test.pdf', { type: 'application/pdf' })] }));
    } catch (e) { return false; }
  }

  function doExport(kind, share, btn) {
    if (!settings.name) {
      editName();
      toast('Please add your name first', true);
      return;
    }
    var report = Core.buildReport(days, view.y, view.m, settings);
    if (!report.totals.filled && !window.confirm('No days are filled in for ' + report.monthName + '. Save an empty worksheet?')) return;

    btn.setAttribute('aria-busy', 'true');
    var make = kind === 'pdf' ? window.MWExport.makePdf : window.MWExport.makeDocx;
    make(report).then(function (file) {
      if (share) {
        return navigator.share({ files: [file], title: file.name }).catch(function (e) {
          if (e && e.name === 'AbortError') return; // user closed the share menu
          downloadFile(file);
          toast('Saved to your Downloads folder ✓');
        });
      }
      downloadFile(file);
      toast('Saved to your Downloads folder ✓');
    }).catch(function (e) {
      console.error(e);
      toast('Sorry, the file could not be made. Please try again.', true);
    }).then(function () {
      btn.removeAttribute('aria-busy');
    });
  }

  /* ---------------- Install (Add to home screen) ---------------- */

  var installEvent = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installEvent = e;
    $('installCard').hidden = false;
  });
  window.addEventListener('appinstalled', function () {
    $('installCard').hidden = true;
    installEvent = null;
    toast('Installed ✓ Find "Worksheet" on your home screen');
  });
  $('installBtn').addEventListener('click', function () {
    if (!installEvent) return;
    installEvent.prompt();
    installEvent.userChoice.then(function () { installEvent = null; $('installCard').hidden = true; });
  });

  /* ---------------- Wire up ---------------- */

  $('prevMonth').addEventListener('click', function () { changeMonth(-1); });
  $('nextMonth').addEventListener('click', function () { changeMonth(1); });
  $('nameBtn').addEventListener('click', editName);
  $('nameSave').addEventListener('click', saveName);
  $('nameInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') saveName(); });

  $('fillToday').addEventListener('click', function () {
    var t = today();
    if (!isCurrentMonth()) {
      view.y = t.y; view.m = t.m;
      days = loadDays(t.y, t.m);
      renderAll();
      flashDay(t.d);
      return;
    }
    openEditor(t.d);
  });

  $('dayList').addEventListener('click', function (e) {
    var b = e.target.closest('.day');
    if (b) openEditor(+b.dataset.day);
  });

  Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (b) {
    b.addEventListener('click', function () { setStatus(b.dataset.status); });
  });
  [fStart, fEnd].forEach(function (i) {
    i.addEventListener('input', onTimeInput);
    i.addEventListener('blur', onTimeBlur);
    i.addEventListener('focus', function () { i.select(); });
  });
  form.addEventListener('submit', saveEditor);
  $('edClose').addEventListener('click', closeEditor);
  $('clearBtn').addEventListener('click', clearDay);
  editor.addEventListener('click', function (e) { if (e.target === editor) closeEditor(); });

  $('pdfBtn').addEventListener('click', function () { doExport('pdf', false, this); });
  $('docxBtn').addEventListener('click', function () { doExport('docx', false, this); });
  $('shareBtn').addEventListener('click', function () { doExport('pdf', true, this); });
  $('shareBtn').hidden = !canShareFiles();

  // Keep "Today" right if the app stays open past midnight or is reopened later.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { days = loadDays(view.y, view.m); renderAll(); }
  });
  // Another tab changed the data.
  window.addEventListener('storage', function () {
    settings = Object.assign({ name: '', leaveHours: 8 }, store.get('mw.settings', {}));
    days = loadDays(view.y, view.m);
    renderAll();
  });

  renderAll();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('Offline mode not available', e); });
    });
  }
})();
