import {
  boot, h, mount, L, GET, params, pageHead, table, stats, stat, chip, btn, csvBtn, fmtDate, fmtMoney, fmtNum, fmtMonth, lbl, statusChip, errorNotice, panel, emptyState,
} from '../app.js';

const REASON = { graduated: [L('выпущен', 'graduated'), 'ok'], withdrawn: [L('выбыл', 'left'), 'warn'], transfer: [L('перевод', 'transfer'), 'info'] };
const yearLabel = (y) => `${y}/${String(y + 1).slice(2)}`;

boot('archive', async ({ main }) => {
  const years = await GET('/api/archive/years');
  let year = Number(params().get('year')) || (years.find((y) => y.is_closed) || years[0] || {}).academic_year;
  let tab = params().get('tab') || 'children';
  const yearBar = h('div', { class: 'toolbar' });
  const head = h('div');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  let data = null;
  const TABS = [['children', L('Дети', 'Children')], ['staff', L('Сотрудники', 'Staff')], ['attendance', L('Посещаемость', 'Attendance')],
    ['money', L('Деньги', 'Money')], ['plan', L('Годовой план', 'Annual plan')]];
  const sync = () => history.replaceState(null, '', `archive.html?year=${year}&tab=${tab}`);

  const drawYears = () => mount(yearBar, h('span', { class: 'muted' }, L('Учебный год:', 'Academic year:')),
    years.map((y) => btn(`${yearLabel(y.academic_year)}${y.is_closed ? '' : L(' (текущий)', ' (current)')}`,
      () => { year = y.academic_year; sync(); drawYears(); load(); }, { kind: y.academic_year === year ? 'primary' : '' })));
  const drawTabs = () => mount(tabs, TABS.map(([k, t]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false',
    onclick: () => { tab = k; sync(); drawTabs(); show(); } }, t)));

  function show() {
    if (!data) return;
    const d = data;
    if (tab === 'children') {
      mount(body, h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Все дети, которые ходили в сад в этом году, — и те, кто ещё ходит, и выпущенные, и выбывшие.', 'Every child of the year.')), csvBtn('archive_children', { year })),
        table({ rows: d.children, empty: L('В этом году детей не было', 'No children'), cols: [
          { label: L('Ребёнок', 'Child'), render: (r) => h('a', { href: `child.html?id=${r.child_id}` }, r.child_name) },
          { label: L('Родился', 'Born'), cls: 'nowrap', render: (r) => fmtDate(r.birth_date) },
          { label: L('Группа', 'Group'), render: (r) => r.groups },
          { label: L('Ходил', 'Attended'), cls: 'nowrap', render: (r) => h('span', null, `${fmtDate(r.from_date)} — ${r.to_date ? fmtDate(r.to_date) : L('и дальше', 'on')}`,
            r.end_reason && REASON[r.end_reason] ? [' ', chip(...REASON[r.end_reason])] : null) },
          { label: L('Был / не был, дней', 'Present / absent'), cls: 'num', render: (r) => `${r.days_present} / ${r.days_absent}` },
          { label: L('Начислено', 'Charged'), cls: 'num', render: (r) => fmtMoney(r.charged) },
          { label: L('Оплачено', 'Paid'), cls: 'num', render: (r) => fmtMoney(r.paid) },
          { label: L('Долг', 'Debt'), cls: 'num', render: (r) => (Number(r.paid) < Number(r.charged) ? chip(fmtMoney(r.charged - r.paid), 'bad') : '—') }] }));
    } else if (tab === 'staff') {
      mount(body, h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Все, кто работал в этом году, включая уволенных. Табель и зарплата ведутся в системе с сентября 2026 года.', 'Everybody who worked that year. Timesheets and payroll are in the system since September 2026.')), csvBtn('archive_staff', { year })),
        table({ rows: d.staff, cols: [
          { label: L('Сотрудник', 'Employee'), render: (r) => h('a', { href: `employee.html?id=${r.staff_id}` }, r.staff_name) },
          { label: L('Должность', 'Position'), render: (r) => r.position },
          { label: L('Работал', 'Worked'), cls: 'nowrap', render: (r) => `${fmtDate(r.hire_date)} — ${r.termination_date ? fmtDate(r.termination_date) : L('работает', 'still')}` },
          { label: '', render: (r) => (r.termination_date ? chip(L('уволен', 'dismissed'), 'warn') : null) },
          { label: L('Группы', 'Groups'), render: (r) => r.groups || '' },
          { label: L('Отработано дней', 'Days worked'), cls: 'num', render: (r) => r.days_worked || '—' },
          { label: L('Выплачено на руки', 'Net paid'), cls: 'num', render: (r) => (Number(r.net_pay) ? fmtMoney(r.net_pay) : '—') }] }));
    } else if (tab === 'attendance') {
      mount(body, h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Детодни по месяцам и группам.', 'Child-days by month and group.')), csvBtn('archive_attendance', { year })),
        table({ rows: d.attendance, empty: L('Отметок посещаемости нет', 'No attendance'), cols: [
          { label: L('Месяц', 'Month'), render: (r) => fmtMonth(r.month) },
          { label: L('Группа', 'Group'), render: (r) => r.group_name },
          { label: L('Был', 'Present'), cls: 'num', render: (r) => fmtNum(r.present) },
          { label: L('Болел', 'Sick'), cls: 'num', render: (r) => fmtNum(r.sick) },
          { label: L('Не был', 'Absent'), cls: 'num', render: (r) => fmtNum(r.absent) },
          { label: L('Посещаемость', 'Attendance'), cls: 'num', render: (r) => chip(`${r.attendance_pct}%`, r.attendance_pct >= 85 ? 'ok' : r.attendance_pct >= 70 ? 'warn' : 'bad') }] }));
    } else if (tab === 'money') {
      const rows = d.money.filter((r) => Number(r.invoices) || Number(r.payroll_net));
      mount(body, h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Счета родителям, оплаты и зарплата по месяцам.', 'Invoices, payments and payroll by month.')), csvBtn('archive_money', { year })),
        table({ rows, empty: L('Денежных записей нет', 'No money records'), cols: [
          { label: L('Месяц', 'Month'), render: (r) => fmtMonth(r.month) },
          { label: L('Счетов', 'Invoices'), cls: 'num', render: (r) => r.invoices },
          { label: L('Начислено', 'Charged'), cls: 'num', render: (r) => fmtMoney(r.charged) },
          { label: L('Оплачено', 'Collected'), cls: 'num', render: (r) => fmtMoney(r.collected) },
          { label: L('Долг', 'Debt'), cls: 'num', render: (r) => (r.charged - r.collected > 0 ? chip(fmtMoney(r.charged - r.collected), 'bad') : '—') },
          { label: L('Зарплата на руки', 'Payroll net'), cls: 'num', render: (r) => (Number(r.payroll_net) ? fmtMoney(r.payroll_net) : '—') }] }));
    } else {
      mount(body, h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Годовой план этого учебного года с итогами.', 'The annual plan of the year with results.')), csvBtn('annual_plan', { year })),
        table({ rows: d.plan, empty: L('План не составлялся', 'No plan'), cols: [
          { label: L('Когда', 'When'), cls: 'nowrap', render: (r) => `${fmtDate(r.start_date)}${r.end_date !== r.start_date ? '–' + fmtDate(r.end_date) : ''}` },
          { label: L('Мероприятие', 'Event'), render: (r) => h('div', null, r.title, r.result_note ? h('div', { class: 'muted small' }, r.result_note) : null) },
          { label: L('Направление', 'Category'), render: (r) => lbl('planCategory', r.category) },
          { label: L('Группа', 'Group'), render: (r) => r.group_name || L('весь сад', 'all') },
          { label: L('Ответственный', 'Responsible'), render: (r) => r.responsible || '' },
          { label: L('Статус', 'Status'), render: (r) => statusChip('planStatus', r.status) }] }));
    }
  }

  async function load() {
    mount(body, h('div', { class: 'loading' }, L('Загрузка…', 'Loading…')));
    try { data = await GET('/api/archive?year=' + year); } catch (e) { mount(body, errorNotice(e)); return; }
    const s = data.summary;
    mount(head,
      stats(
        stat(fmtNum(s.children), L(`детей; выпущено ${s.graduated}, выбыло ${s.withdrawn}`, `children; ${s.graduated} graduated, ${s.withdrawn} left`)),
        stat(fmtNum(s.staff), L(`сотрудников; уволено ${s.dismissed}`, `staff; ${s.dismissed} dismissed`)),
        stat(fmtNum(s.child_days), L(`детодней; посещаемость ${s.attendance_pct ?? '—'}%`, `child-days; attendance ${s.attendance_pct ?? '—'}%`)),
        stat(fmtNum(Math.round(s.collected)), L(`сом оплачено из ${fmtMoney(s.charged)}`, `KGS collected of ${fmtMoney(s.charged)}`)),
        stat(fmtNum(s.plan_items), L(`мероприятий, проведено ${s.plan_done}`, `events, ${s.plan_done} done`))),
      h('div', { class: 'notice notice--info', style: { margin: '14px 0' } },
        L(`Учебный год ${yearLabel(s.academic_year)}: ${fmtDate(s.year_start)} — ${fmtDate(s.year_end)}. Хранится как минимум до ${fmtDate(s.keep_until)}.`,
          `Academic year ${yearLabel(s.academic_year)}: kept at least until ${fmtDate(s.keep_until)}.`)));
    show();
  }

  main.append(
    pageHead({ title: L('Архив', 'Archive'), sub: L('Всё хранится минимум 5 лет: ничего не удаляется само, а посещаемость, счета, платежи, зачисления, меню и прошедшие мероприятия младше 5 лет база не даст удалить даже администратору. Здесь — любой учебный год целиком.',
      'Everything is kept at least 5 years: the database refuses to delete records younger than that. Any academic year in full.') }),
    yearBar, head, tabs, body);
  if (!years.length) { mount(body, panel(emptyState(L('Данных пока нет', 'No data yet')))); return; }
  drawYears(); drawTabs(); await load();
});
