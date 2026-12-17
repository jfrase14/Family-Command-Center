
/* =========================================================================
 * FAMILY COMMAND CENTER
 * Sections 1–4: foundation, sample data, storage, helpers and dialogs
 * ========================================================================= */

/* 1. Application state */
const STORAGE_KEY = 'family-command-center-v1';

let STATE = null;
let VIEW = 'today';
let EVENT_OPEN = null;
let EVENT_SUBTAB = 'overview';

let undoCallback = null;
let undoTimeout = null;

/* Small DOM helpers */
function $(selector, root = document) {
  return root.querySelector(selector);
}

function $$(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

function uid(prefix = 'id') {
  return prefix + '-' + Date.now().toString(36) + '-' +
    Math.random().toString(36).slice(2, 8);
}

/* 2. Sample data
   All initial names and records are fictional demonstration data. */
function seedData() {
  const today = new Date();
  const dateOffset = (days) => {
    const d = new Date(today);
    d.setDate(d.getDate() + days);
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0')
    ].join('-');
  };

  const householdA = 'household-a';
  const householdB = 'household-b';
  const householdC = 'household-c';
  const groupId = 'extended-family';

  const people = [
    { id: 'person-a1', name: 'Alex Morgan', household: householdA, kind: 'adult' },
    { id: 'person-a2', name: 'Jamie Morgan', household: householdA, kind: 'adult' },
    { id: 'person-a3', name: 'Taylor Morgan', household: householdA, kind: 'child' },

    { id: 'person-b1', name: 'Casey Rivera', household: householdB, kind: 'adult' },
    { id: 'person-b2', name: 'Riley Rivera', household: householdB, kind: 'adult' },

    { id: 'person-c1', name: 'Sam Parker', household: householdC, kind: 'adult' },
    { id: 'person-c2', name: 'Jordan Parker', household: householdC, kind: 'adult' }
  ];

  const households = [
    { id: householdA, name: 'Morgan Household' },
    { id: householdB, name: 'Rivera Household' },
    { id: householdC, name: 'Parker Household' }
  ];

  const group = {
    id: groupId,
    name: 'Extended Family',
    households: [householdA, householdB, householdC]
  };

  const familyEvent = 'event-family-dinner';

  return {
    households,
    people,
    group,

    settings: {
      currency: '$',
      activeWorkspace: householdA,
      hiddenModules: []
    },

    events: [
      {
        id: familyEvent,
        scope: groupId,
        title: 'Family Dinner',
        status: 'proposed',
        date: '',
        endDate: '',
        location: 'Community Hall',
        notes: 'Choose a date and coordinate food with everyone.',
        driver: '',
        backup: '',
        buffer: 0,
        tz: 'local',
        editor: groupId
      },
      {
        id: 'event-school',
        scope: householdA,
        title: 'School pickup',
        status: 'confirmed',
        date: dateOffset(1) + 'T15:30',
        endDate: dateOffset(1) + 'T16:00',
        location: 'Main school entrance',
        notes: 'Regular pickup.',
        driver: 'person-a1',
        backup: 'person-a2',
        buffer: 10,
        tz: 'local',
        editor: householdA
      },
      {
        id: 'event-checkup',
        scope: householdA,
        title: 'Family appointment',
        status: 'confirmed',
        date: dateOffset(4) + 'T10:00',
        endDate: dateOffset(4) + 'T11:00',
        location: 'Local clinic',
        notes: '',
        driver: 'person-a2',
        backup: '',
        buffer: 15,
        tz: 'local',
        editor: householdA
      }
    ],

    tasks: [
      {
        id: 'task-groceries',
        scope: householdA,
        title: 'Pick up groceries',
        due: dateOffset(1),
        status: 'todo',
        priority: 'medium',
        owner: 'person-a1',
        event: ''
      },
      {
        id: 'task-dinner',
        scope: groupId,
        title: 'Decide what to bring to family dinner',
        due: dateOffset(5),
        status: 'todo',
        priority: 'high',
        owner: 'person-b1',
        event: familyEvent
      }
    ],

    bills: [
      {
        id: 'bill-electric',
        scope: householdA,
        title: 'Electric bill',
        category: 'Utilities',
        amount: 125,
        due: dateOffset(8),
        status: 'due'
      },
      {
        id: 'bill-internet',
        scope: householdA,
        title: 'Internet',
        category: 'Utilities',
        amount: 65,
        due: dateOffset(12),
        status: 'paid'
      }
    ],

    budgets: [
      {
        id: 'budget-food',
        scope: householdA,
        category: 'Groceries',
        monthly: 650
      },
      {
        id: 'budget-fuel',
        scope: householdA,
        category: 'Transportation',
        monthly: 250
      }
    ],

    polls: [
      {
        id: 'poll-dinner',
        event: familyEvent,
        options: [dateOffset(10), dateOffset(11), dateOffset(12)],
        responses: [
          {
            household: householdA,
            avail: {
              [dateOffset(10)]: 'yes',
              [dateOffset(11)]: 'maybe',
              [dateOffset(12)]: 'no'
            }
          }
        ]
      }
    ],

    rsvps: [],
    contributions: [],

    expenses: [
      {
        id: 'expense-supplies',
        scope: groupId,
        title: 'Party supplies',
        event: familyEvent,
        payer: householdA,
        amount: 60,
        phase: 'planned',
        beneficiaries: [householdA, householdB, householdC],
        settled: false
      }
    ],

    _fEventStatus: 'all',
    _calMode: 'agenda',
    _calMember: 'all',
    _tStatus: 'open',
    _tOwner: 'all'
  };
}

/* 3. Local storage */
function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      STATE = seedData();
      save();
      return;
    }

    const parsed = JSON.parse(raw);

    if (!parsed || !Array.isArray(parsed.households) ||
        !parsed.group || !Array.isArray(parsed.events)) {
      throw new Error('Saved data has an unexpected format.');
    }

    STATE = parsed;

    // Add missing collections when loading older saved versions.
    const collections = [
      'people', 'events', 'tasks', 'bills', 'budgets',
      'polls', 'rsvps', 'contributions', 'expenses'
    ];

    collections.forEach(key => {
      if (!Array.isArray(STATE[key])) STATE[key] = [];
    });

    if (!STATE.settings) {
      STATE.settings = {
        currency: '$',
        activeWorkspace: STATE.households[0]?.id || '',
        hiddenModules: []
      };
    }

    if (!STATE.settings.currency) STATE.settings.currency = '$';

    if (!STATE.settings.activeWorkspace ||
        (!STATE.households.some(h => h.id === STATE.settings.activeWorkspace) &&
         STATE.settings.activeWorkspace !== STATE.group.id)) {
      STATE.settings.activeWorkspace = STATE.households[0]?.id || STATE.group.id;
    }

  } catch (error) {
    console.error('Could not load saved family data:', error);
    STATE = seedData();
    save();
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(STATE));
  } catch (error) {
    console.error('Could not save family data:', error);
    flashBanner('Your browser could not save the latest changes.', 'danger');
  }
}

/* 4. General helpers */

/* HTML escaping prevents user-entered text from becoming markup. */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function activeWorkspace() {
  return STATE.settings.activeWorkspace;
}

function isGroupWorkspace() {
  return activeWorkspace() === STATE.group.id;
}

function scopeName(scope) {
  if (scope === STATE.group.id) return STATE.group.name;
  return STATE.households.find(h => h.id === scope)?.name || 'Unknown household';
}

function householdRecord(scope) {
  return STATE.households.find(h => h.id === scope) || null;
}

function inWorkspace(scope) {
  if (isGroupWorkspace()) return scope === STATE.group.id;
  return scope === activeWorkspace();
}

function hh(id) {
  return STATE.households.find(h => h.id === id) || null;
}

function person(id) {
  return STATE.people.find(p => p.id === id) || null;
}

function workspacePeople() {
  if (isGroupWorkspace()) {
    return STATE.people.filter(p =>
      STATE.group.households.includes(p.household)
    );
  }

  return STATE.people.filter(p => p.household === activeWorkspace());
}

function eventById(id) {
  return STATE.events.find(e => e.id === id) || null;
}

function todayISO() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function daysFromToday(value) {
  if (!value) return NaN;

  const datePart = String(value).slice(0, 10);
  const [year, month, day] = datePart.split('-').map(Number);

  if (!year || !month || !day) return NaN;

  const target = Date.UTC(year, month - 1, day);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  return Math.round((target - today) / 86400000);
}

function fmtDate(value) {
  if (!value) return '';

  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return '';

  const d = new Date(year, month - 1, day);

  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function fmtDateTime(value) {
  if (!value) return '';

  const raw = String(value);
  const date = fmtDate(raw);
  const time = raw.includes('T') ? raw.slice(11, 16) : '';

  if (!time) return date;

  const [hours, minutes] = time.split(':').map(Number);
  const d = new Date();
  d.setHours(hours, minutes, 0, 0);

  return date + ' at ' + d.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit'
  });
}

function money(value) {
  const symbol = STATE?.settings?.currency || '$';
  const amount = Number(value) || 0;

  return symbol + amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/* Toast messages and undo */
function flashBanner(message, type = 'info') {
  const toast = $('#toast');
  const text = $('#toastMsg');

  if (!toast || !text) {
    console.log(message);
    return;
  }

  text.textContent = message;
  toast.hidden = false;
  toast.dataset.type = type;

  const undo = $('#toastUndo');
  if (undo) undo.hidden = true;

  clearTimeout(undoTimeout);
  undoTimeout = setTimeout(() => {
    toast.hidden = true;
  }, 4000);
}

function showUndo(message, callback) {
  const toast = $('#toast');
  const text = $('#toastMsg');
  const button = $('#toastUndo');

  if (!toast || !text || !button) return;

  undoCallback = callback;
  text.textContent = message;
  toast.hidden = false;
  button.hidden = false;

  button.onclick = () => {
    if (typeof undoCallback === 'function') {
      undoCallback();
      save();
      render();
    }

    undoCallback = null;
    toast.hidden = true;
  };

  clearTimeout(undoTimeout);
  undoTimeout = setTimeout(() => {
    toast.hidden = true;
    undoCallback = null;
  }, 7000);
}

/* Generic form dialog */
function formDialog(title, fields, submitLabel = 'Save') {
  return new Promise(resolve => {
    const dialog = $('#formDialog');
    const form = $('#dialogForm');
    const heading = $('#formDialogTitle');
    const body = $('#formDialogBody');
    const submit = $('#formSubmit');

    if (!dialog || !form || !body) {
      console.error('Form dialog elements are missing from index.html.');
      resolve(null);
      return;
    }

    heading.textContent = title;
    submit.textContent = submitLabel;

    body.innerHTML = fields.map(field => {
      const name = esc(field.name);
      const id = 'field-' + name;
      const label = esc(field.label || field.name);
      const type = field.type || 'text';
      const required = field.required ? 'required' : '';
      const hint = field.hint
        ? `<small class="muted">${esc(field.hint)}</small>`
        : '';

      if (type === 'checkbox') {
        return `
          <div class="field checkbox-field">
            <label for="${id}">
              <input id="${id}" name="${name}" type="checkbox"
                ${field.value ? 'checked' : ''}>
              ${label}
            </label>
            ${hint}
          </div>`;
      }

      if (type === 'textarea') {
        return `
          <div class="field">
            <label for="${id}">${label}</label>
            <textarea id="${id}" name="${name}" ${required}>${esc(field.value || '')}</textarea>
            ${hint}
          </div>`;
      }

      if (type === 'select') {
        const options = (field.options || []).map(option => {
          const selected = String(option.value) === String(field.value ?? '')
            ? 'selected'
            : '';

          return `<option value="${esc(option.value)}" ${selected}>${esc(option.label)}</option>`;
        }).join('');

        return `
          <div class="field">
            <label for="${id}">${label}</label>
            <select id="${id}" name="${name}" ${required}>${options}</select>
            ${hint}
          </div>`;
      }

      const allowedTypes = [
        'text', 'date', 'datetime-local', 'number', 'email', 'tel'
      ];
      const inputType = allowedTypes.includes(type) ? type : 'text';

      return `
        <div class="field">
          <label for="${id}">${label}</label>
          <input id="${id}" name="${name}" type="${inputType}"
            value="${esc(field.value ?? '')}"
            ${field.min !== undefined ? `min="${esc(field.min)}"` : ''}
            ${field.step !== undefined ? `step="${esc(field.step)}"` : ''}
            ${required}>
          ${hint}
        </div>`;
    }).join('');

    let finished = false;

    const finish = value => {
      if (finished) return;
      finished = true;
      dialog.removeEventListener('close', onClose);
      resolve(value);
    };

    const onClose = () => finish(null);

    dialog.addEventListener('close', onClose);

    form.onsubmit = event => {
      event.preventDefault();

      if (!form.reportValidity()) return;

      const values = {};

      fields.forEach(field => {
        const input = form.elements.namedItem(field.name);
        if (!input) return;

        if (field.type === 'checkbox') {
          values[field.name] = input.checked;
        } else if (field.type === 'number') {
          values[field.name] = input.value === '' ? 0 : Number(input.value);
        } else {
          values[field.name] = input.value.trim();
        }
      });

      finish(values);
      dialog.close();
    };

    if (dialog.open) dialog.close();
    dialog.showModal();
  });
}

/* Confirmation dialog */
function confirmDialog(message, title = 'Please confirm') {
  return new Promise(resolve => {
    const dialog = $('#confirmDialog');
    const heading = $('#confirmTitle');
    const messageEl = $('#confirmMessage');
    const ok = $('#confirmOk');

    if (!dialog || !ok) {
      resolve(window.confirm(message));
      return;
    }

    heading.textContent = title;
    messageEl.textContent = message;

    let finished = false;

    const finish = value => {
      if (finished) return;
      finished = true;
      dialog.removeEventListener('close', onClose);
      ok.removeEventListener('click', onOk);
      resolve(value);
    };

    const onClose = () => finish(false);
    const onOk = () => {
      finish(true);
      dialog.close();
    };

    dialog.addEventListener('close', onClose);
    ok.addEventListener('click', onOk);

    if (dialog.open) dialog.close();
    dialog.showModal();
  });
}

/* =========================================================================
 * 5. Domain helpers
 * ========================================================================= */
function eventStart(e) { return e.date || ''; }
function eventEnd(e)   { return e.endDate || e.date || ''; }

/* Same-person overlap detection across confirmed events with a date+time.
 * A person is "on" an event if they are its driver, backup, or (for
 * household events) a household member whose event it is. Returns a Map
 * of personId -> [ [evA, evB], ... ]. */
function detectOverlaps() {
  const conf = STATE.events.filter(e => e.status === 'confirmed' && e.date && e.date.includes('T'));
  const byPerson = {};
  for (const e of conf) {
    const ids = new Set();
    if (e.driver) ids.add(e.driver);
    if (e.backup) ids.add(e.backup);
    for (const pid of ids) (byPerson[pid] = byPerson[pid] || []).push(e);
  }
  const out = new Map();
  for (const [pid, evs] of Object.entries(byPerson)) {
    evs.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 0; i < evs.length; i++) {
      for (let j = i + 1; j < evs.length; j++) {
        const aS = new Date(evs[i].date), aE = new Date(eventEnd(evs[i]));
        const bS = new Date(evs[j].date), bE = new Date(eventEnd(evs[j]));
        if (aS < bE && bS < aE) {
          if (!out.has(pid)) out.set(pid, []);
          out.get(pid).push([evs[i], evs[j]]);
        }
      }
    }
  }
  return out;
}

/* Events needing coverage: confirmed events with no confirmed driver. */
function coverageGaps() {
  return STATE.events.filter(e =>
    e.status === 'confirmed' && e.date && inWorkspace(e.scope) &&
    householdRecord(e.scope) && !e.driver && e.title.match(/ride|clinic|pickup|drop|school|play/i)
  );
}

function pollTally(poll) {
  const tally = {};
  for (const opt of poll.options) tally[opt] = { yes: 0, maybe: 0, no: 0 };
  for (const r of poll.responses) {
    for (const opt of poll.options) {
      const v = r.avail[opt];
      if (v && tally[opt][v] != null) tally[opt][v]++;
    }
  }
  return tally;
}
function pollLeader(poll) {
  const t = pollTally(poll);
  let best = null;
  for (const opt of poll.options) {
    const score = t[opt].yes * 2 + t[opt].maybe;
    if (!best || score > best.score) best = { opt, score, yes: t[opt].yes };
  }
  return best;
}

/* Shared-expense settlement: equal split among beneficiaries.
 * Returns { perHead, owed: {householdId: amount} } where owed is what each
 * beneficiary (other than payer) owes the payer. Only 'actual' phase counts
 * as a real debt; planned/committed are shown but not settled. */
function expenseSplit(x) {
  const n = x.beneficiaries.length || 1;
  const perHead = Math.round((x.amount / n) * 100) / 100;
  const owed = {};
  for (const b of x.beneficiaries) {
    if (b === x.payer) continue;
    owed[b] = perHead;
  }
  // rounding remainder assigned to payer's own share implicitly
  return { perHead, owed };
}

/* =========================================================================
 * 6. Rendering: top-level router
 * ========================================================================= */
function render() {
  // workspace selector + scope pill
  const sel = $('#workspaceSelect');
  const opts = STATE.households.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('')
    + `<option value="${STATE.group.id}">${esc(STATE.group.name)} (shared)</option>`;
  if (sel.dataset.filled !== '1') { sel.innerHTML = opts; sel.dataset.filled = '1'; }
  sel.value = activeWorkspace();
  const pill = $('#workspaceScope');
  if (isGroupWorkspace()) { pill.textContent = 'Extended family'; pill.className = 'scope-pill extended'; }
  else { pill.textContent = 'Household'; pill.className = 'scope-pill household'; }

  $$('.tabbar button').forEach(b =>
    b.setAttribute('aria-current', b.dataset.view === VIEW ? 'page' : 'false'));

  const v = $('#view');
  if (EVENT_OPEN) { v.innerHTML = renderEventDetail(eventById(EVENT_OPEN)); wireEventDetail(); return; }

  const map = {
    today: renderToday, events: renderEvents, calendar: renderCalendar,
    tasks: renderTasks, money: renderMoney, people: renderPeople,
  };
  v.innerHTML = (map[VIEW] || renderToday)();
  wireView();
}

/* ---------- TODAY / THIS WEEK ---------- */
function renderToday() {
  const wname = scopeName(activeWorkspace());
  const quick = `
    <div class="quick-add" role="group" aria-label="Quick add">
      <button class="btn small" data-add="task">+ Task</button>
      <button class="btn small" data-add="event">+ Event</button>
      ${isGroupWorkspace()
        ? `<button class="btn small" data-add="expense">+ Shared expense</button>`
        : `<button class="btn small" data-add="bill">+ Bill</button>`}
    </div>`;

  // confirmed events next 7 days
  const soon = STATE.events
    .filter(e => inWorkspace(e.scope) && e.status === 'confirmed' && e.date)
    .filter(e => { const d = daysFromToday(e.date); return d >= 0 && d <= 7; })
    .sort((a, b) => a.date.localeCompare(b.date));

  const overdueTasks = STATE.tasks
    .filter(t => inWorkspace(t.scope) && t.status !== 'done' && t.due && daysFromToday(t.due) < 0);
  const dueBills = STATE.bills
    .filter(b => inWorkspace(b.scope) && b.status !== 'paid')
    .sort((a, b) => (a.due || '').localeCompare(b.due || ''));
  const openPolls = STATE.polls.filter(p => inWorkspace(eventById(p.event)?.scope || ''));
  const overlaps = detectOverlaps();
  const gaps = coverageGaps();

  let html = `<h2>Today &amp; this week — <span class="muted">${esc(wname)}</span></h2>${quick}`;

  // attention flags
  const flags = [];
  if (overdueTasks.length) flags.push(`<div class="flag danger">${overdueTasks.length} overdue task(s) need attention.</div>`);
  gaps.forEach(e => flags.push(`<div class="flag">No confirmed driver for “${esc(e.title)}” (${fmtDateTime(e.date)}). Coverage needed.</div>`));
  for (const [pid, pairs] of overlaps) {
    if (!workspacePeople().some(p => p.id === pid)) continue;
    pairs.forEach(([a, b]) =>
      flags.push(`<div class="flag">Schedule clash for ${esc(person(pid)?.name || 'someone')}: “${esc(a.title)}” overlaps “${esc(b.title)}”.</div>`));
  }
  html += flags.join('') || '';

  html += section('Confirmed — next 7 days', soon.length
    ? list(soon.map(e => rowEvent(e)))
    : empty('Nothing confirmed in the next week.'));

  html += section('Decisions awaiting a response', openPolls.length
    ? list(openPolls.map(p => {
        const e = eventById(p.event);
        const responded = p.responses.length, total = STATE.group.households.length;
        return rowItem({
          title: `Date poll: ${esc(e.title)}`,
          meta: `${responded} of ${total} households responded`,
          actions: `<button class="btn small secondary" data-open-event="${e.id}" data-subtab="poll">Open poll</button>`,
        });
      }))
    : empty('No open date polls in this workspace.'));

  html += section('Bills &amp; deadlines', dueBills.length
    ? list(dueBills.map(b => rowBill(b)))
    : empty('No unpaid bills in this workspace.'));

  html += section('Overdue tasks', overdueTasks.length
    ? list(overdueTasks.map(t => rowTask(t)))
    : empty('Nothing overdue. 🎈'));

  // weekly summary
  const weekEvents = STATE.events.filter(e => inWorkspace(e.scope) && e.status === 'confirmed' && e.date
    && daysFromToday(e.date) >= 0 && daysFromToday(e.date) <= 7).length;
  const weekTasks = STATE.tasks.filter(t => inWorkspace(t.scope) && t.status !== 'done').length;
  html += `<div class="card"><h3>Weekly summary</h3>
    <p class="muted">${weekEvents} confirmed event(s), ${weekTasks} open task(s),
    ${dueBills.length} unpaid bill(s)${openPolls.length ? ', ' + openPolls.length + ' poll(s) awaiting replies' : ''}.</p></div>`;

  return html;
}

/* ---------- shared render helpers ---------- */
function section(title, inner, addBtn) {
  return `<section class="card">
    <div class="section-head"><h2>${title}</h2>${addBtn || ''}</div>
    ${inner}</section>`;
}
function empty(msg) { return `<div class="empty">${esc(msg)}</div>`; }
function list(items) { return `<ul class="list">${items.join('')}</ul>`; }
function rowItem({ title, meta, actions, lead }) {
  return `<li class="row-item">
    ${lead || ''}
    <div class="grow"><div class="title">${title}</div>${meta ? `<div class="meta">${meta}</div>` : ''}</div>
    ${actions ? `<div class="actions">${actions}</div>` : ''}
  </li>`;
}
function statusBadge(status) {
  const map = { proposed: 'proposed', confirmed: 'confirmed', cancelled: 'cancelled' };
  return `<span class="badge ${map[status] || 'todo'}">${esc(status)}</span>`;
}
function scopeTag(scope) {
  const cls = scope === STATE.group.id ? 'extended' : 'household';
  return `<span class="scope-pill ${cls} small">${esc(scopeName(scope))}</span>`;
}

function rowEvent(e) {
  return rowItem({
    title: `${esc(e.title)} ${statusBadge(e.status)}`,
    meta: `${e.date ? fmtDateTime(e.date) : 'date not set'} &middot; ${esc(e.location || 'no location')} &middot; ${scopeTag(e.scope)}`,
    actions: `<button class="btn small secondary" data-open-event="${e.id}">Open</button>`,
  });
}
function rowBill(b) {
  const overdue = b.status !== 'paid' && b.due && daysFromToday(b.due) < 0;
  const badge = b.status === 'paid' ? '<span class="badge paid">paid</span>'
    : overdue ? '<span class="badge overdue">overdue</span>' : '<span class="badge due">due</span>';
  return rowItem({
    title: `${esc(b.title)} ${badge}`,
    meta: `${esc(b.category)} &middot; ${money(b.amount)} &middot; due ${fmtDate(b.due)} &middot; ${scopeTag(b.scope)}`,
    actions: `
      <button class="btn small ghost" data-pay="${b.id}">${b.status === 'paid' ? 'Mark unpaid' : 'Mark paid'}</button>
      <button class="btn small ghost" data-edit-bill="${b.id}">Edit</button>
      <button class="btn small danger" data-del="bill:${b.id}">Delete</button>`,
  });
}
function rowTask(t) {
  const overdue = t.status !== 'done' && t.due && daysFromToday(t.due) < 0;
  const checked = t.status === 'done' ? 'checked' : '';
  const owner = t.owner ? esc(person(t.owner)?.name || '') : 'unassigned';
  const pr = `<span class="badge ${t.priority === 'high' ? 'overdue' : 'todo'}">${esc(t.priority)}</span>`;
  const od = overdue ? ' <span class="badge overdue">overdue</span>' : '';
  return `<li class="row-item">
    <input class="check" type="checkbox" ${checked} data-toggle-task="${t.id}"
      aria-label="Mark '${esc(t.title)}' ${t.status === 'done' ? 'not done' : 'done'}" />
    <div class="grow">
      <div class="title" style="${t.status === 'done' ? 'text-decoration:line-through;opacity:.7' : ''}">${esc(t.title)} ${pr}${od}</div>
      <div class="meta">${owner} &middot; due ${fmtDate(t.due) || '—'} &middot; ${scopeTag(t.scope)}
        ${t.event ? '&middot; ↪ ' + esc(eventById(t.event)?.title || '') : ''}</div>
    </div>
    <div class="actions">
      <button class="btn small ghost" data-edit-task="${t.id}">Edit</button>
      <button class="btn small danger" data-del="task:${t.id}">Delete</button>
    </div></li>`;
}

/* ---------- EVENTS ---------- */
function renderEvents() {
  const all = STATE.events.filter(e => inWorkspace(e.scope));
  const fStatus = STATE._fEventStatus || 'all';
  const shown = all.filter(e => fStatus === 'all' || e.status === fStatus)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));

  const addBtn = `<button class="btn small" data-add="event">+ New event</button>`;
  let html = `<h2>Family events &amp; celebrations</h2>`;
  html += `<div class="filters">
    <div class="field"><label for="fEventStatus">Status</label>
      <select id="fEventStatus" data-filter="fEventStatus">
        ${['all','proposed','confirmed','cancelled'].map(s =>
          `<option value="${s}"${s===fStatus?' selected':''}>${s[0].toUpperCase()+s.slice(1)}</option>`).join('')}
      </select></div></div>`;

  html += section(fStatus === 'all' ? 'All events' : fStatus + ' events',
    shown.length ? list(shown.map(e => rowEvent(e))) : empty('No events match this filter.'),
    addBtn);

  if (isGroupWorkspace())
    html = `<div class="flag info">Shared workspace: these events are visible to the whole extended family. Household-only calendars stay private.</div>` + html;
  return html;
}

/* ---------- EVENT DETAIL (linked planning record) ---------- */
function renderEventDetail(e) {
  if (!e) { EVENT_OPEN = null; return renderEvents(); }
  const tabs = [
    ['overview', 'Overview'], ['poll', 'Date poll'], ['rsvp', 'RSVPs'],
    ['arrange', 'Arrangements'], ['costs', 'Costs'],
  ];
  let html = `<button class="btn ghost small" data-back>&larr; Back</button>
    <h2 style="margin-top:12px">${esc(e.title)} ${statusBadge(e.status)}</h2>
    <p class="muted">${scopeTag(e.scope)} &middot; ${e.date ? fmtDateTime(e.date) : 'date not set'} &middot; ${esc(e.location || 'no location')}</p>
    <div class="subtabs" role="tablist">`;
  for (const [id, label] of tabs)
    html += `<button role="tab" aria-selected="${EVENT_SUBTAB===id}" data-subtab-btn="${id}">${label}</button>`;
  html += `</div><div id="subpanel">`;

  if (EVENT_SUBTAB === 'overview') html += subOverview(e);
  else if (EVENT_SUBTAB === 'poll') html += subPoll(e);
  else if (EVENT_SUBTAB === 'rsvp') html += subRsvp(e);
  else if (EVENT_SUBTAB === 'arrange') html += subArrange(e);
  else if (EVENT_SUBTAB === 'costs') html += subCosts(e);
  html += `</div>`;
  return html;
}

function subOverview(e) {
  const linkedTasks = STATE.tasks.filter(t => t.event === e.id);
  let coverage = '';
  if (e.driver || e.backup) {
    coverage = `<p><strong>Driver:</strong> ${esc(person(e.driver)?.name || '—')}
      &middot; <strong>Backup:</strong> ${esc(person(e.backup)?.name || '—')}
      ${e.buffer ? '&middot; travel buffer ' + e.buffer + ' min' : ''}</p>`;
  }
  return `<div class="card stack">
    <p>${esc(e.notes || 'No notes.')}</p>
    ${coverage}
    <div class="btn-row">
      <button class="btn small" data-edit-event="${e.id}">Edit details</button>
      ${e.status !== 'confirmed' ? `<button class="btn small secondary" data-confirm-event="${e.id}">Confirm date…</button>` : ''}
      ${e.status !== 'cancelled' ? `<button class="btn small ghost" data-cancel-event="${e.id}">Mark cancelled</button>` : `<button class="btn small ghost" data-reopen-event="${e.id}">Reopen</button>`}
      <button class="btn small danger" data-del="event:${e.id}">Delete event</button>
    </div>
    <div>
      <h3>Linked preparation tasks</h3>
      ${linkedTasks.length ? list(linkedTasks.map(rowTask)) : empty('No linked tasks yet.')}
      <button class="btn small secondary" data-add-task-for="${e.id}">+ Add linked task</button>
    </div>
  </div>`;
}

function subPoll(e) {
  const poll = STATE.polls.find(p => p.event === e.id);
  if (!poll) return `<div class="card"><p class="muted">No date poll for this event.</p>
    <button class="btn small" data-add-poll="${e.id}">Create date poll</button></div>`;
  const tally = pollTally(poll);
  const leader = pollLeader(poll);
  const rows = poll.options.map(opt => `
    <tr>
      <td>${fmtDate(opt)}${leader && leader.opt === opt ? ' <span class="badge confirmed">leading</span>' : ''}</td>
      <td class="num">${tally[opt].yes}</td>
      <td class="num">${tally[opt].maybe}</td>
      <td class="num">${tally[opt].no}</td>
      <td class="num"><button class="btn small secondary" data-confirm-poll="${e.id}:${opt}">Confirm this date</button></td>
    </tr>`).join('');
  return `<div class="card">
    <p class="muted">Each household records availability. The leading date is a suggestion — a date becomes scheduled only when someone confirms it.</p>
    <div class="table-wrap"><table class="data">
      <thead><tr><th>Option</th><th class="num">Yes</th><th class="num">Maybe</th><th class="num">No</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <h3 style="margin-top:16px">Record a household's availability</h3>
    <div class="btn-row">
      ${STATE.group.households.map(hId =>
        `<button class="btn small ghost" data-vote="${e.id}:${hId}">${esc(hh(hId).name)}</button>`).join('')}
    </div>
  </div>`;
}

function subRsvp(e) {
  const rs = STATE.rsvps.filter(r => r.event === e.id);
  const totAd = rs.filter(r => r.response==='yes').reduce((s,r)=>s+(+r.adults||0),0);
  const totCh = rs.filter(r => r.response==='yes').reduce((s,r)=>s+(+r.children||0),0);
  const rows = rs.map(r => rowItem({
    title: `${esc(hh(r.household)?.name || r.household)} — <span class="badge ${r.response==='yes'?'confirmed':r.response==='no'?'cancelled':'todo'}">${esc(r.response)}</span>`,
    meta: `${r.adults} adult(s), ${r.children} child(ren)${r.note ? ' &middot; ' + esc(r.note) : ''}`,
    actions: `<button class="btn small ghost" data-edit-rsvp="${r.id}">Edit</button>
              <button class="btn small danger" data-del="rsvp:${r.id}">Delete</button>`,
  }));
  return `<div class="card">
    ${rs.length ? list(rows) : empty('No RSVPs yet.')}
    <p class="muted" style="margin-top:12px"><strong>Confirmed guests:</strong> ${totAd} adults, ${totCh} children.</p>
    <button class="btn small" data-add-rsvp="${e.id}">+ Add / update RSVP</button>
  </div>`;
}

function subArrange(e) {
  const cons = STATE.contributions.filter(c => c.event === e.id);
  const rows = cons.map(c => rowItem({
    title: `${esc(c.detail)} <span class="badge ${c.status==='committed'?'confirmed':'todo'}">${esc(c.status)}</span>`,
    meta: `${esc(c.kind)} &middot; ${esc(hh(c.household)?.name || c.household)}`,
    actions: `<button class="btn small ghost" data-edit-con="${c.id}">Edit</button>
              <button class="btn small danger" data-del="con:${c.id}">Delete</button>`,
  }));
  return `<div class="card">
    <h3>Food, supplies &amp; assignments</h3>
    ${cons.length ? list(rows) : empty('No contributions assigned yet.')}
    <button class="btn small" data-add-con="${e.id}">+ Add contribution</button>
  </div>`;
}

function subCosts(e) {
  const xs = STATE.expenses.filter(x => x.event === e.id);
  if (!xs.length) return `<div class="card">${empty('No shared costs recorded.')}
    ${isGroupWorkspace() ? `<button class="btn small" data-add-expense-for="${e.id}">+ Add shared expense</button>` : '<p class="muted small">Shared costs are managed in the extended-family workspace.</p>'}</div>`;
  const blocks = xs.map(x => {
    const { perHead, owed } = expenseSplit(x);
    const owes = Object.entries(owed).map(([hId, amt]) =>
      `<li class="row-item"><div class="grow">${esc(hh(hId)?.name || hId)} owes ${esc(hh(x.payer)?.name)}</div><div>${money(amt)}</div></li>`).join('');
    return `<div class="card">
      <div class="section-head"><h3>${esc(x.title)} <span class="badge ${x.phase==='actual'?'confirmed':'todo'}">${esc(x.phase)}</span></h3>
        <span>${money(x.amount)}</span></div>
      <p class="muted small">Paid by ${esc(hh(x.payer)?.name)} &middot; split ${x.beneficiaries.length} ways = ${money(perHead)} each &middot;
        ${x.settled ? 'settled' : 'not settled'}</p>
      ${x.phase==='actual' ? `<ul class="list">${owes || '<li class="row-item muted">No one owes the payer.</li>'}</ul>` :
        `<p class="small muted">Planned/committed — not yet settled.</p>`}
      <div class="btn-row">
        <button class="btn small ghost" data-settle="${x.id}">${x.settled ? 'Mark unsettled' : 'Mark settled'}</button>
        <button class="btn small ghost" data-edit-expense="${x.id}">Edit</button>
        <button class="btn small danger" data-del="expense:${x.id}">Delete</button>
      </div></div>`;
  }).join('');
  return blocks + (isGroupWorkspace() ? `<button class="btn small" data-add-expense-for="${e.id}">+ Add shared expense</button>` : '');
}

/* ---------- CALENDAR (agenda + week, confirmed vs proposed) ---------- */
function renderCalendar() {
  const mode = STATE._calMode || 'agenda';
  const fMember = STATE._calMember || 'all';
  const evs = STATE.events.filter(e => inWorkspace(e.scope) && e.date);
  const confirmed = evs.filter(e => e.status === 'confirmed');
  const proposed = evs.filter(e => e.status === 'proposed');

  function memberMatch(e) {
    if (fMember === 'all') return true;
    return e.driver === fMember || e.backup === fMember;
  }

  const ppl = workspacePeople();
  let html = `<h2>Calendar</h2>
    <div class="filters">
      <div class="field"><label for="calMode">View</label>
        <select id="calMode" data-filter="_calMode">
          <option value="agenda"${mode==='agenda'?' selected':''}>Agenda</option>
          <option value="week"${mode==='week'?' selected':''}>This week</option>
        </select></div>
      <div class="field"><label for="calMember">Person</label>
        <select id="calMember" data-filter="_calMember">
          <option value="all">Everyone</option>
          ${ppl.map(p => `<option value="${p.id}"${fMember===p.id?' selected':''}>${esc(p.name)}</option>`).join('')}
        </select></div>
    </div>`;

  let showConf = confirmed.filter(memberMatch).sort((a,b)=>a.date.localeCompare(b.date));
  if (mode === 'week') showConf = showConf.filter(e => daysFromToday(e.date) >= 0 && daysFromToday(e.date) <= 7);

  html += section('Confirmed commitments',
    showConf.length ? list(showConf.map(rowEvent)) : empty('No confirmed events for this filter.'));

  html += section('Proposed (not yet scheduled)',
    proposed.length ? list(proposed.map(rowEvent)) : empty('Nothing proposed.'));

  // overlaps relevant to current workspace people
  const overlaps = detectOverlaps();
  const relevant = [];
  for (const [pid, pairs] of overlaps)
    if (ppl.some(p => p.id === pid)) pairs.forEach(pr => relevant.push([pid, pr]));
  if (relevant.length) {
    html = `<div class="flag">⚠ ${relevant.length} schedule clash(es) detected — see Today for details.</div>` + html;
  }
  return html;
}

/* ---------- TASKS ---------- */
function renderTasks() {
  const fStatus = STATE._tStatus || 'open';
  const fOwner = STATE._tOwner || 'all';
  let ts = STATE.tasks.filter(t => inWorkspace(t.scope));
  if (fStatus === 'open') ts = ts.filter(t => t.status !== 'done');
  else if (fStatus === 'done') ts = ts.filter(t => t.status === 'done');
  if (fOwner !== 'all') ts = ts.filter(t => t.owner === fOwner);
  ts.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));

  const ppl = workspacePeople();
  let html = `<h2>Tasks &amp; responsibilities</h2>
    <div class="filters">
      <div class="field"><label for="tStatus">Show</label>
        <select id="tStatus" data-filter="_tStatus">
          <option value="open"${fStatus==='open'?' selected':''}>Open</option>
          <option value="all"${fStatus==='all'?' selected':''}>All</option>
          <option value="done"${fStatus==='done'?' selected':''}>Completed</option>
        </select></div>
      <div class="field"><label for="tOwner">Owner</label>
        <select id="tOwner" data-filter="_tOwner">
          <option value="all">Anyone</option>
          ${ppl.map(p => `<option value="${p.id}"${fOwner===p.id?' selected':''}>${esc(p.name)}</option>`).join('')}
        </select></div>
    </div>`;
  html += section('Tasks',
    ts.length ? list(ts.map(rowTask)) : empty('No tasks match this filter.'),
    `<button class="btn small" data-add="task">+ New task</button>`);
  return html;
}

/* ---------- MONEY ---------- */
function renderMoney() {
  if (isGroupWorkspace()) return renderSharedMoney();
  return renderHouseholdMoney();
}

function renderHouseholdMoney() {
  const w = activeWorkspace();
  const bills = STATE.bills.filter(b => b.scope === w);
  const budgets = STATE.budgets.filter(bg => bg.scope === w);

  const billTotal = bills.filter(b => b.status !== 'paid').reduce((s, b) => s + (+b.amount || 0), 0);
  const budgetTotal = budgets.reduce((s, b) => s + (+b.monthly || 0), 0);

  let html = `<h2>Money — <span class="muted">${esc(scopeName(w))}</span></h2>
    <div class="flag info">Household finances are private to this household and never shown in the shared family workspace.</div>`;

  // budgets
  const bgRows = budgets.map(bg => `<tr>
      <td>${esc(bg.category)}</td>
      <td class="num">${money(bg.monthly)}</td>
      <td class="num"><button class="btn small ghost" data-edit-budget="${bg.id}">Edit</button>
        <button class="btn small danger" data-del="budget:${bg.id}">Delete</button></td></tr>`).join('');
  html += section('Monthly budgets',
    budgets.length ? `<div class="table-wrap"><table class="data">
      <thead><tr><th>Category</th><th class="num">Monthly</th><th></th></tr></thead>
      <tbody>${bgRows}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${money(budgetTotal)}</td><td></td></tr></tfoot>
    </table></div>` : empty('No budgets set.'),
    `<button class="btn small" data-add="budget">+ Budget</button>`);

  // bills
  html += section('Bills',
    bills.length ? list(bills.sort((a,b)=>(a.due||'').localeCompare(b.due||'')).map(rowBill)) : empty('No bills recorded.'),
    `<button class="btn small" data-add="bill">+ Bill</button>`);
  html += `<p class="muted">Unpaid bills total: <strong>${money(billTotal)}</strong>.</p>`;
  return html;
}

function renderSharedMoney() {
  const xs = STATE.expenses.filter(x => x.scope === STATE.group.id);
  // Net settlement across all ACTUAL expenses
  const net = {}; // householdId -> net (positive = owed to them)
  STATE.group.households.forEach(h => net[h] = 0);
  xs.filter(x => x.phase === 'actual').forEach(x => {
    const { perHead } = expenseSplit(x);
    x.beneficiaries.forEach(b => { if (b !== x.payer) { net[b] -= perHead; net[x.payer] += perHead; } });
  });

  let html = `<h2>Shared family expenses</h2>
    <div class="flag info">These are shared across the extended family. Each household's own budgets/bills stay private to that household.</div>`;

  const rows = xs.map(x => {
    const { perHead } = expenseSplit(x);
    return `<tr>
      <td>${esc(x.title)}<br><span class="small muted">${esc(eventById(x.event)?.title || '')}</span></td>
      <td>${esc(hh(x.payer)?.name)}</td>
      <td class="num">${money(x.amount)}</td>
      <td class="num">${money(perHead)}</td>
      <td><span class="badge ${x.phase==='actual'?'confirmed':'todo'}">${esc(x.phase)}</span>
          ${x.settled ? '<span class="badge paid">settled</span>' : ''}</td>
      <td class="num"><button class="btn small ghost" data-edit-expense="${x.id}">Edit</button>
        <button class="btn small danger" data-del="expense:${x.id}">Delete</button></td>
    </tr>`;
  }).join('');

  html += section('Shared expenses',
    xs.length ? `<div class="table-wrap"><table class="data">
      <thead><tr><th>Item</th><th>Payer</th><th class="num">Amount</th><th class="num">Per head</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : empty('No shared expenses yet.'),
    `<button class="btn small" data-add="expense">+ Shared expense</button>`);

  const netRows = Object.entries(net).filter(([,v]) => Math.abs(v) > 0.001)
    .map(([h, v]) => `<li class="row-item"><div class="grow">${esc(hh(h)?.name)}</div>
      <div>${v > 0 ? 'is owed ' : 'owes '}<strong>${money(Math.abs(v))}</strong></div></li>`).join('');
  html += section('Net settlement (actual expenses only)',
    netRows ? list([netRows]) : empty('All settled or nothing actualised yet.'));
  return html;
}

/* ---------- PEOPLE & SETTINGS ---------- */
function renderPeople() {
  let html = `<h2>People &amp; settings</h2>`;

  html += `<section class="card"><h3>Households &amp; the shared group</h3>`;
  STATE.households.forEach(h => {
    const members = STATE.people.filter(p => p.household === h.id)
      .map(p => `${esc(p.name)} <span class="small muted">(${p.kind})</span>`).join(', ');
    html += `<p><strong>${esc(h.name)}:</strong> ${members || '<span class="muted">no members</span>'}</p>`;
  });
  html += `<p><strong>${esc(STATE.group.name)}:</strong> ${STATE.group.households.map(id => esc(hh(id).name)).join(', ')}</p>`;
  html += `</section>`;

  html += `<section class="card"><h3>Demonstration role switch</h3>
    <p class="muted">Switching the workspace at the top mimics the <em>intended</em> sharing rules — a household's calendar and finances are hidden from the shared family group. This is a demo only; it is <strong>not</strong> real authentication, and anyone can read this prototype's local data.</p></section>`;

  html += `<section class="card"><h3>Currency</h3>
    <div class="field"><label for="curSel">Display currency symbol</label>
      <select id="curSel">${['£','$','€','₹','¥','A$','C$'].map(c=>`<option${STATE.settings.currency===c?' selected':''}>${c}</option>`).join('')}</select></div>
  </section>`;

  html += `<section class="card"><h3>Local data (this browser only)</h3>
    <p class="muted">Data is stored in this browser's localStorage. It does not sync between people or devices, is not secure, and can be cleared by the browser. Keep real family information out of it.</p>
    <div class="btn-row">
      <button class="btn secondary" id="exportBtn">Export JSON</button>
      <button class="btn secondary" id="importBtn">Import JSON</button>
      <button class="btn danger" id="resetBtn">Reset to sample data</button>
    </div>
    <input type="file" id="importFile" accept="application/json" class="visually-hidden" />
  </section>`;
  return html;
}

/* =========================================================================
 * 7. Event wiring (delegated)
 * ========================================================================= */
function goView(view) { VIEW = view; EVENT_OPEN = null; render(); $('#main').focus(); }
function openEvent(id, subtab) { EVENT_OPEN = id; EVENT_SUBTAB = subtab || 'overview'; render(); $('#main').focus(); }

function wireView() {
  const v = $('#view');

  // quick-add + section add buttons
  $$('[data-add]', v).forEach(b => b.addEventListener('click', () => quickAdd(b.dataset.add)));

  // filters
  $$('[data-filter]', v).forEach(sel => sel.addEventListener('change', () => {
    STATE[sel.dataset.filter === 'fEventStatus' ? '_fEventStatus' : sel.dataset.filter] = sel.value;
    if (sel.dataset.filter === 'fEventStatus') STATE._fEventStatus = sel.value;
    render();
  }));

  // open event
  $$('[data-open-event]', v).forEach(b => b.addEventListener('click', () => openEvent(b.dataset.openEvent, b.dataset.subtab)));

  // task toggle / edit
  $$('[data-toggle-task]', v).forEach(c => c.addEventListener('change', () => toggleTask(c.dataset.toggleTask)));
  $$('[data-edit-task]', v).forEach(b => b.addEventListener('click', () => editTask(b.dataset.editTask)));

  // bills
  $$('[data-pay]', v).forEach(b => b.addEventListener('click', () => togglePay(b.dataset.pay)));
  $$('[data-edit-bill]', v).forEach(b => b.addEventListener('click', () => editBill(b.dataset.editBill)));
  $$('[data-edit-budget]', v).forEach(b => b.addEventListener('click', () => editBudget(b.dataset.editBudget)));
  $$('[data-edit-expense]', v).forEach(b => b.addEventListener('click', () => editExpense(b.dataset.editExpense)));
  $$('[data-settle]', v).forEach(b => b.addEventListener('click', () => toggleSettle(b.dataset.settle)));

  // deletes
  $$('[data-del]', v).forEach(b => b.addEventListener('click', () => doDelete(b.dataset.del)));

  // settings
  if (VIEW === 'people' && !EVENT_OPEN) wireSettings();
}

function wireEventDetail() {
  const v = $('#view');
  $('[data-back]', v)?.addEventListener('click', () => { EVENT_OPEN = null; render(); });
  $$('[data-subtab-btn]', v).forEach(b => b.addEventListener('click', () => { EVENT_SUBTAB = b.dataset.subtabBtn; render(); }));
  $$('[data-open-event]', v).forEach(b => b.addEventListener('click', () => openEvent(b.dataset.openEvent, b.dataset.subtab)));
  $$('[data-del]', v).forEach(b => b.addEventListener('click', () => doDelete(b.dataset.del)));
  $$('[data-toggle-task]', v).forEach(c => c.addEventListener('change', () => toggleTask(c.dataset.toggleTask)));
  $$('[data-edit-task]', v).forEach(b => b.addEventListener('click', () => editTask(b.dataset.editTask)));

  $('[data-edit-event]', v)?.addEventListener('click', () => editEvent(EVENT_OPEN));
  $('[data-confirm-event]', v)?.addEventListener('click', () => confirmEventDate(EVENT_OPEN));
  $('[data-cancel-event]', v)?.addEventListener('click', () => setEventStatus(EVENT_OPEN, 'cancelled'));
  $('[data-reopen-event]', v)?.addEventListener('click', () => setEventStatus(EVENT_OPEN, 'proposed'));
  $('[data-add-task-for]', v)?.addEventListener('click', () => addTask(EVENT_OPEN));
  $('[data-add-poll]', v)?.addEventListener('click', () => addPoll(EVENT_OPEN));
  $$('[data-vote]', v).forEach(b => b.addEventListener('click', () => votePoll(b.dataset.vote)));
  $$('[data-confirm-poll]', v).forEach(b => b.addEventListener('click', () => confirmPoll(b.dataset.confirmPoll)));
  $('[data-add-rsvp]', v)?.addEventListener('click', () => addRsvp(EVENT_OPEN));
  $$('[data-edit-rsvp]', v).forEach(b => b.addEventListener('click', () => editRsvp(b.dataset.editRsvp)));
  $('[data-add-con]', v)?.addEventListener('click', () => addContribution(EVENT_OPEN));
  $$('[data-edit-con]', v).forEach(b => b.addEventListener('click', () => editContribution(b.dataset.editCon)));
  $('[data-add-expense-for]', v)?.addEventListener('click', () => addExpense(EVENT_OPEN));
  $$('[data-edit-expense]', v).forEach(b => b.addEventListener('click', () => editExpense(b.dataset.editExpense)));
  $$('[data-settle]', v).forEach(b => b.addEventListener('click', () => toggleSettle(b.dataset.settle)));
}

function quickAdd(kind) {
  if (kind === 'task') addTask('');
  else if (kind === 'event') addEvent();
  else if (kind === 'bill') addBill();
  else if (kind === 'budget') addBudget();
  else if (kind === 'expense') addExpense('');
}

/* =========================================================================
 * 8. CRUD actions
 * ========================================================================= */
function peopleOptions(includeBlank = true) {
  const opts = workspacePeople().map(p => ({ value: p.id, label: p.name }));
  return includeBlank ? [{ value: '', label: '—' }].concat(opts) : opts;
}
function scopeForNew() { return activeWorkspace(); }

/* ----- Tasks ----- */
async function addTask(eventId) {
  const vals = await formDialog('New task', [
    { name: 'title', label: 'Task', required: true },
    { name: 'due', label: 'Due date', type: 'date', value: todayISO() },
    { name: 'priority', label: 'Priority', type: 'select', value: 'medium',
      options: ['low','medium','high'].map(x => ({ value: x, label: x })) },
    { name: 'owner', label: 'Owner', type: 'select', value: '', options: peopleOptions() },
  ], 'Add task');
  if (!vals) return;
  STATE.tasks.push({ id: uid('t'), scope: scopeForNew(), title: vals.title, due: vals.due,
    status: 'todo', priority: vals.priority, owner: vals.owner, event: eventId || '' });
  save(); render();
}
async function editTask(id) {
  const t = STATE.tasks.find(x => x.id === id); if (!t) return;
  const vals = await formDialog('Edit task', [
    { name: 'title', label: 'Task', required: true, value: t.title },
    { name: 'due', label: 'Due date', type: 'date', value: t.due },
    { name: 'priority', label: 'Priority', type: 'select', value: t.priority,
      options: ['low','medium','high'].map(x => ({ value: x, label: x })) },
    { name: 'owner', label: 'Owner', type: 'select', value: t.owner, options: peopleOptions() },
  ]);
  if (!vals) return;
  Object.assign(t, vals); save(); render();
}
function toggleTask(id) {
  const t = STATE.tasks.find(x => x.id === id); if (!t) return;
  t.status = t.status === 'done' ? 'todo' : 'done';
  save(); render();
}

/* ----- Events ----- */
function eventFields(e) {
  const isGroup = isGroupWorkspace();
  const f = [
    { name: 'title', label: 'Event title', required: true, value: e?.title || '' },
    { name: 'status', label: 'Status', type: 'select', value: e?.status || (isGroup ? 'proposed' : 'confirmed'),
      options: ['proposed','confirmed','cancelled'].map(x => ({ value: x, label: x })) },
    { name: 'date', label: 'Start (date & time)', type: 'datetime-local',
      value: e?.date ? e.date.slice(0,16) : '', hint: 'leave blank while proposed' },
    { name: 'endDate', label: 'End (date & time)', type: 'datetime-local', value: e?.endDate ? e.endDate.slice(0,16) : '' },
    { name: 'location', label: 'Location', value: e?.location || '' },
    { name: 'notes', label: 'Notes', type: 'textarea', value: e?.notes || '' },
  ];
  if (!isGroup) {
    f.push({ name: 'driver', label: 'Driver / lead', type: 'select', value: e?.driver || '', options: peopleOptions() });
    f.push({ name: 'backup', label: 'Backup', type: 'select', value: e?.backup || '', options: peopleOptions() });
    f.push({ name: 'buffer', label: 'Travel buffer (min)', type: 'number', min: 0, value: e?.buffer ?? 0 });
  }
  return f;
}
async function addEvent() {
  const vals = await formDialog('New event', eventFields(null), 'Add event');
  if (!vals) return;
  if (vals.status === 'confirmed' && !vals.date) { flashBanner('A confirmed event needs a start date/time.', 'warn'); }
  STATE.events.push({ id: uid('ev'), scope: scopeForNew(), tz: 'local', editor: activeWorkspace(), ...vals });
  save(); render();
}
async function editEvent(id) {
  const e = eventById(id); if (!e) return;
  const vals = await formDialog('Edit event', eventFields(e));
  if (!vals) return;
  Object.assign(e, vals); save(); render();
}
function setEventStatus(id, status) {
  const e = eventById(id); if (!e) return;
  e.status = status; save(); render();
}
async function confirmEventDate(id) {
  const e = eventById(id); if (!e) return;
  const vals = await formDialog('Confirm date', [
    { name: 'date', label: 'Confirmed start', type: 'datetime-local', required: true, value: e.date ? e.date.slice(0,16) : '' },
    { name: 'endDate', label: 'End', type: 'datetime-local', value: e.endDate ? e.endDate.slice(0,16) : '' },
  ], 'Confirm');
  if (!vals) return;
  e.date = vals.date; e.endDate = vals.endDate; e.status = 'confirmed';
  save(); render();
  flashBanner('Date confirmed and now visible as a scheduled commitment.', 'info');
}

/* ----- Poll ----- */
async function addPoll(eventId) {
  const vals = await formDialog('Create date poll', [
    { name: 'o1', label: 'Option 1 (date)', type: 'date', required: true, value: todayISO() },
    { name: 'o2', label: 'Option 2 (date)', type: 'date', value: '' },
    { name: 'o3', label: 'Option 3 (date)', type: 'date', value: '' },
  ], 'Create poll');
  if (!vals) return;
  const options = [vals.o1, vals.o2, vals.o3].filter(Boolean);
  STATE.polls.push({ id: uid('poll'), event: eventId, options, responses: [] });
  save(); render();
}
async function votePoll(data) {
  const [eventId, hId] = data.split(':');
  const poll = STATE.polls.find(p => p.event === eventId); if (!poll) return;
  const existing = poll.responses.find(r => r.household === hId);
  const fields = poll.options.map((opt, i) => ({
    name: 'opt' + i, label: fmtDate(opt), type: 'select',
    value: existing?.avail[opt] || 'maybe',
    options: ['yes','maybe','no'].map(x => ({ value: x, label: x })),
  }));
  const vals = await formDialog(`${hh(hId).name} availability`, fields, 'Save availability');
  if (!vals) return;
  const avail = {};
  poll.options.forEach((opt, i) => avail[opt] = vals['opt' + i]);
  if (existing) existing.avail = avail;
  else poll.responses.push({ household: hId, avail });
  save(); render();
}
async function confirmPoll(data) {
  const idx = data.indexOf(':');
  const eventId = data.slice(0, idx), date = data.slice(idx + 1);
  const ok = await confirmDialog(`Confirm ${fmtDate(date)} as the scheduled date? This turns the proposal into a commitment.`, 'Confirm date');
  if (!ok) return;
  const e = eventById(eventId);
  e.date = date + 'T12:00'; e.status = 'confirmed';
  save(); render();
  flashBanner('Date confirmed from poll.', 'info');
}

/* ----- RSVP ----- */
async function addRsvp(eventId) {
  const vals = await formDialog('Add / update RSVP', [
    { name: 'household', label: 'Household', type: 'select', required: true,
      value: STATE.group.households[0], options: STATE.group.households.map(h => ({ value: h, label: hh(h).name })) },
    { name: 'response', label: 'Response', type: 'select', value: 'yes',
      options: ['yes','maybe','no'].map(x => ({ value: x, label: x })) },
    { name: 'adults', label: 'Adults', type: 'number', min: 0, value: 1 },
    { name: 'children', label: 'Children', type: 'number', min: 0, value: 0 },
    { name: 'note', label: 'Note', value: '' },
  ], 'Save RSVP');
  if (!vals) return;
  const ex = STATE.rsvps.find(r => r.event === eventId && r.household === vals.household);
  if (ex) Object.assign(ex, vals);
  else STATE.rsvps.push({ id: uid('rsvp'), event: eventId, ...vals });
  save(); render();
}
async function editRsvp(id) {
  const r = STATE.rsvps.find(x => x.id === id); if (!r) return;
  const vals = await formDialog('Edit RSVP', [
    { name: 'response', label: 'Response', type: 'select', value: r.response,
      options: ['yes','maybe','no'].map(x => ({ value: x, label: x })) },
    { name: 'adults', label: 'Adults', type: 'number', min: 0, value: r.adults },
    { name: 'children', label: 'Children', type: 'number', min: 0, value: r.children },
    { name: 'note', label: 'Note', value: r.note },
  ]);
  if (!vals) return;
  Object.assign(r, vals); save(); render();
}

/* ----- Contribution ----- */
async function addContribution(eventId) {
  const vals = await formDialog('Add contribution', [
    { name: 'household', label: 'Household', type: 'select', required: true,
      value: STATE.group.households[0], options: STATE.group.households.map(h => ({ value: h, label: hh(h).name })) },
    { name: 'kind', label: 'Type', type: 'select', value: 'food',
      options: ['food','supply','financial','task'].map(x => ({ value: x, label: x })) },
    { name: 'detail', label: 'Detail', required: true },
    { name: 'status', label: 'Status', type: 'select', value: 'planned',
      options: ['planned','committed'].map(x => ({ value: x, label: x })) },
  ], 'Add');
  if (!vals) return;
  STATE.contributions.push({ id: uid('con'), event: eventId, ...vals });
  save(); render();
}
async function editContribution(id) {
  const c = STATE.contributions.find(x => x.id === id); if (!c) return;
  const vals = await formDialog('Edit contribution', [
    { name: 'kind', label: 'Type', type: 'select', value: c.kind,
      options: ['food','supply','financial','task'].map(x => ({ value: x, label: x })) },
    { name: 'detail', label: 'Detail', required: true, value: c.detail },
    { name: 'status', label: 'Status', type: 'select', value: c.status,
      options: ['planned','committed'].map(x => ({ value: x, label: x })) },
  ]);
  if (!vals) return;
  Object.assign(c, vals); save(); render();
}

/* ----- Bills / budgets ----- */
async function addBill() {
  const vals = await formDialog('New bill', [
    { name: 'title', label: 'Bill name', required: true },
    { name: 'category', label: 'Category', value: 'Utilities' },
    { name: 'amount', label: 'Amount', type: 'number', min: 0, step: '0.01', required: true, value: 0 },
    { name: 'due', label: 'Due date', type: 'date', value: todayISO() },
    { name: 'status', label: 'Status', type: 'select', value: 'due',
      options: ['due','paid'].map(x => ({ value: x, label: x })) },
  ], 'Add bill');
  if (!vals) return;
  STATE.bills.push({ id: uid('b'), scope: scopeForNew(), ...vals });
  save(); render();
}
async function editBill(id) {
  const b = STATE.bills.find(x => x.id === id); if (!b) return;
  const vals = await formDialog('Edit bill', [
    { name: 'title', label: 'Bill name', required: true, value: b.title },
    { name: 'category', label: 'Category', value: b.category },
    { name: 'amount', label: 'Amount', type: 'number', min: 0, step: '0.01', required: true, value: b.amount },
    { name: 'due', label: 'Due date', type: 'date', value: b.due },
    { name: 'status', label: 'Status', type: 'select', value: b.status,
      options: ['due','paid'].map(x => ({ value: x, label: x })) },
  ]);
  if (!vals) return;
  Object.assign(b, vals); save(); render();
}
function togglePay(id) {
  const b = STATE.bills.find(x => x.id === id); if (!b) return;
  b.status = b.status === 'paid' ? 'due' : 'paid';
  save(); render();
}
async function addBudget() {
  const vals = await formDialog('New budget', [
    { name: 'category', label: 'Category', required: true },
    { name: 'monthly', label: 'Monthly amount', type: 'number', min: 0, step: '0.01', required: true, value: 0 },
  ], 'Add budget');
  if (!vals) return;
  STATE.budgets.push({ id: uid('bg'), scope: scopeForNew(), ...vals });
  save(); render();
}
async function editBudget(id) {
  const bg = STATE.budgets.find(x => x.id === id); if (!bg) return;
  const vals = await formDialog('Edit budget', [
    { name: 'category', label: 'Category', required: true, value: bg.category },
    { name: 'monthly', label: 'Monthly amount', type: 'number', min: 0, step: '0.01', required: true, value: bg.monthly },
  ]);
  if (!vals) return;
  Object.assign(bg, vals); save(); render();
}

/* ----- Shared expenses ----- */
async function addExpense(eventId) {
  const groupEvents = STATE.events.filter(e => e.scope === STATE.group.id);
  const benFields = STATE.group.households.map(h => ({
    name: 'ben_' + h, label: 'Include ' + hh(h).name, type: 'checkbox', value: true,
  }));
  const vals = await formDialog('New shared expense', [
    { name: 'title', label: 'Item', required: true },
    { name: 'event', label: 'Linked event', type: 'select', value: eventId || (groupEvents[0]?.id || ''),
      options: [{ value: '', label: '— none —' }].concat(groupEvents.map(e => ({ value: e.id, label: e.title }))) },
    { name: 'payer', label: 'Paid by', type: 'select', required: true, value: STATE.group.households[0],
      options: STATE.group.households.map(h => ({ value: h, label: hh(h).name })) },
    { name: 'amount', label: 'Amount', type: 'number', min: 0, step: '0.01', required: true, value: 0 },
    { name: 'phase', label: 'Phase', type: 'select', value: 'planned',
      options: ['planned','committed','actual'].map(x => ({ value: x, label: x })) },
    ...benFields,
  ], 'Add expense');
  if (!vals) return;
  const beneficiaries = STATE.group.households.filter(h => vals['ben_' + h]);
  if (!beneficiaries.length) { flashBanner('Pick at least one household to share the cost.', 'warn'); return; }
  STATE.expenses.push({ id: uid('x'), scope: STATE.group.id, title: vals.title, event: vals.event,
    payer: vals.payer, amount: vals.amount, phase: vals.phase, beneficiaries, settled: false });
  save(); render();
}
async function editExpense(id) {
  const x = STATE.expenses.find(e => e.id === id); if (!x) return;
  const benFields = STATE.group.households.map(h => ({
    name: 'ben_' + h, label: 'Include ' + hh(h).name, type: 'checkbox', value: x.beneficiaries.includes(h),
  }));
  const vals = await formDialog('Edit shared expense', [
    { name: 'title', label: 'Item', required: true, value: x.title },
    { name: 'payer', label: 'Paid by', type: 'select', required: true, value: x.payer,
      options: STATE.group.households.map(h => ({ value: h, label: hh(h).name })) },
    { name: 'amount', label: 'Amount', type: 'number', min: 0, step: '0.01', required: true, value: x.amount },
    { name: 'phase', label: 'Phase', type: 'select', value: x.phase,
      options: ['planned','committed','actual'].map(p => ({ value: p, label: p })) },
    ...benFields,
  ]);
  if (!vals) return;
  const beneficiaries = STATE.group.households.filter(h => vals['ben_' + h]);
  if (!beneficiaries.length) { flashBanner('Pick at least one household.', 'warn'); return; }
  x.title = vals.title; x.payer = vals.payer; x.amount = vals.amount; x.phase = vals.phase; x.beneficiaries = beneficiaries;
  save(); render();
}
function toggleSettle(id) {
  const x = STATE.expenses.find(e => e.id === id); if (!x) return;
  x.settled = !x.settled; save(); render();
}

/* =========================================================================
 * 9. Delete (with confirm + undo) and settings wiring
 * ========================================================================= */
const DEL_MAP = {
  task: { arr: 'tasks', label: 'task' },
  event: { arr: 'events', label: 'event' },
  bill: { arr: 'bills', label: 'bill' },
  budget: { arr: 'budgets', label: 'budget' },
  expense: { arr: 'expenses', label: 'shared expense' },
  rsvp: { arr: 'rsvps', label: 'RSVP' },
  con: { arr: 'contributions', label: 'contribution' },
};
async function doDelete(token) {
  const [type, id] = token.split(':');
  const cfg = DEL_MAP[type]; if (!cfg) return;
  const arr = STATE[cfg.arr];
  const idx = arr.findIndex(r => r.id === id);
  if (idx < 0) return;
  const label = arr[idx].title || arr[idx].detail || cfg.label;
  const ok = await confirmDialog(`Delete this ${cfg.label}: “${label}”? You can undo for a few seconds.`, 'Delete');
  if (!ok) return;
  const [removed] = arr.splice(idx, 1);
  let alsoRemoved = [];
  // cascade: deleting an event removes its linked poll/rsvp/contributions/expenses
  if (type === 'event') {
    ['polls','rsvps','contributions','expenses'].forEach(k => {
      STATE[k] = STATE[k].filter(r => {
        if (r.event === id) { alsoRemoved.push([k, r]); return false; }
        return true;
      });
    });
    if (EVENT_OPEN === id) EVENT_OPEN = null;
  }
  save(); render();
  showUndo(`Deleted ${cfg.label}.`, () => {
    arr.splice(Math.min(idx, arr.length), 0, removed);
    alsoRemoved.forEach(([k, r]) => STATE[k].push(r));
  });
}

function wireSettings() {
  const v = $('#view');
  $('#curSel', v)?.addEventListener('change', e => { STATE.settings.currency = e.target.value; save(); render(); });

  $('#exportBtn', v)?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(STATE, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'family-command-center-sample.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('#importBtn', v)?.addEventListener('click', () => $('#importFile', v).click());
  $('#importFile', v)?.addEventListener('change', e => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data.households || !data.group || !data.events)
          throw new Error('Missing expected keys');
        STATE = data;
        if (!STATE.settings) STATE.settings = { currency: '£', activeWorkspace: STATE.households[0].id, hiddenModules: [] };
        save(); render();
        flashBanner('Imported data successfully.', 'info');
      } catch (err) {
        flashBanner('Import failed: ' + err.message + '. File must be a valid export from this app.', 'danger');
      }
    };
    reader.onerror = () => flashBanner('Could not read that file.', 'danger');
    reader.readAsText(file);
  });
  $('#resetBtn', v)?.addEventListener('click', async () => {
    const ok = await confirmDialog('Reset everything to the fictional sample data? This clears your local changes.', 'Reset');
    if (!ok) return;
    STATE = seedData(); save(); render();
    flashBanner('Reset to sample data.', 'info');
  });
}

/* =========================================================================
 * 10. Global wiring + boot
 * ========================================================================= */
$('#workspaceSelect').addEventListener('change', e => {
  STATE.settings.activeWorkspace = e.target.value;
  EVENT_OPEN = null;
  // if current view is money in group mode, that's fine; reset event filter
  save(); render();
});

$$('.tabbar button').forEach(b => b.addEventListener('click', () => goView(b.dataset.view)));

// close dialogs on Escape handled natively; ensure [data-close] always closes
document.addEventListener('click', e => {
  const btn = e.target.closest('dialog [data-close]');
  if (btn) { const d = btn.closest('dialog'); if (d?.open) d.close(); }
});

load();
render();
