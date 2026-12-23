import {
  boot, h, mount, L, GET, params, qs, pageHead, table, panel, emptyState, btn, field, input, select, chip, groupChip, lbl, fmtDate, fmtMonth, fmtMoney, fmtNum, fmtPct, stats, stat,
  todayISO, downloadCsv, humanError, plural,
} from '../app.js';
import { groupReport, childReport, attendanceMeter } from '../views.js';
import { staffingView } from '../staffing.js';
import { annualPlanView } from '../plan.js';
import { foodWeekly } from '../food.js';

boot('reports', async ({ main, role }) => {
  const admin = role === 'admin';
  const extra = [['staffing', L('Штатное расписание', 'Staffing table')], ['annual', L('Годовой план', 'Annual plan')], ['food', L('Продукты за неделю', 'Weekly food')]];
  const defs = admin ? [['groups', L('Группы', 'Groups')], ['children', L('Дети', 'Children')], ['attendance', L('Посещаемость', 'Attendance')], ['debtors', L('Должники', 'Debtors')], ...extra]
    : [['debtors', L('Должники', 'Debtors')], ...extra];
  let tab = params().get('tab') || defs[0][0];
  if (!defs.some(([k]) => k === tab)) tab = defs[0][0];
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const drawTabs = () => mount(tabs, defs.map(([k, label]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false', onclick: () => { tab = k; history.replaceState(null, '', `reports.html?tab=${k}`); drawTabs(); show(); } }, label)));
  const printBtn = () => btn(L('Печать', 'Print'), () => window.print());
  const groupsData = admin ? (await GET('/api/groups')).groups : [];

  async function groupsTab() {
    const gsel = select('group', groupsData.map((g) => ({ value: g.group_id, label: g.group_name })));
    const out = h('div');
    const load = async () => { const d = await GET(`/api/groups/${gsel.value}`); mount(out, groupReport(d)); };
    gsel.addEventListener('change', load);
    mount(body, h('div', { class: 'toolbar' }, gsel, h('span', { class: 'grow' }), printBtn()), out);
    await load();
  }

  async function childrenTab() {
    const kids = await GET('/api/children');
    const csel = select('child', kids.map((c) => ({ value: c.child_id, label: `${c.child_name}${c.group_name ? ' · ' + c.group_name : ''}` })));
    const out = h('div');
    const load = async () => { const d = await GET(`/api/children/${csel.value}`); mount(out, h('h2', { class: 'page-title', style: { fontSize: '20px', marginBottom: '14px' } }, d.card ? d.card.child_name : ''), childReport(d)); };
    csel.addEventListener('change', load);
    mount(body, h('div', { class: 'toolbar' }, csel, h('span', { class: 'grow' }), printBtn()), out);
    await load();
  }

  async function attendanceTab() {
    const gsel = select('group', groupsData.map((g) => ({ value: g.group_id, label: g.group_name })), { blank: L('Все группы', 'All groups') });
    const from = input('from', { type: 'date', value: todayISO().slice(0, 8) + '01' }); const to = input('to', { type: 'date', value: todayISO() });
    [from, to].forEach((el) => { el.style.width = 'auto'; });
    const out = h('div');
    let last = null;
    const load = async () => {
      const [d, monthly] = await Promise.all([GET('/api/reports/attendance' + qs({ group: gsel.value, from: from.value, to: to.value })), GET('/api/reports/attendance-monthly')]);
      last = d;
      mount(out,
        h('section', { class: 'report-block' }, h('h2', { class: 'section__title', style: { marginBottom: '12px' } }, L('По группам', 'By group')),
          table({ rows: d.byGroup, empty: L('За выбранный период отметок нет', 'No marks in the selected period'), cols: [
            { label: L('Группа', 'Group'), render: (r) => groupChip(r.group_name) }, { label: L('Отметок', 'Marks'), cls: 'num', render: (r) => r.days_recorded },
            { label: L('Присутствовали', 'Present'), cls: 'num', render: (r) => r.present }, { label: L('Отсутствовали', 'Absent'), cls: 'num', render: (r) => r.absent },
            { label: L('Посещаемость', 'Attendance'), render: (r) => h('span', { class: 'pct' }, h('div', { class: 'meter' }, h('i', { class: 'm-present', style: { width: `${r.attendance_pct}%` } })), h('span', { class: 'num' }, fmtPct(r.attendance_pct))) }] })),
        h('section', { class: 'report-block' }, h('h2', { class: 'section__title', style: { marginBottom: '12px' } }, L('По детям (сначала с самой низкой посещаемостью)', 'By child (lowest attendance first)')),
          table({ rows: d.byChild, empty: L('Нет данных', 'No data'), cols: [
            { label: L('Ребёнок', 'Child'), render: (r) => r.child_name }, { label: L('Группа', 'Group'), render: (r) => groupChip(r.group_name) }, { label: L('Отметок', 'Marks'), cls: 'num', render: (r) => r.days_recorded },
            { label: L('Болел', 'Sick'), cls: 'num', render: (r) => r.sick }, { label: L('Уваж.', 'Excused'), cls: 'num', render: (r) => r.excused }, { label: L('Без причины', 'Unexcused'), cls: 'num', render: (r) => r.unexcused },
            { label: L('Посещаемость', 'Attendance'), render: (r) => attendanceMeter(r) }] })),
        h('section', { class: 'report-block' }, h('h2', { class: 'section__title', style: { marginBottom: '12px' } }, L('Динамика по месяцам', 'Month by month')),
          table({ rows: monthly.filter((r) => !gsel.value || String(r.group_id) === gsel.value), cols: [
            { label: L('Месяц', 'Month'), render: (r) => fmtMonth(r.month + '-01') }, { label: L('Группа', 'Group'), render: (r) => groupChip(r.group_name) }, { label: L('Детей', 'Children'), cls: 'num', render: (r) => r.children },
            { label: L('Отметок', 'Marks'), cls: 'num', render: (r) => r.records }, { label: L('Посещаемость', 'Attendance'), render: (r) => h('span', { class: 'pct' }, h('div', { class: 'meter' }, h('i', { class: 'm-present', style: { width: `${r.attendance_pct}%` } })), h('span', { class: 'num' }, fmtPct(r.attendance_pct))) }] })));
    };
    [gsel, from, to].forEach((el) => el.addEventListener('change', load));
    mount(body, h('div', { class: 'toolbar' }, gsel, h('span', { class: 'muted' }, L('с', 'from')), from, h('span', { class: 'muted' }, L('по', 'to')), to, h('span', { class: 'grow' }),
      btn(L('Скачать CSV', 'Download CSV'), () => last && downloadCsv('attendance.csv', [{ label: L('Группа', 'Group'), key: 'group_name' }, { label: L('Ребёнок', 'Child'), key: 'child_name' }, { label: L('Отметок', 'Marks'), key: 'days_recorded' },
        { label: L('Присутствовал', 'Present'), key: 'present' }, { label: L('Болел', 'Sick'), key: 'sick' }, { label: L('Уважительная', 'Excused'), key: 'excused' }, { label: L('Без причины', 'Unexcused'), key: 'unexcused' }, { label: '%', key: 'attendance_pct' }], last.byChild)), printBtn()), out);
    await load();
  }

  async function debtorsTab() {
    const d = await GET('/api/debtors');
    const groups = [...new Set(d.rows.map((r) => r.group_name).filter(Boolean))];
    const gsel = select('group', groups.map((g) => ({ value: g, label: g })), { blank: L('Все группы', 'All groups') });
    const out = h('div');
    const draw = () => {
      const rows = d.rows.filter((r) => !gsel.value || r.group_name === gsel.value);
      const sum = (k) => rows.reduce((s, r) => s + Number(r[k]), 0);
      mount(out, stats(stat(fmtNum(rows.length), L('должников', 'debtors'), { tone: rows.length ? 'bad' : '' }), stat(fmtNum(sum('total_debt')), L('сом общий долг', 'KGS total debt')), stat(fmtNum(sum('overdue_debt')), L('сом просрочено', 'KGS overdue'), { tone: sum('overdue_debt') > 0 ? 'bad' : '' })),
        h('div', { style: { height: '16px' } }),
        table({ rows, empty: L('Должников нет', 'No debtors'), cols: [
          { label: L('Ребёнок', 'Child'), render: (r) => r.child_name }, { label: L('Группа', 'Group'), render: (r) => (r.group_name ? groupChip(r.group_name) : '') },
          { label: L('Счетов', 'Charges'), cls: 'num', render: (r) => r.unpaid_charges }, { label: L('Долг', 'Debt'), cls: 'num', render: (r) => fmtMoney(r.total_debt) },
          { label: L('Просрочено', 'Overdue'), cls: 'num', render: (r) => (r.overdue_debt > 0 ? chip(fmtMoney(r.overdue_debt), 'bad') : '—') }, { label: L('С какого срока', 'Since'), render: (r) => fmtDate(r.oldest_due_date) },
          { label: L('Контакт', 'Contact'), render: (r) => `${r.contact_parent || ''} ${r.contact_phone || ''}` }] }));
    };
    gsel.addEventListener('input', draw);
    mount(body, h('div', { class: 'toolbar' }, gsel, h('span', { class: 'grow' }), btn(L('Скачать CSV', 'Download CSV'), () => downloadCsv('debtors.csv', [{ label: L('Ребёнок', 'Child'), key: 'child_name' }, { label: L('Группа', 'Group'), key: 'group_name' }, { label: L('Долг', 'Debt'), key: 'total_debt' },
      { label: L('Просрочено', 'Overdue'), key: 'overdue_debt' }, { label: L('Контакт', 'Contact'), key: 'contact_parent' }, { label: L('Телефон', 'Phone'), key: 'contact_phone' }], d.rows.filter((r) => !gsel.value || r.group_name === gsel.value))), printBtn()), out);
    draw();
  }

  const staffingTab = () => staffingView(body, { role });
  const annualTab = () => annualPlanView(body, { role });
  const foodTab = () => foodWeekly(body);
  function show() { ({ groups: groupsTab, children: childrenTab, attendance: attendanceTab, debtors: debtorsTab, staffing: staffingTab, annual: annualTab, food: foodTab }[tab])().catch((e) => mount(body, h('div', { class: 'notice notice--bad' }, humanError(e).text))); }
  main.append(pageHead({ title: L('Отчёты', 'Reports'), sub: admin ? L('Группы, дети, посещаемость, долги, штатное расписание, годовой план и продукты. Каждый отчёт строится хранимой процедурой.', 'Groups, children, attendance, debts, staffing table, annual plan and food. Each report is built by a stored procedure.') : L('Долги, штатное расписание, годовой план и продукты за неделю.', 'Debts, staffing table, annual plan and weekly food.') }), tabs, body);
  drawTabs(); show();
});
