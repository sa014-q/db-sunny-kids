import {
  boot, h, mount, L, GET, POST, params, qs, pageHead, panel, emptyState, btn, select, input, field, lbl, fmtTime, fmtLongDate, todayISO, addDays,
  toast, errorNotice, humanError, plural, weekdayOf,
  OPEN_TIME, CLOSE_TIME,
} from '../app.js';
import { attendanceMonth, attendanceMonthCsv, printBtn } from '../attmonth.js';

const STATUSES = ['present', 'sick', 'excused', 'unexcused'];
const SHORT = { present: L('Пришёл', 'Present'), sick: L('Болеет', 'Sick'), excused: L('Не пришёл, есть причина', 'Absent, excused'), unexcused: L('Не пришёл без причины', 'Absent, no reason') };

boot('attendance', async ({ main, role }) => {
  const g = await GET('/api/groups');
  const groups = role === 'teacher' ? g : g.groups;
  const teacher = role === 'teacher';
  const title = teacher ? L('Отметить детей', 'Take attendance') : L('Посещаемость', 'Attendance');
  if (!groups.length) { main.append(pageHead({ title }), panel(emptyState(L('У вас нет групп', 'You have no groups'), L('Попросите администратора назначить вас в группу.', 'Ask the administrator to assign you to a group.')))); return; }

  let groupId = Number(params().get('group'));
  if (!groups.some((x) => x.group_id === groupId)) groupId = groups[0].group_id;
  let date = params().get('date') || todayISO();
  if (date > todayISO()) date = todayISO();
  let view = params().get('view') === 'month' ? 'month' : 'day';
  let month = params().get('month') || date.slice(0, 7);
  let rows = [];
  const open = new Set();

  const gsel = select('group', groups.map((x) => ({ value: x.group_id, label: x.group_name })));
  gsel.value = String(groupId);
  gsel.setAttribute('aria-label', L('Группа', 'Group'));
  const dateIn = input('date', { type: 'date', value: date, max: todayISO() });
  dateIn.setAttribute('aria-label', L('Дата', 'Date'));
  const dayLabel = h('strong');
  const body = h('div');

  const sync = () => history.replaceState(null, '', view === 'month' ? `attendance.html?view=month&group=${groupId}&month=${month}` : `attendance.html?group=${groupId}&date=${date}`);
  const setDate = (d) => { date = d > todayISO() ? todayISO() : d; dateIn.value = date; sync(); load(); };
  gsel.addEventListener('change', () => { groupId = Number(gsel.value); sync(); load(); });
  dateIn.addEventListener('change', () => { if (dateIn.value) setDate(dateIn.value); });
  const monthIn = h('input', { class: 'input', type: 'month', value: month, max: todayISO().slice(0, 7), 'aria-label': L('Месяц', 'Month') });
  monthIn.addEventListener('change', () => { if (monthIn.value) { month = monthIn.value; sync(); load(); } });
  const groupName = () => (groups.find((x) => x.group_id === groupId) || {}).group_name || '';

  const tools = h('div', { class: 'toolbar' });
  const sub = h('p', { class: 'page-sub' });
  const switcher = () => h('div', { style: { display: 'flex', gap: '6px' } },
    btn(L('День', 'Day'), () => { if (view !== 'day') { view = 'day'; sync(); load(); } }, { kind: view === 'day' ? 'primary' : '' }),
    btn(L('Табель за месяц', 'Month sheet'), () => { if (view !== 'month') { view = 'month'; month = date.slice(0, 7); monthIn.value = month; sync(); load(); } }, { kind: view === 'month' ? 'primary' : '' }));
  function drawTools() {
    sub.textContent = view === 'month'
      ? L('Весь месяц одной таблицей: нажмите на клетку и выберите отметку — она сохранится сразу.', 'The whole month in one table: click a cell and choose a mark, it is saved at once.')
      : L('Нажмите на нужную кнопку рядом с именем ребёнка, потом «Сохранить».', 'Tap the right button next to each child, then “Save”.');
    mount(tools, switcher(),
      groups.length > 1 ? gsel : h('strong', { style: { fontSize: '19px' } }, groups[0].group_name),
      h('span', { class: 'grow' }),
      ...(view === 'month'
        ? [attendanceMonthCsv(groupId, month), printBtn(), monthIn]
        : [btn(L('← Вчера', '← Previous day'), () => setDate(addDays(date, -1))), dateIn,
          date === todayISO() ? null : btn(L('Сегодня', 'Today'), () => setDate(todayISO()))]));
  }

  const head = pageHead({ title });
  main.append(head, tools, body);
  head.querySelector('.page-title').after(sub);

  const isDirty = (r) => r.cur.status && (r.cur.status !== r.orig.status || r.cur.arrival !== r.orig.arrival || r.cur.departure !== r.orig.departure || r.cur.note !== r.orig.note);

  function draw() {
    const count = (s) => rows.filter((r) => r.cur.status === s).length;
    const unmarked = rows.filter((r) => !r.cur.status).length;
    const dirty = rows.filter(isDirty).length;
    const isWeekend = weekdayOf(date) >= 5;
    const day = fmtLongDate(date);
    dayLabel.textContent = day.charAt(0).toUpperCase() + day.slice(1);

    if (!rows.length) {
      mount(body, panel(emptyState(L('В этот день в группе не было детей', 'No children in this group on that day'), L('Ребёнок появляется в списке с даты зачисления в группу.', 'A child appears from the day of enrolment.'))));
      return;
    }

    if (unmarked === rows.length) {
      mount(body,
        h('div', { class: 'panel panel--pad', style: { display: 'grid', gap: '14px', justifyItems: 'start' } },
          h('div', { style: { fontSize: '19px' } }, dayLabel),
          isWeekend ? h('div', { class: 'notice notice--warn' }, L('Это выходной день. Обычно в выходные отмечать не нужно.', 'This is a day off. Usually no attendance is needed.')) : null,
          h('p', null, L(`В группе ${rows.length} ${plural(rows.length, 'ребёнок', 'ребёнка', 'детей')}. Сначала всем поставится «Пришёл», потом вы отметите только тех, кого нет.`,
            `${rows.length} children. Everyone is set to “Present” first, then you mark only those who are absent.`)),
          btn(L('Начать отметку', 'Start'), async (e) => {
            const b = e.currentTarget; b.disabled = true;
            try { await POST('/api/attendance/open', { group_id: groupId, date }); await load(); }
            catch (err) { b.disabled = false; toast(humanError(err).text, { tone: 'bad', ms: 7000 }); }
          }, { kind: 'primary' })),
        h('div', { class: 'section' }, h('div', { class: 'att' }, rows.map((r) => h('div', { class: 'att-row' }, h('div', { class: 'att-name' }, r.child_name), h('span', { class: 'muted' }, L('не отмечен', 'not marked')))))));
      body.querySelector('.btn--primary').classList.add('btn--big');
      return;
    }

    const list = rows.map((r) => {
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': r.child_name },
        STATUSES.map((s) => h('button', { type: 'button', 'data-s': s, 'aria-pressed': r.cur.status === s ? 'true' : 'false', onclick: () => {
          r.cur.status = s;
          if (s !== 'present') { r.cur.arrival = ''; r.cur.departure = ''; }
          draw();
        } }, SHORT[s])));
      const present = r.cur.status === 'present';
      const extra = r.cur.arrival || r.cur.departure || r.cur.note;
      const showMore = open.has(r.child_id);
      const timeField = (key, label) => {
        const el = h('input', { class: 'input input--time', type: 'time', value: r.cur[key], disabled: !present, min: OPEN_TIME, max: CLOSE_TIME, title: L('Сад работает с 07:30 до 18:00', 'Open 07:30–18:00') });
        el.addEventListener('change', () => { r.cur[key] = el.value; refresh(); });
        return field(label, el);
      };
      const note = h('input', { class: 'input', type: 'text', value: r.cur.note, maxlength: 200, placeholder: L('Например: мама позвонила, температура', 'e.g. mother called, fever') });
      note.addEventListener('input', () => { r.cur.note = note.value; refresh(); });
      return h('div', { class: 'att-row' + (isDirty(r) ? ' is-changed' : ''), 'data-child': r.child_id },
        h('div', { class: 'att-name' }, r.child_name,
          h('small', null, extra ? [r.cur.arrival ? `${L('пришёл', 'in')} ${r.cur.arrival}` : '', r.cur.departure ? `${L('ушёл', 'out')} ${r.cur.departure}` : '', r.cur.note].filter(Boolean).join(' · ') : '',
            ' ', h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => { if (open.has(r.child_id)) open.delete(r.child_id); else open.add(r.child_id); draw(); } },
              showMore ? L('Скрыть', 'Hide') : L('Время и заметка', 'Time and note')))),
        seg,
        showMore ? h('div', { class: 'att-more' }, timeField('arrival', L('Пришёл в', 'Arrived at')), timeField('departure', L('Ушёл в', 'Left at')), h('label', { class: 'field wide' }, h('span', { class: 'field__label' }, L('Заметка', 'Note')), note)) : null);
    });

    const saveBtn = btn(L('Сохранить', 'Save'), save, { kind: 'primary', disabled: !dirty });
    saveBtn.id = 'saveBtn';
    saveBtn.classList.add('btn--big');
    const info = h('span', { id: 'saveInfo', class: 'muted' }, dirty ? L(`Изменено: ${dirty}`, `Changed: ${dirty}`) : L('Изменений нет', 'No changes'));
    mount(body,
      h('div', { class: 'toolbar', style: { fontSize: '17px' } }, dayLabel, h('span', { class: 'grow' }),
        h('span', null, `${L('Пришли', 'Present')}: `, h('b', null, count('present')), '   ', `${L('Болеют', 'Sick')}: `, h('b', null, count('sick')), '   ',
          `${L('Нет', 'Absent')}: `, h('b', null, count('excused') + count('unexcused')))),
      unmarked ? h('div', { class: 'notice notice--info', style: { marginBottom: '14px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' } },
        h('span', { class: 'grow' }, L(`${unmarked} ${plural(unmarked, 'ребёнок без отметки', 'ребёнка без отметки', 'детей без отметки')} (например, зачислены сегодня).`, `${unmarked} children without a mark.`)),
        btn(L('Поставить им «Пришёл»', 'Mark them present'), async () => { try { await POST('/api/attendance/open', { group_id: groupId, date }); await load(); } catch (err) { toast(humanError(err).text, { tone: 'bad', ms: 7000 }); } })) : null,
      h('div', { class: 'att' }, list),
      h('div', { class: 'savebar' }, saveBtn, info, h('span', { class: 'grow' }),
        btn(L('Отменить изменения', 'Discard changes'), () => { rows.forEach((r) => { r.cur = { ...r.orig }; }); draw(); }, { disabled: !dirty, kind: 'ghost' })));
  }

  function refresh() {
    const n = rows.filter(isDirty).length;
    const b = document.getElementById('saveBtn'); if (b) b.disabled = !n;
    const i = document.getElementById('saveInfo'); if (i) i.textContent = n ? L(`Изменено: ${n}`, `Changed: ${n}`) : L('Изменений нет', 'No changes');
    document.querySelectorAll('.att-row[data-child]').forEach((el) => { const r = rows.find((x) => String(x.child_id) === el.dataset.child); el.classList.toggle('is-changed', !!r && isDirty(r)); });
  }

  async function save() {
    const items = rows.filter(isDirty).map((r) => ({ child_id: r.child_id, status: r.cur.status, arrival: r.cur.arrival || null, departure: r.cur.departure || null, note: r.cur.note || null }));
    if (!items.length) return;
    const b = document.getElementById('saveBtn'); if (b) b.disabled = true;
    try {
      const res = await POST('/api/attendance/mark-many', { group_id: groupId, date, items });
      const bad = res.filter((x) => !x.ok);
      if (!bad.length) toast(L('Сохранено', 'Saved'), { detail: L(`Отметок: ${items.length}`, `Marks: ${items.length}`) });
      await load();
      if (bad.length) {
        const names = bad.map((x) => { const r = rows.find((q) => q.child_id === x.child_id); return `${r ? r.child_name : x.child_id}: ${humanError({ info: { message: x.error } }).text}`; });
        body.prepend(h('div', { class: 'notice notice--bad', role: 'alert', style: { marginBottom: '14px' } }, h('strong', null, L('Не сохранилось:', 'Not saved:')), ...names.map((n) => h('div', null, n))));
      }
    } catch (err) { if (b) b.disabled = false; body.prepend(errorNotice(err)); }
  }

  async function load() {
    drawTools();
    if (view === 'month') { await attendanceMonth(body, { groupId, month, groupName: groupName() }); return; }
    mount(body, h('div', { class: 'loading' }, L('Загрузка…', 'Loading…')));
    const data = await GET('/api/attendance' + qs({ group: groupId, date }));
    rows = data.map((r) => {
      const orig = { status: r.status || null, arrival: fmtTime(r.arrival_time), departure: fmtTime(r.departure_time), note: r.note || '' };
      return { ...r, orig, cur: { ...orig } };
    });
    draw();
  }
  await load();
});
