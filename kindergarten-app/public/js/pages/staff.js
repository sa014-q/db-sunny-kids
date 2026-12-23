import {
  boot, h, mount, L, GET, DEL, params, pageHead, table, chip, groupChip, statusChip, lbl, fmtDate, fmtMoney, select, btn, confirmBox, toast, todayISO, humanError, plural,
  csvBtn, link,
} from '../app.js';
import { years, hireModal, leaveModal, positionModal } from '../hr.js';
import { timesheetTab } from '../timesheet.js';

boot('staff', async ({ main }) => {
  let tab = params().get('tab') || 'list';
  let staff = [];
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const defs = [['list', L('Сотрудники', 'Employees')], ['timesheet', L('Табель', 'Timesheet')], ['leaves', L('Отпуска и больничные', 'Leaves')], ['positions', L('Должности', 'Positions')]];
  const drawTabs = () => mount(tabs, defs.map(([k, label]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false',
    onclick: () => { tab = k; history.replaceState(null, '', `staff.html?tab=${k}`); drawTabs(); show(); } }, label)));
  const soon = todayISO().replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, m, d) => { const t = new Date(Date.UTC(+y, +m - 1, +d + 30)); return t.toISOString().slice(0, 10); });

  function bookChip(date) {
    if (!date) return chip(L('нет даты санкнижки', 'no health book date'), 'warn');
    if (date < todayISO()) return chip(L(`санкнижка просрочена`, `health book expired`), 'bad');
    if (date <= soon) return chip(L(`санкнижка до ${fmtDate(date)}`, `health book until ${fmtDate(date)}`), 'warn');
    return null;
  }

  async function list() {
    staff = await GET('/api/staff');
    const positions = [...new Set(staff.map((s) => s.position))];
    const q = h('input', { class: 'input input--search', type: 'search', placeholder: L('Поиск по фамилии', 'Search by name'), 'aria-label': L('Поиск', 'Search') });
    const psel = select('pos', positions.map((p) => ({ value: p, label: p })), { blank: L('Все должности', 'All positions') });
    const showOld = h('input', { type: 'checkbox' });
    const out = h('div');
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      const rows = staff.filter((s) => (showOld.checked || s.is_active) && (!psel.value || s.position === psel.value) && (!t || s.full_name.toLowerCase().includes(t)));
      mount(out, table({
        rows, empty: L('Никого не найдено', 'Nobody found'),
        onRow: (r) => { location.href = `employee.html?id=${r.staff_id}`; },
        rowClass: (r) => (r.is_active ? '' : 'is-dim'),
        cols: [
          { label: L('Сотрудник', 'Employee'), cls: 'nowrap', render: (r) => h('a', { href: `employee.html?id=${r.staff_id}` }, `${r.last_name} ${r.first_name}`) },
          { label: L('Должность', 'Position'), render: (r) => r.position },
          { label: L('Группа', 'Group'), render: (r) => (r.groups.length ? r.groups.map((g) => groupChip(g.group_name, g.group_id)) : '') },
          { label: L('Оклад', 'Salary'), cls: 'num', render: (r) => fmtMoney(r.current_salary) },
          { label: L('Стаж', 'Experience'), cls: 'nowrap', render: (r) => years(r.experience_months) },
          { label: L('Отметки', 'Notes'), render: (r) => (!r.is_active ? chip(L(`уволен ${fmtDate(r.termination_date)}`, `left ${fmtDate(r.termination_date)}`))
            : h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, r.leave_today ? statusChip('leaveType', r.leave_today) : null, bookChip(r.medical_book_until))) },
        ] }));
    };
    [q, psel, showOld].forEach((el) => el.addEventListener('input', draw));
    const active = staff.filter((s) => s.is_active);
    mount(body,
      h('div', { class: 'toolbar' }, q, psel, h('label', { class: 'check' }, showOld, L('Показать уволенных', 'Show former staff')), h('span', { class: 'grow' }),
        h('span', { class: 'muted' }, L(`Работает ${active.length} ${plural(active.length, 'человек', 'человека', 'человек')}, фонд окладов ${fmtMoney(active.reduce((s, r) => s + (r.current_salary || 0), 0))}`,
          `${active.length} employees, salary fund ${fmtMoney(active.reduce((s, r) => s + (r.current_salary || 0), 0))}`))),
      out);
    draw();
  }

  async function leaves() {
    if (!staff.length) staff = await GET('/api/staff');
    const rows = await GET('/api/leaves');
    mount(body,
      h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Последние три месяца и будущие. Всё, что раньше, — в карточке сотрудника.', 'The last three months and future ones. Older records are in the employee card.')),
        btn(L('Добавить отпуск или больничный', 'Add leave'), async () => { if (await leaveModal(staff)) { toast(L('Добавлено', 'Added')); show(); } }, { kind: 'primary' })),
      table({
        rows, empty: L('Отпусков и больничных нет', 'No leaves'),
        rowClass: (r) => (r.end_date < todayISO() ? 'is-dim' : ''),
        cols: [
          { label: L('Сотрудник', 'Employee'), render: (r) => h('a', { href: `employee.html?id=${r.staff_id}` }, r.staff_name) },
          { label: L('Должность', 'Position'), render: (r) => r.position },
          { label: L('Что', 'Type'), render: (r) => statusChip('leaveType', r.leave_type) },
          { label: L('С', 'From'), cls: 'nowrap', render: (r) => fmtDate(r.start_date) }, { label: L('По', 'To'), cls: 'nowrap', render: (r) => fmtDate(r.end_date) },
          { label: L('Рабочих дней', 'Work days'), cls: 'num', render: (r) => r.work_days },
          { label: L('Заметка', 'Note'), render: (r) => r.note || '' },
          { label: '', cls: 'actions', render: (r) => [btn(L('Изменить', 'Edit'), async () => { if (await leaveModal(staff, null, r)) { toast(L('Сохранено', 'Saved')); show(); } }, { small: true }), btn(L('Удалить', 'Delete'), async () => {
            if (!(await confirmBox({ title: L('Удалить запись?', 'Delete the record?'), text: `${r.staff_name}: ${lbl('leaveType', r.leave_type).toLowerCase()} ${fmtDate(r.start_date)}–${fmtDate(r.end_date)}`, confirmLabel: L('Удалить', 'Delete'), danger: true }))) return;
            try { await DEL(`/api/leaves/${r.leave_id}`); toast(L('Удалено', 'Deleted')); show(); } catch (e) { toast(humanError(e).text, { tone: 'bad' }); }
          }, { small: true, kind: 'ghost' })] },
        ] }));
  }

  async function positionsTab() {
    const rows = await GET('/api/positions');
    mount(body,
      h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Должность с отметкой «работает с группой» можно назначать воспитателем или помощником.', 'A position marked “works with a group” can be assigned to a group.')),
        btn(L('Добавить должность', 'Add position'), async () => { if (await positionModal()) { toast(L('Должность добавлена', 'Position added')); show(); } }, { kind: 'primary' })),
      table({
        rows,
        cols: [
          { label: L('Должность', 'Position'), render: (r) => h('strong', null, r.title) },
          { label: L('Работает с группой', 'Works with a group'), render: (r) => (r.is_teaching ? L('да', 'yes') : L('нет', 'no')) },
          { label: L('Рекомендуемый оклад', 'Default salary'), cls: 'num', render: (r) => (r.default_salary ? fmtMoney(r.default_salary) : '—') },
          { label: L('Сотрудников', 'Employees'), cls: 'num', render: (r) => r.staff_count },
          { label: '', cls: 'actions', render: (r) => [
            btn(L('Изменить', 'Edit'), async () => { if (await positionModal(r)) { toast(L('Сохранено', 'Saved')); show(); } }, { small: true }),
            r.staff_count ? null : btn(L('Удалить', 'Delete'), async () => {
              if (!(await confirmBox({ title: L('Удалить должность?', 'Delete the position?'), text: r.title, confirmLabel: L('Удалить', 'Delete'), danger: true }))) return;
              try { await DEL(`/api/positions/${r.position_id}`); toast(L('Удалено', 'Deleted')); show(); } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 7000 }); }
            }, { small: true, kind: 'ghost' })] },
        ] }));
  }

  function show() { ({ list, leaves, positions: positionsTab, timesheet: () => timesheetTab(body, params()) }[tab] || list)().catch((e) => mount(body, h('div', { class: 'notice notice--bad' }, humanError(e).text))); }

  main.append(pageHead({ title: L('Сотрудники', 'Staff'), sub: L('Личные карточки, табель, оклады, отпуска и должности. Нажмите на фамилию, чтобы открыть карточку.', 'Personal cards, timesheet, salaries, leaves and positions. Click a name to open the card.'),
    actions: [csvBtn('staff'), link(L('Документы', 'Documents'), 'documents.html?tab=staff'), btn(L('Принять сотрудника', 'Hire an employee'), async () => { const r = await hireModal(); if (r && r.staff_id) location.href = `employee.html?id=${r.staff_id}`; }, { kind: 'primary' })] }), tabs, body);
  drawTabs(); show();
});
