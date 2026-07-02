(function () {
  'use strict';

  var STORAGE_KEY = 'tripPlannerData.v1';
  var SLOTS = ['Morning', 'Afternoon', 'Evening', 'Night'];
  var SLOT_HOURS = { Morning: 9, Afternoon: 13, Evening: 18, Night: 21 };

  // ---------- State ----------

  var state = {
    tripName: 'Untitled Trip',
    startDate: '',
    endDate: '',
    days: [],       // array of ISO date strings, e.g. "2026-07-04"
    events: []       // { id, title, emoji, location, mapsLink, notes, cost, slot, color, day (ISO or null) }
  };

  var editingId = null;   // id of event currently being edited, null = creating new
  var dragId = null;      // id of event currently being dragged

  // ---------- DOM refs ----------

  var $ = function (id) { return document.getElementById(id); };

  var tripNameInput = $('tripName');
  var tripSub = $('tripSub');
  var startDateInput = $('startDate');
  var endDateInput = $('endDate');
  var generateBtn = $('generateBtn');
  var exportBtn = $('exportBtn');
  var clearBtn = $('clearBtn');
  var routeStrip = $('routeStrip');
  var daysContainer = $('daysContainer');
  var emptyState = $('emptyState');
  var libraryList = $('libraryList');
  var newEventBtn = $('newEventBtn');
  var newEventFab = $('newEventFab');

  var modalOverlay = $('modalOverlay');
  var modalTitle = $('modalTitle');
  var modalClose = $('modalClose');
  var cancelBtn = $('cancelBtn');
  var saveBtn = $('saveBtn');
  var deleteBtn = $('deleteBtn');
  var fTitle = $('fTitle');
  var fLocation = $('fLocation');
  var fMaps = $('fMaps');
  var fNotes = $('fNotes');
  var fCost = $('fCost');
  var fDay = $('fDay');
  var fSlot = $('fSlot');
  var emojiPicker = $('emojiPicker');
  var colorPicker = $('colorPicker');
  var toast = $('toast');

  var selectedEmoji = '📍';
  var selectedColor = 'blue';

  // ---------- Utilities ----------

  function uid() {
    return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function toISO(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  function parseISO(iso) {
    var parts = iso.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatWeekday(iso) {
    return parseISO(iso).toLocaleDateString(undefined, { weekday: 'long' });
  }

  function formatDateShort(iso) {
    return parseISO(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { toast.classList.remove('show'); }, 1800);
  }

  // ---------- Persistence ----------

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Could not save trip', e);
    }
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.tripName = parsed.tripName || 'Untitled Trip';
        state.startDate = parsed.startDate || '';
        state.endDate = parsed.endDate || '';
        state.days = Array.isArray(parsed.days) ? parsed.days : [];
        state.events = Array.isArray(parsed.events) ? parsed.events : [];
      }
    } catch (e) {
      console.error('Could not load saved trip', e);
    }
  }

  // ---------- Day generation ----------

  function generateDays() {
    var startVal = startDateInput.value;
    var endVal = endDateInput.value;

    if (!startVal || !endVal) {
      showToast('Pick a start and end date first');
      return;
    }

    var start = parseISO(startVal);
    var end = parseISO(endVal);

    if (end < start) {
      showToast('End date is before start date');
      return;
    }

    var maxDays = 60;
    var days = [];
    var cursor = new Date(start);
    var guard = 0;

    while (cursor <= end && guard < maxDays) {
      days.push(toISO(cursor));
      cursor.setDate(cursor.getDate() + 1);
      guard++;
    }

    state.startDate = startVal;
    state.endDate = endVal;
    state.days = days;

    // unschedule events whose day no longer exists
    state.events.forEach(function (ev) {
      if (ev.day && days.indexOf(ev.day) === -1) ev.day = null;
    });

    save();
    renderAll();
    showToast('Generated ' + days.length + ' day' + (days.length === 1 ? '' : 's'));
  }

  // ---------- Rendering ----------

  function renderAll() {
    renderSub();
    renderRouteStrip();
    renderDays();
    renderLibrary();
  }

  function renderSub() {
    if (state.days.length === 0) {
      tripSub.textContent = 'Add dates to start planning';
    } else {
      tripSub.textContent = state.days.length + ' day' + (state.days.length === 1 ? '' : 's') + ' · ' +
        formatDateShort(state.days[0]) + ' – ' + formatDateShort(state.days[state.days.length - 1]);
    }
  }

  function renderRouteStrip() {
    routeStrip.innerHTML = '';
    state.days.forEach(function (iso, i) {
      var node = document.createElement('div');
      node.className = 'route-node';

      var pin = document.createElement('div');
      pin.className = 'pin';
      pin.setAttribute('data-label', formatWeekday(iso).slice(0, 3));
      pin.addEventListener('click', function () {
        var card = document.querySelector('[data-day-card="' + iso + '"]');
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      node.appendChild(pin);

      if (i < state.days.length - 1) {
        var dash = document.createElement('div');
        dash.className = 'dash';
        node.appendChild(dash);
      }

      routeStrip.appendChild(node);
    });
  }

  function renderDays() {
    daysContainer.innerHTML = '';

    if (state.days.length === 0) {
      daysContainer.appendChild(emptyState);
      return;
    }

    state.days.forEach(function (iso) {
      var card = document.createElement('section');
      card.className = 'day-card';
      card.setAttribute('data-day-card', iso);

      var head = document.createElement('div');
      head.className = 'day-head';
      head.innerHTML =
        '<span class="weekday">' + escapeHtml(formatWeekday(iso)) + '</span>' +
        '<span class="date">' + escapeHtml(formatDateShort(iso)) + '</span>';
      card.appendChild(head);

      var body = document.createElement('div');
      body.className = 'day-body';

      SLOTS.forEach(function (slot) {
        var slotEl = document.createElement('div');
        slotEl.className = 'slot';
        slotEl.setAttribute('data-day', iso);
        slotEl.setAttribute('data-slot', slot);

        var label = document.createElement('div');
        label.className = 'slot-label';
        label.textContent = slot;
        slotEl.appendChild(label);

        var evs = state.events.filter(function (e) { return e.day === iso && e.slot === slot; });
        evs.forEach(function (ev) {
          slotEl.appendChild(buildEventCard(ev));
        });

        attachDropZone(slotEl);
        body.appendChild(slotEl);
      });

      card.appendChild(body);
      daysContainer.appendChild(card);
    });
  }

  function renderLibrary() {
    libraryList.innerHTML = '';
    var unscheduled = state.events.filter(function (e) { return !e.day; });

    if (unscheduled.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'library-empty';
      empty.textContent = 'No unscheduled events. New events land here until you drag them onto a day.';
      libraryList.appendChild(empty);
    } else {
      unscheduled.forEach(function (ev) {
        libraryList.appendChild(buildEventCard(ev));
      });
    }
  }

  function buildEventCard(ev) {
    var card = document.createElement('div');
    card.className = 'event-card';
    card.setAttribute('data-id', ev.id);
    card.setAttribute('data-color', ev.color || 'blue');
    card.setAttribute('draggable', 'true');

    var titleHtml = '<div class="event-title"><span>' + escapeHtml(ev.emoji || '📍') + '</span><span>' + escapeHtml(ev.title) + '</span></div>';

    var metaHtml = '<div class="event-meta">';
    if (ev.location) {
      if (ev.mapsLink) {
        metaHtml += '<span>📍 <a href="' + escapeHtml(ev.mapsLink) + '" target="_blank" rel="noopener" data-nav="1">' + escapeHtml(ev.location) + '</a></span>';
      } else {
        metaHtml += '<span>📍 ' + escapeHtml(ev.location) + '</span>';
      }
    }
    metaHtml += '</div>';

    var notesHtml = ev.notes ? '<div class="event-notes">' + escapeHtml(ev.notes) + '</div>' : '';
    var costHtml = (ev.cost !== null && ev.cost !== undefined && ev.cost !== '') ? '<div class="event-cost">$' + Number(ev.cost).toFixed(2) + '</div>' : '';

    card.innerHTML = titleHtml + metaHtml + notesHtml + costHtml;

    card.addEventListener('click', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-nav')) return;
      openModalForEdit(ev.id);
    });

    card.addEventListener('dragstart', function (e) {
      dragId = ev.id;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', ev.id); } catch (err) {}
    });

    card.addEventListener('dragend', function () {
      card.classList.remove('dragging');
      dragId = null;
    });

    return card;
  }

  function attachDropZone(el) {
    el.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', function () {
      el.classList.remove('drag-over');
    });
    el.addEventListener('drop', function (e) {
      e.preventDefault();
      el.classList.remove('drag-over');
      var id = dragId || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : null);
      if (!id) return;
      var ev = state.events.find(function (x) { return x.id === id; });
      if (!ev) return;

      if (el === libraryList) {
        ev.day = null;
      } else {
        ev.day = el.getAttribute('data-day');
        ev.slot = el.getAttribute('data-slot');
      }
      save();
      renderDays();
      renderLibrary();
    });
  }

  // ---------- Modal ----------

  function populateDaySelect() {
    fDay.innerHTML = '<option value="">Unscheduled</option>';
    state.days.forEach(function (iso) {
      var opt = document.createElement('option');
      opt.value = iso;
      opt.textContent = formatWeekday(iso) + ' · ' + formatDateShort(iso);
      fDay.appendChild(opt);
    });
  }

  function openModalForNew(prefillDay, prefillSlot) {
    editingId = null;
    modalTitle.textContent = 'New event';
    deleteBtn.style.display = 'none';

    fTitle.value = '';
    fLocation.value = '';
    fMaps.value = '';
    fNotes.value = '';
    fCost.value = '';
    selectedEmoji = '📍';
    selectedColor = 'blue';
    setEmojiSelection(selectedEmoji);
    setColorSelection(selectedColor);

    populateDaySelect();
    fDay.value = prefillDay || '';
    fSlot.value = prefillSlot || 'Morning';

    modalOverlay.classList.add('open');
    setTimeout(function () { fTitle.focus(); }, 50);
  }

  function openModalForEdit(id) {
    var ev = state.events.find(function (x) { return x.id === id; });
    if (!ev) return;

    editingId = id;
    modalTitle.textContent = 'Edit event';
    deleteBtn.style.display = 'inline-block';

    fTitle.value = ev.title || '';
    fLocation.value = ev.location || '';
    fMaps.value = ev.mapsLink || '';
    fNotes.value = ev.notes || '';
    fCost.value = (ev.cost === null || ev.cost === undefined) ? '' : ev.cost;
    selectedEmoji = ev.emoji || '📍';
    selectedColor = ev.color || 'blue';
    setEmojiSelection(selectedEmoji);
    setColorSelection(selectedColor);

    populateDaySelect();
    fDay.value = ev.day || '';
    fSlot.value = ev.slot || 'Morning';

    modalOverlay.classList.add('open');
  }

  function closeModal() {
    modalOverlay.classList.remove('open');
    editingId = null;
  }

  function setEmojiSelection(emoji) {
    selectedEmoji = emoji;
    var opts = emojiPicker.querySelectorAll('.emoji-opt');
    opts.forEach(function (btn) {
      btn.classList.toggle('selected', btn.getAttribute('data-emoji') === emoji);
    });
  }

  function setColorSelection(color) {
    selectedColor = color;
    var opts = colorPicker.querySelectorAll('.color-opt');
    opts.forEach(function (btn) {
      btn.classList.toggle('selected', btn.getAttribute('data-color') === color);
    });
  }

  function saveEventFromForm() {
    var title = fTitle.value.trim();
    if (!title) {
      showToast('Give the event a title');
      fTitle.focus();
      return;
    }

    var costVal = fCost.value.trim();
    var payload = {
      title: title,
      emoji: selectedEmoji,
      location: fLocation.value.trim(),
      mapsLink: fMaps.value.trim(),
      notes: fNotes.value.trim(),
      cost: costVal === '' ? null : Math.max(0, parseFloat(costVal)),
      color: selectedColor,
      day: fDay.value || null,
      slot: fSlot.value
    };

    if (editingId) {
      var ev = state.events.find(function (x) { return x.id === editingId; });
      if (ev) Object.assign(ev, payload);
    } else {
      payload.id = uid();
      state.events.push(payload);
    }

    save();
    renderAll();
    closeModal();
    showToast('Event saved');
  }

  function deleteCurrentEvent() {
    if (!editingId) return;
    state.events = state.events.filter(function (x) { return x.id !== editingId; });
    save();
    renderAll();
    closeModal();
    showToast('Event deleted');
  }

  // ---------- Export .ics ----------

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function icsEscape(str) {
    return (str || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  }

  function exportCalendar() {
    var scheduled = state.events.filter(function (e) { return e.day; });
    if (scheduled.length === 0) {
      showToast('No scheduled events to export yet');
      return;
    }

    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Trip Planner//EN',
      'CALSCALE:GREGORIAN'
    ];

    var now = new Date();
    var dtstamp = now.getUTCFullYear() + pad2(now.getUTCMonth() + 1) + pad2(now.getUTCDate()) + 'T' +
      pad2(now.getUTCHours()) + pad2(now.getUTCMinutes()) + pad2(now.getUTCSeconds()) + 'Z';

    scheduled.forEach(function (ev) {
      var d = parseISO(ev.day);
      var hour = SLOT_HOURS[ev.slot] || 9;
      var startStr = ev.day.replace(/-/g, '') + 'T' + pad2(hour) + '0000';
      var endHour = Math.min(hour + 2, 23);
      var endStr = ev.day.replace(/-/g, '') + 'T' + pad2(endHour) + '0000';

      var descParts = [];
      if (ev.notes) descParts.push(ev.notes);
      if (ev.cost !== null && ev.cost !== undefined && ev.cost !== '') descParts.push('Cost: $' + Number(ev.cost).toFixed(2));
      if (ev.mapsLink) descParts.push('Map: ' + ev.mapsLink);

      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + ev.id + '@tripplanner');
      lines.push('DTSTAMP:' + dtstamp);
      lines.push('DTSTART:' + startStr);
      lines.push('DTEND:' + endStr);
      lines.push('SUMMARY:' + icsEscape((ev.emoji ? ev.emoji + ' ' : '') + ev.title));
      if (ev.location) lines.push('LOCATION:' + icsEscape(ev.location));
      if (descParts.length) lines.push('DESCRIPTION:' + icsEscape(descParts.join(' — ')));
      lines.push('END:VEVENT');
    });

    lines.push('END:VCALENDAR');

    var blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    var safeName = (state.tripName || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    a.download = (safeName || 'trip') + '.ics';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
    showToast('Calendar exported');
  }

  // ---------- Clear trip ----------

  function clearTrip() {
    if (!confirm('Clear this trip? This removes all days and events and cannot be undone.')) return;
    state.tripName = 'Untitled Trip';
    state.startDate = '';
    state.endDate = '';
    state.days = [];
    state.events = [];
    tripNameInput.value = state.tripName;
    startDateInput.value = '';
    endDateInput.value = '';
    save();
    renderAll();
    showToast('Trip cleared');
  }

  // ---------- Event wiring ----------

  function wireEvents() {
    tripNameInput.addEventListener('input', function () {
      state.tripName = tripNameInput.value.trim() || 'Untitled Trip';
      save();
    });

    generateBtn.addEventListener('click', generateDays);
    exportBtn.addEventListener('click', exportCalendar);
    clearBtn.addEventListener('click', clearTrip);

    newEventBtn.addEventListener('click', function () { openModalForNew(); });
    newEventFab.addEventListener('click', function () { openModalForNew(); });

    attachDropZone(libraryList);

    modalClose.addEventListener('click', closeModal);
    cancelBtn.addEventListener('click', closeModal);
    saveBtn.addEventListener('click', saveEventFromForm);
    deleteBtn.addEventListener('click', deleteCurrentEvent);

    modalOverlay.addEventListener('click', function (e) {
      if (e.target === modalOverlay) closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalOverlay.classList.contains('open')) closeModal();
    });

    emojiPicker.addEventListener('click', function (e) {
      var btn = e.target.closest('.emoji-opt');
      if (!btn) return;
      setEmojiSelection(btn.getAttribute('data-emoji'));
    });

    colorPicker.addEventListener('click', function (e) {
      var btn = e.target.closest('.color-opt');
      if (!btn) return;
      setColorSelection(btn.getAttribute('data-color'));
    });

    fTitle.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') saveEventFromForm();
    });
  }

  // ---------- Init ----------

  function init() {
    load();

    tripNameInput.value = state.tripName;
    startDateInput.value = state.startDate;
    endDateInput.value = state.endDate;

    if (!state.startDate) {
      var today = new Date();
      startDateInput.value = toISO(today);
      var weekLater = new Date(today);
      weekLater.setDate(weekLater.getDate() + 6);
      endDateInput.value = toISO(weekLater);
    }

    wireEvents();
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
