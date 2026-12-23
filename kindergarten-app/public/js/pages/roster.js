import {
  boot, h, mount, L, GET, POST, PUT, DEL, qs, params, pageHead, openModal, confirmBox, toast, field, input, select, btn, link, chip, groupChip, table, panel,
  emptyState, lbl, optionsOf, fmtDate, fmtTime, fmtMonth, todayISO, addDays, mondayOf, weekdayOf, WEEKDAYS_SHORT, humanError, groupStyle,
  csvBtn,
} from '../app.js';

const LEAVE_CODE = { vacation: L('ОТ', 'V'), sick: L('Б', 'S'), unpaid: L('ДО', 'U'), study: L('У', 'St') };
const fail = (e) => toast(humanError(e).text, { tone: 'bad', ms: 9000 });

boot('roster', async ({ main }) => {
  let tab = params().get('tab') === 'shifts' ? 'shifts' : 'grid';
  let from = mondayOf(params().get('week') || todayISO());
  let days = 14;
  let focus = todayISO();
  const [shifts0, groupsData] = await Promise.all([GET('/api/shifts'), GET('/api/groups')]);
  let shifts = shifts0;
  const groups = groupsData.groups;
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const drawTabs = () => mount(tabs, [['grid', L('График', 'Roster')], ['shifts', L('Смены', 'Shifts')]].map(([k, label]) =>
    h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false', onclick: () => { tab = k; drawTabs(); show(); } }, label)));
  const shiftOpts = () => shifts.map((s) => ({ value: s.shift_id, label: `${s.code} · ${s.name} ${fmtTime(s.start_time)}–${fmtTime(s.end_time)}` }));
  const groupOpts = groups.map((g) => ({ value: g.group_id, label: g.group_name }));

  async function assignModal(staff, preset = {}) {
    const r = await openModal({
      title: L('Поставить график', 'Set a roster'), submitLabel: L('Поставить', 'Set'),
      sub: L('Старые смены сотрудника в этом периоде заменятся. Дни отпуска и больничного пропускаются.', 'Old shifts of the employee in this period are replaced. Leave days are skipped.'),
      build: () => h('div', { class: 'formgrid' },
        field(L('Сотрудник', 'Employee'), select('staff_id', staff.map((s) => ({ value: s.staff_id, label: `${s.staff_name} · ${s.position}` })), { required: true, value: preset.staff_id }), { span2: true }),
        field(L('Смена', 'Shift'), select('shift_id', shiftOpts(), { required: true, value: preset.shift_id })),
        field(L('Группа', 'Group'), select('group_id', groupOpts, { blank: L('без группы (весь сад)', 'no group (whole kindergarten)'), value: preset.group_id }),
          { hint: L('Группу можно указать только педагогам.', 'Only teaching staff can be given a group.') }),
        field(L('С', 'From'), input('from', { type: 'date', required: true, value: preset.from || from })),
        field(L('По', 'To'), input('to', { type: 'date', required: true, value: preset.to || addDays(from, days - 1) })),
        field(L('Режим', 'Pattern'), select('pattern', optionsOf('rosterPattern', ['weekdays', 'daily', '2x2']), { value: 'weekdays' }), { span2: true, hint: L('«2 через 2» считается от первой даты периода.', '“2 on / 2 off” counts from the first date.') })),
      onSubmit: (v) => POST('/api/roster/assign', v),
    });
    if (r) { toast(L(`Смен поставлено: ${r.days_assigned}`, `Shifts set: ${r.days_assigned}`), { detail: r.days_skipped ? L(`пропущено дней (отпуск / не работал): ${r.days_skipped}`, `skipped: ${r.days_skipped}`) : null }); show(); }
  }

  async function cellModal(s, day, cur) {
    const r = await openModal({
      title: s.staff_name, sub: `${fmtDate(day)} · ${WEEKDAYS_SHORT[weekdayOf(day)]}`, submitLabel: L('Сохранить', 'Save'),
      build: () => h('div', { class: 'formgrid' },
        field(L('Смена', 'Shift'), select('shift_id', shiftOpts(), { blank: L('— выходной —', '— day off —'), value: cur && cur.shift_id })),
        field(L('Группа', 'Group'), select('group_id', groupOpts, { blank: L('без группы', 'no group'), value: cur ? cur.group_id : (s.is_teaching ? '' : '') }))),
      onSubmit: (v) => PUT('/api/roster/day', { staff_id: s.staff_id, date: day, shift_id: v.shift_id || null, group_id: v.group_id || null }),
    });
    if (r) show();
  }

  async function copyWeek() {
    const r = await openModal({
      title: L('Скопировать неделю', 'Copy a week'), submitLabel: L('Скопировать', 'Copy'),
      build: () => h('div', null, h('p', { class: 'muted' }, L('Все смены недели переносятся на другую неделю (смены тех же сотрудников там заменятся).', 'All shifts of the week are copied to another week.')),
        h('div', { class: 'formgrid' },
          field(L('Неделя-образец (любой её день)', 'Source week (any day)'), input('from_week', { type: 'date', required: true, value: from })),
          field(L('Куда (любой день недели)', 'Target week (any day)'), input('to_week', { type: 'date', required: true, value: addDays(from, 7) })))),
      onSubmit: (v) => POST('/api/roster/copy-week', v),
    });
    if (r) { toast(L(`Скопировано смен: ${r.days_copied}`, `Copied: ${r.days_copied}`)); show(); }
  }

  async function clearModal(staff) {
    const r = await openModal({
      title: L('Снять смены', 'Clear shifts'), submitLabel: L('Снять', 'Clear'), kind: 'danger',
      build: () => h('div', { class: 'formgrid' },
        field(L('Сотрудник', 'Employee'), select('staff_id', staff.map((s) => ({ value: s.staff_id, label: s.staff_name })), { required: true }), { span2: true }),
        field(L('С', 'From'), input('from', { type: 'date', required: true, value: from })),
        field(L('По', 'To'), input('to', { type: 'date', required: true, value: addDays(from, days - 1) }))),
      onSubmit: (v) => POST('/api/roster/clear', v),
    });
    if (r) { toast(L(`Снято смен: ${r.days_removed}`, `Removed: ${r.days_removed}`)); show(); }
  }

  async function grid() {
    const to = addDays(from, days - 1);
    const [d, cov] = await Promise.all([GET('/api/roster' + qs({ from, to })), GET('/api/roster/coverage' + qs({ date: focus }))]);
    const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
    const cell = new Map(d.rows.map((r) => [`${r.staff_id}|${r.d}`, r]));
    const leaveOf = (sid, day) => d.leaves.find((l) => l.staff_id === sid && day >= l.start_date && day <= l.end_date);
    const head = h('tr', null, h('th', null, L('Сотрудник', 'Employee')), dates.map((day) => h('th', {
      class: 'rs-d' + (weekdayOf(day) >= 5 ? ' is-we' : '') + (day === focus ? ' is-focus' : '') + (day === todayISO() ? ' is-today' : ''),
    }, h('button', { type: 'button', class: 'rs-dbtn', title: L('Показать покрытие групп в этот день', 'Show group coverage on this day'), onclick: () => { focus = day; show(); } },
      WEEKDAYS_SHORT[weekdayOf(day)], h('br'), day.slice(8)))));
    const rows = d.staff.map((s) => h('tr', null,
      h('td', { class: 'nowrap' }, h('a', { href: `employee.html?id=${s.staff_id}` }, s.staff_name), h('div', { class: 'muted small' }, s.position, s.own_groups ? ` · ${s.own_groups}` : '')),
      dates.map((day) => {
        const we = weekdayOf(day) >= 5;
        if (day < s.hire_date || (s.termination_date && day > s.termination_date)) return h('td', { class: 'rs-d is-off' });
        const lv = leaveOf(s.staff_id, day);
        if (lv) return h('td', { class: `rs-d ts-${lv.leave_type}`, title: lbl('leaveType', lv.leave_type) }, LEAVE_CODE[lv.leave_type]);
        const r = cell.get(`${s.staff_id}|${day}`);
        return h('td', { class: 'rs-d' + (we ? ' is-we' : '') + (day === focus ? ' is-focus' : '') },
          h('button', { type: 'button', class: 'rs-cell' + (r ? ' is-set' : ''), style: r && r.group_name ? groupStyle(r.group_name, r.group_id) : null,
            title: r ? `${r.shift_name} ${fmtTime(r.start_time)}–${fmtTime(r.end_time)}${r.group_name ? ' · ' + r.group_name : ''}` : L('выходной — нажмите, чтобы поставить смену', 'day off — click to set'),
            onclick: () => cellModal(s, day, r) }, r ? r.shift_code : '·'));
      })));
    const covered = cov.filter((g) => g.covered_slots === g.total_slots).length;
    const covBox = h('section', { class: 'section' },
      h('div', { class: 'section__head' }, h('h2', { class: 'section__title' }, L(`Покрытие групп · ${fmtDate(focus)}`, `Group coverage · ${fmtDate(focus)}`)),
        h('span', { class: 'section__note' }, L('кто с группой с 07:30 до 18:00 (нажмите на день в шапке)', 'who is with the group 07:30–18:00 (click a day above)'))),
      weekdayOf(focus) >= 5 && !d.rows.some((r) => r.d === focus) ? panel(emptyState(L('Выходной день', 'Day off'))) : table({ rows: cov, cols: [
        { label: L('Группа', 'Group'), render: (g) => groupChip(g.group_name, g.group_id) },
        { label: L('На смене', 'On duty'), render: (g) => (g.on_duty ? h('span', { class: 'small' }, g.on_duty) : h('span', { class: 'muted' }, L('никто не поставлен', 'nobody'))) },
        { label: L('Покрытие', 'Coverage'), render: (g) => h('div', { class: 'cov' }, h('div', { class: 'meter' }, h('i', { class: g.covered_slots === g.total_slots ? 'm-present' : 'm-unexcused', style: { width: `${Math.round(100 * g.covered_slots / g.total_slots)}%` } })),
          g.covered_slots === g.total_slots ? chip(L('весь день', 'all day'), 'ok') : chip(L(`нет никого ${fmtTime(g.gap_from)}–${fmtTime(g.gap_to)}`, `gap ${fmtTime(g.gap_from)}–${fmtTime(g.gap_to)}`), 'bad')) },
      ] }));
    mount(body,
      h('div', { class: 'toolbar' },
        btn('←', () => { from = addDays(from, -7); show(); }, { title: L('Неделя назад', 'Week back') }),
        h('strong', null, `${fmtDate(from)} — ${fmtDate(to)}`),
        btn('→', () => { from = addDays(from, 7); show(); }, { title: L('Неделя вперёд', 'Week forward') }),
        from !== mondayOf(todayISO()) ? btn(L('Эта неделя', 'This week'), () => { from = mondayOf(todayISO()); focus = todayISO(); show(); }) : null,
        h('span', { class: 'grow' }),
        btn(L('Скопировать неделю', 'Copy a week'), copyWeek),
        btn(L('Снять смены', 'Clear shifts'), () => clearModal(d.staff), { kind: 'ghost' }),
        btn(L('Поставить график', 'Set a roster'), () => assignModal(d.staff), { kind: 'primary' })),
      h('div', { class: 'legend' }, shifts.map((s) => h('span', null, h('b', { class: 'ts-code ts-present' }, s.code), ` ${s.name} ${fmtTime(s.start_time)}–${fmtTime(s.end_time)}`)),
        h('span', null, L('цвет — группа; ОТ/Б — отпуск, больничный', 'colour = group; V/S = leave'))),
      covered < cov.length ? h('div', { class: 'notice notice--warn', style: { margin: '12px 0' } },
        L(`${fmtDate(focus)}: не все группы закрыты сменами весь день (${covered} из ${cov.length}).`, `${fmtDate(focus)}: not every group is covered all day (${covered} of ${cov.length}).`)) : null,
      h('div', { class: 'panel scroll-x' }, h('table', { class: 'tbl ts rs' }, h('thead', null, head), h('tbody', null, rows))),
      h('p', { class: 'muted small', style: { marginTop: '10px', maxWidth: '80ch' } },
        L('Нажмите на клетку, чтобы поставить или снять одну смену. Если у сотрудника есть график на месяц, табель явки отмечает его только в дни смен; без графика — с понедельника по пятницу. Воспитатель, поставленный на смену в чужую группу, в этот день видит её детей и может отмечать посещаемость.',
          'Click a cell to set or clear one shift. With a monthly roster the timesheet opens the employee only on shift days; without one — Monday to Friday. A teacher put on a shift with another group sees its children that day and can take attendance.')),
      covBox);
  }

  async function shiftsTab() {
    shifts = await GET('/api/shifts');
    const edit = async (s) => {
      const r = await openModal({
        title: s ? s.name : L('Новая смена', 'New shift'), submitLabel: L('Сохранить', 'Save'),
        build: () => h('div', { class: 'formgrid' },
          field(L('Код (1–3 буквы)', 'Code (1–3 letters)'), input('code', { required: true, maxlength: 3, value: s && s.code })),
          field(L('Название', 'Name'), input('name', { required: true, maxlength: 40, value: s && s.name })),
          field(L('Начало', 'Start'), input('start_time', { type: 'time', required: true, value: s && fmtTime(s.start_time) })),
          field(L('Конец', 'End'), input('end_time', { type: 'time', required: true, value: s && fmtTime(s.end_time) }))),
        onSubmit: (v) => (s ? PUT(`/api/shifts/${s.shift_id}`, v) : POST('/api/shifts', v)),
      });
      if (r) show();
    };
    const remove = async (s) => {
      if (!(await confirmBox({ title: L('Удалить смену?', 'Delete the shift?'), text: s.name, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
      try { await DEL(`/api/shifts/${s.shift_id}`); show(); } catch (e) { fail(e); }
    };
    mount(body, h('div', { class: 'toolbar' }, h('span', { class: 'muted' }, L('Детский сад работает с 07:30 до 18:00; кухня может начинать раньше.', 'Open 07:30–18:00; the kitchen may start earlier.')), h('span', { class: 'grow' }),
      btn(L('Добавить смену', 'Add a shift'), () => edit(null), { kind: 'primary' })),
    table({ rows: shifts, cols: [
      { label: L('Код', 'Code'), render: (s) => h('b', { class: 'ts-code ts-present' }, s.code) }, { label: L('Смена', 'Shift'), render: (s) => s.name },
      { label: L('Время', 'Time'), render: (s) => `${fmtTime(s.start_time)}–${fmtTime(s.end_time)}` },
      { label: '', cls: 'actions', render: (s) => [btn(L('Изменить', 'Edit'), () => edit(s), { small: true }), btn(L('Удалить', 'Delete'), () => remove(s), { small: true, kind: 'ghost' })] }] }));
  }

  function show() {
    history.replaceState(null, '', tab === 'shifts' ? 'roster.html?tab=shifts' : `roster.html?week=${from}`);
    (tab === 'shifts' ? shiftsTab : grid)().catch((e) => mount(body, h('div', { class: 'notice notice--bad' }, humanError(e).text)));
  }
  main.append(pageHead({ title: L('Графики смен', 'Shift rosters'), sub: L('Посменная работа: кто, в какую смену и с какой группой работает. По графику открывается табель явки.', 'Shift work: who works which shift with which group. The attendance sheet follows the roster.'),
    actions: [csvBtn('roster', () => { const t = new Date(); const m = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; return { from: `${m}-01`, to: `${m}-${new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()}` }; }, L('График месяца CSV', 'Month roster CSV')), link(L('Явка сотрудников', 'Staff attendance'), 'timesheet.html')] }), tabs, body);
  drawTabs(); show();
});
