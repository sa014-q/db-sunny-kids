import {
  h, mount, L, GET, POST, qs, btn, input, field, chip, statusChip, lbl, fmtDate, fmtTime, fmtLongDate, fmtMonth, todayISO, addDays, weekdayOf,
  toast, errorNotice, humanError, plural, panel, emptyState, pickMenu, csvBtn,
} from './app.js';
import { recalcPayroll } from './recalc.js';

const STATUSES = ['present', 'late', 'absent'];
const LABEL = { present: L('Вышел', 'Came'), late: L('Опоздал', 'Late'), absent: L('Прогул', 'Absent') };
const CODE = {
  present: L('Я', 'P'), late: L('О', 'L'), absent: L('П', 'X'),
  sick: L('Б', 'S'), vacation: L('ОТ', 'V'), unpaid: L('ДО', 'U'), study: L('У', 'St'),
};
const LEGEND = [
  ['present', L('вышел', 'came')], ['late', L('опоздал', 'late')], ['absent', L('прогул — не оплачивается', 'absent — unpaid')],
  ['sick', L('больничный', 'sick')], ['vacation', L('отпуск', 'vacation')], ['unpaid', L('за свой счёт — не оплачивается', 'unpaid leave')], ['study', L('учебный', 'study')],
];

export function timesheetTab(body, startParams, { base = 'staff.html?tab=timesheet&' } = {}) {
  let mode = startParams.get('view') === 'month' ? 'month' : 'day';
  let date = startParams.get('date') || todayISO();
  if (date > todayISO()) date = todayISO();
  let month = startParams.get('month') || todayISO().slice(0, 7);
  const sync = () => history.replaceState(null, '', mode === 'day' ? `${base}date=${date}` : `${base}view=month&month=${month}`);
  const recalcBtn = (m) => btn(L('Пересчитать зарплату', 'Recalculate payroll'), () => recalcPayroll(m), { title: L('Полный пересчёт зарплаты за месяц по табелю', 'Full payroll recalculation for the month') });
  const switcher = () => h('div', { style: { display: 'flex', gap: '6px' } },
    btn(L('День', 'Day'), () => { mode = 'day'; sync(); render(); }, { kind: mode === 'day' ? 'primary' : '' }),
    btn(L('Месяц', 'Month'), () => { mode = 'month'; sync(); render(); }, { kind: mode === 'month' ? 'primary' : '' }));

  async function day() {
    const rows = (await GET('/api/staff-attendance' + qs({ date }))).map((r) => {
      const orig = { status: r.status || null, arrival: fmtTime(r.arrival_time), note: r.note || '' };
      return { ...r, orig, cur: { ...orig } };
    });
    const dateIn = input('date', { type: 'date', value: date, max: todayISO() });
    dateIn.addEventListener('change', () => { if (dateIn.value) { date = dateIn.value > todayISO() ? todayISO() : dateIn.value; sync(); render(); } });
    const isDirty = (r) => r.cur.status && (r.cur.status !== r.orig.status || r.cur.arrival !== r.orig.arrival || r.cur.note !== r.orig.note);
    const working = rows.filter((r) => !r.leave_type && (r.works || r.status));
    const shiftInfo = (r) => (r.shift_code ? ` · ${r.shift_name} ${fmtTime(r.shift_start)}–${fmtTime(r.shift_end)}${r.shift_group ? ' · ' + r.shift_group : ''}` : '');
    const closed = rows.some((r) => r.closed);
    const out = h('div');

    const save = async (b) => {
      const items = rows.filter(isDirty).map((r) => ({ staff_id: r.staff_id, status: r.cur.status, arrival: r.cur.arrival || null, note: r.cur.note || null }));
      if (!items.length) return;
      b.disabled = true;
      try {
        const res = await POST('/api/staff-attendance/mark-many', { date, items });
        const bad = res.filter((x) => !x.ok);
        if (!bad.length) toast(L('Табель сохранён', 'Timesheet saved'), { detail: L('Чтобы зарплата учла изменения, нажмите «Пересчитать зарплату».', 'Press “Recalculate payroll” to update the payroll.') });
        await render();
        if (bad.length) body.prepend(h('div', { class: 'notice notice--bad', style: { marginBottom: '14px' } }, h('strong', null, L('Не сохранилось:', 'Not saved:')),
          ...bad.map((x) => h('div', null, `${(rows.find((r) => r.staff_id === x.staff_id) || {}).staff_name}: ${humanError({ info: { message: x.error } }).text}`))));
      } catch (e) { b.disabled = false; body.prepend(errorNotice(e)); }
    };

    const draw = () => {
      const dirty = rows.filter(isDirty).length;
      const unmarked = working.filter((r) => !r.cur.status).length;
      const count = (s) => rows.filter((r) => r.cur.status === s).length;
      const d = fmtLongDate(date);
      const list = rows.map((r) => {
        if (r.leave_type) {
          return h('div', { class: 'att-row' }, h('div', { class: 'att-name' }, r.staff_name, h('small', null, r.position)),
            h('div', null, statusChip('leaveType', r.leave_type), ' ', h('span', { class: 'muted small' }, L(`до ${fmtDate(r.leave_until)}`, `until ${fmtDate(r.leave_until)}`))));
        }
        if (!r.works && !r.cur.status && !r.showOff) {
          return h('div', { class: 'att-row' }, h('div', { class: 'att-name' }, r.staff_name, h('small', null, r.position)),
            h('div', null, chip(L('Выходной по графику', 'Day off by the roster')), ' ',
              btn(L('Всё же вышел', 'Came anyway'), () => { r.showOff = true; draw(); }, { small: true, kind: 'ghost', disabled: closed })));
        }
        const seg = h('div', { class: 'seg', role: 'group', 'aria-label': r.staff_name },
          STATUSES.map((s) => h('button', { type: 'button', 'data-s': s === 'late' ? 'sick' : s === 'absent' ? 'unexcused' : 'present', 'aria-pressed': r.cur.status === s ? 'true' : 'false', disabled: closed,
            onclick: () => { r.cur.status = s; if (s === 'absent') r.cur.arrival = ''; draw(); } }, LABEL[s])));
        let more = null;
        if (r.cur.status === 'late' || r.cur.status === 'absent') {
          const note = h('input', { class: 'input', type: 'text', value: r.cur.note, maxlength: 200, disabled: closed,
            placeholder: r.cur.status === 'late' ? L('Причина опоздания', 'Reason for being late') : L('Например: не вышел, не предупредил', 'e.g. did not come, no notice') });
          note.addEventListener('input', () => { r.cur.note = note.value; refresh(); });
          const time = h('input', { class: 'input input--time', type: 'time', value: r.cur.arrival, disabled: closed });
          time.addEventListener('change', () => { r.cur.arrival = time.value; refresh(); });
          more = h('div', { class: 'att-more' }, r.cur.status === 'late' ? field(L('Пришёл в', 'Arrived at'), time) : null,
            h('label', { class: 'field wide' }, h('span', { class: 'field__label' }, L('Заметка', 'Note')), note));
        }
        return h('div', { class: 'att-row' + (isDirty(r) ? ' is-changed' : ''), 'data-id': r.staff_id },
          h('div', { class: 'att-name' }, r.staff_name, h('small', null, r.position + shiftInfo(r))), seg, more);
      });
      mount(out,
        h('div', { class: 'toolbar', style: { fontSize: '17px' } }, h('strong', null, d.charAt(0).toUpperCase() + d.slice(1)), h('span', { class: 'grow' }),
          h('span', null, `${L('Вышли', 'Came')}: `, h('b', null, count('present')), `   ${L('Опоздали', 'Late')}: `, h('b', null, count('late')),
            `   ${L('Прогул', 'Absent')}: `, h('b', null, count('absent')), `   ${L('В отпуске / на больничном', 'On leave')}: `, h('b', null, rows.filter((r) => r.leave_type).length))),
        closed ? h('div', { class: 'notice notice--warn', style: { marginBottom: '14px' } }, L('Зарплата за этот месяц уже утверждена, поэтому табель закрыт для изменений.', 'The payroll for this month is approved, so the timesheet is closed.')) : null,
        !closed && unmarked ? h('div', { class: 'notice notice--info', style: { marginBottom: '14px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' } },
          h('span', { class: 'grow' }, unmarked === working.length
            ? L('Табель за этот день ещё не заполнен. Сначала всем, кто работает в этот день по графику, поставится «Вышел», потом отметьте только опоздавших и прогулы.', 'Not filled yet. Everyone gets “Came” first, then mark only the late and absent ones.')
            : L(`Без отметки: ${unmarked}.`, `Not marked: ${unmarked}.`)),
          weekdayOf(date) >= 5 ? h('span', { class: 'muted small' }, L('Это выходной день.', 'This is a day off.')) : null,
          btn(L('Отметить всех вышедшими', 'Mark everyone as came'), async (e) => {
            const b = e.currentTarget; b.disabled = true;
            try { await POST('/api/staff-attendance/open', { date }); await render(); } catch (err) { b.disabled = false; toast(humanError(err).text, { tone: 'bad', ms: 7000 }); }
          }, { kind: 'primary' })) : null,
        rows.length ? h('div', { class: 'att' }, list) : panel(emptyState(L('В этот день никто не работал', 'Nobody worked here on that day'))),
        rows.length && !closed ? h('div', { class: 'savebar' },
          (() => { const b = btn(L('Сохранить', 'Save'), (e) => save(e.currentTarget), { kind: 'primary', disabled: !dirty }); b.id = 'tsSave'; b.classList.add('btn--big'); return b; })(),
          h('span', { id: 'tsInfo', class: 'muted' }, dirty ? L(`Изменено: ${dirty}`, `Changed: ${dirty}`) : L('Изменений нет', 'No changes')), h('span', { class: 'grow' }),
          btn(L('Отменить изменения', 'Discard changes'), () => { rows.forEach((r) => { r.cur = { ...r.orig }; }); draw(); }, { kind: 'ghost', disabled: !dirty })) : null);
    };
    const refresh = () => {
      const n = rows.filter(isDirty).length;
      const b = document.getElementById('tsSave'); if (b) b.disabled = !n;
      const i = document.getElementById('tsInfo'); if (i) i.textContent = n ? L(`Изменено: ${n}`, `Changed: ${n}`) : L('Изменений нет', 'No changes');
      out.querySelectorAll('.att-row[data-id]').forEach((el) => { const r = rows.find((x) => String(x.staff_id) === el.dataset.id); el.classList.toggle('is-changed', !!r && isDirty(r)); });
    };

    mount(body, h('div', { class: 'toolbar' }, switcher(), h('span', { class: 'grow' }),
      recalcBtn(date.slice(0, 7)),
      btn(L('← Вчера', '← Previous day'), () => { date = addDays(date, -1); sync(); render(); }), dateIn,
      date === todayISO() ? null : btn(L('Сегодня', 'Today'), () => { date = todayISO(); sync(); render(); })), out);
    draw();
  }

  const CELL_MENU = [
    { value: 'present', code: CODE.present, label: LABEL.present },
    { value: 'late', code: CODE.late, label: LABEL.late },
    { value: 'absent', code: CODE.absent, label: L('Прогул (не оплачивается)', 'Absent (unpaid)'), tone: 'bad' },
    { value: 'clear', code: '×', label: L('Снять отметку', 'Clear the mark') },
  ];
  let focusKey = null;
  async function putCells(items) {
    try {
      const res = await POST('/api/staff-attendance/cells', { items });
      const bad = res.filter((x) => !x.ok);
      if (bad.length) toast(humanError({ info: { message: bad[0].error } }).text, { tone: 'bad', ms: 8000, detail: bad.length > 1 ? L(`Не сохранено: ${bad.length}`, `Not saved: ${bad.length}`) : '' });
      else if (items.length > 1) toast(L(`Отмечено: ${items.length}`, `Marked: ${items.length}`), { detail: L('Не забудьте пересчитать зарплату за месяц.', 'Remember to recalculate the payroll.') });
    } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); }
    const sc = body.querySelector('.scroll-x');
    const left = sc ? sc.scrollLeft : 0; const top = scrollY;
    await render();
    const sc2 = body.querySelector('.scroll-x'); if (sc2) sc2.scrollLeft = left; scrollTo(0, top);
    if (focusKey) { const b = body.querySelector(`[data-key="${focusKey}"]`); if (b) b.focus(); }
  }

  async function monthView() {
    const d = await GET('/api/staff-attendance/month' + qs({ month }));
    const [y, m] = month.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const iso = (n) => `${month}-${String(n).padStart(2, '0')}`;
    const mIn = h('input', { class: 'input', type: 'month', value: month, max: todayISO().slice(0, 7) });
    mIn.addEventListener('change', () => { if (mIn.value) { month = mIn.value; sync(); render(); } });
    const markOf = new Map(d.marks.map((x) => [`${x.staff_id}|${x.d}`, x]));
    const leaveOf = (sid, day) => d.leaves.find((l) => l.staff_id === sid && day >= l.start_date && day <= l.end_date);
    const planOf = new Map((d.roster || []).map((x) => [`${x.staff_id}|${x.d}`, x]));

    const today = todayISO();
    const cellBtn = (s, day, content, title) => h('button', { type: 'button', class: 'ts-cell', 'data-key': `${s.staff_id}|${day}`, title, 'aria-label': `${s.staff_name}, ${Number(day.slice(8))}: ${title || L('нет отметки', 'no mark')}`,
      onclick: async (e) => {
        const cur = markOf.get(`${s.staff_id}|${day}`);
        const v = await pickMenu(e.currentTarget, cur ? CELL_MENU : CELL_MENU.slice(0, 3), `${s.staff_name} · ${Number(day.slice(8))}`);
        if (!v || (cur && cur.status === v)) return;
        focusKey = `${s.staff_id}|${day}`;
        putCells([{ staff_id: s.staff_id, date: day, status: v }]);
      },
      onkeydown: (e) => {
        const n = { 1: 'present', 2: 'late', 3: 'absent', Delete: 'clear', Backspace: 'clear' }[e.key];
        if (!n) return;
        e.preventDefault();
        const cur = markOf.get(`${s.staff_id}|${day}`);
        if ((n === 'clear' && !cur) || (cur && cur.status === n)) return;
        focusKey = `${s.staff_id}|${day}`;
        putCells([{ staff_id: s.staff_id, date: day, status: n }]);
      } }, content);
    const dayMenu = async (day, anchor) => {
      const v = await pickMenu(anchor, [{ value: 'open', code: CODE.present, label: L('«Вышел» всем, кто работает по графику и без отметки', '“Came” for everyone on the roster without a mark') }], `${Number(day.slice(8))}-е число`);
      if (v !== 'open') return;
      try { await POST('/api/staff-attendance/open', { date: day }); toast(L('Отмечено', 'Marked')); } catch (err) { toast(humanError(err).text, { tone: 'bad', ms: 8000 }); }
      focusKey = null; putCells([]);
    };
    const head = h('tr', null, h('th', { class: 'sticky' }, L('Сотрудник', 'Employee')),
      ...[L('Вышел', 'Came'), L('Опозд.', 'Late'), L('Прогул', 'Absent'), L('Отсутств.', 'Leave')].map((t) => h('th', { class: 'num' }, t)),
      Array.from({ length: days }, (_, i) => {
        const day = iso(i + 1);
        return h('th', { class: 'ts-d' + (weekdayOf(day) >= 5 ? ' is-we' : '') + (day === today ? ' is-today' : '') },
          day <= today ? h('button', { type: 'button', title: L('Отметить весь день', 'Mark the whole day'), onclick: (e) => dayMenu(day, e.currentTarget) }, String(i + 1)) : String(i + 1));
      }));
    const body2 = d.staff.map((s) => {
      const tot = { present: 0, late: 0, absent: 0, leave: 0 };
      const cells = Array.from({ length: days }, (_, i) => {
        const day = iso(i + 1);
        const we = weekdayOf(day) >= 5;
        if (day < s.hire_date || (s.termination_date && day > s.termination_date)) return h('td', { class: 'ts-d is-off' }, '');
        const lv = leaveOf(s.staff_id, day);
        if (lv) { if (!we) tot.leave++; return h('td', { class: `ts-d ts-${lv.leave_type}${we ? ' is-we' : ''}`, title: lbl('leaveType', lv.leave_type) }, we ? '' : CODE[lv.leave_type]); }
        const mk = markOf.get(`${s.staff_id}|${day}`);
        const future = day > today;
        const cls = (x) => `ts-d${x}${we ? ' is-we' : ''}${day === today ? ' is-today' : ''}`;
        if (mk) {
          if (!we) tot[mk.status]++;
          const t = [LABEL[mk.status], fmtTime(mk.arrival_time), mk.note].filter(Boolean).join(' · ');
          return h('td', { class: cls(` ts-${mk.status} has-cell`) }, future ? CODE[mk.status] : cellBtn(s, day, CODE[mk.status], t));
        }
        const pl = planOf.get(`${s.staff_id}|${day}`);
        const pt = pl ? L(`По графику: ${pl.shift_code}${pl.group_name ? ' · ' + pl.group_name : ''}`, `Roster: ${pl.shift_code}`) : '';
        if (future) return h('td', { class: cls(pl ? ' ts-plan' : ''), title: pt }, pl ? pl.shift_code : '');
        return h('td', { class: cls(' has-cell' + (pl ? ' ts-plan' : '')) }, cellBtn(s, day, pl ? pl.shift_code : '', pt));
      });
      return h('tr', null, h('td', { class: 'nowrap sticky' }, h('a', { href: `employee.html?id=${s.staff_id}` }, s.staff_name), h('div', { class: 'muted small' }, s.position)),
        h('td', { class: 'num' }, tot.present), h('td', { class: 'num' }, tot.late || '—'), h('td', { class: 'num' }, tot.absent ? chip(String(tot.absent), 'bad') : '—'), h('td', { class: 'num' }, tot.leave || '—'), cells);
    });
    mount(body,
      h('div', { class: 'toolbar' }, switcher(), h('span', { class: 'grow' }), recalcBtn(month), csvBtn('timesheet_month', { month }), btn(L('Печать', 'Print'), () => window.print()), h('span', { class: 'muted' }, fmtMonth(month + '-01')), mIn),
      h('div', { class: 'print-only' }, h('h2', null, L(`Табель явки сотрудников · ${fmtMonth(month + '-01')}`, `Staff timesheet · ${fmtMonth(month + '-01')}`))),
      h('div', { class: 'legend' }, LEGEND.map(([k, t]) => h('span', null, h('b', { class: `ts-code ts-${k}` }, CODE[k]), ' ', t)),
        h('span', { class: 'muted' }, L('Клик по клетке — поставить или снять отметку; клик по числу — отметить весь день. Клавиши: 1 вышел, 2 опоздал, 3 прогул, Delete — снять.', 'Click a cell to set or clear a mark; click a day number to mark the whole day. Keys: 1, 2, 3, Delete.'))),
      h('div', { class: 'panel scroll-x' }, h('table', { class: 'tbl ts' }, h('thead', null, head), h('tbody', null, body2))),
      h('p', { class: 'muted small', style: { marginTop: '12px', maxWidth: '80ch' } },
        L('Серые буквы — смена по графику, отметки ещё нет. Отпуска и больничные меняются на странице сотрудника. Прогул и отпуск «за свой счёт» уменьшают оплачиваемые дни в зарплате. Опоздание видно в ведомости, но сумму не меняет. В итогах считаются только будние дни. Таблицу дней можно прокрутить вправо.',
          'Absence and unpaid leave reduce paid days. Being late is shown in the payroll but does not change the amount. Totals count weekdays only.')));
  }

  async function render() {
    try { if (mode === 'day') await day(); else await monthView(); }
    catch (e) { mount(body, errorNotice(e)); }
  }
  return render();
}
