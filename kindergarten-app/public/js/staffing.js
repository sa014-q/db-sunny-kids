import {
  h, mount, L, GET, PUT, qs, openModal, toast, field, input, btn, chip, table, stats, stat, fmtDate, fmtMoney, fmtNum, todayISO, downloadCsv,
} from './app.js';

export async function staffingView(body, { role }) {
  const admin = role === 'admin';
  let date = todayISO();

  const edit = async (r) => {
    const res = await openModal({
      title: L('Изменить штатное расписание', 'Change the staffing table'), sub: r.position, submitLabel: L('Сохранить', 'Save'),
      build: () => h('div', null,
        h('div', { class: 'notice notice--info', style: { marginBottom: '14px' } }, L('Изменение записывается новой строкой с датой начала: прошлые версии расписания сохраняются, отчёт на любую дату покажет действовавшую.',
          'A change is a new row with its start date: earlier versions stay, a report on any date shows the version in force.')),
        h('div', { class: 'formgrid' },
          field(L('Штатных единиц', 'Units'), input('units', { type: 'number', required: true, min: '0', step: '0.25', value: String(r.units) }), { hint: L('можно дробные: 0,5 ставки', 'fractions allowed: 0.5') }),
          field(L('Оклад по расписанию', 'Planned salary'), input('salary', { type: 'number', required: true, min: '1', step: '0.01', value: r.salary ? String(r.salary) : '' })),
          field(L('Действует с', 'Valid from'), input('effective_from', { type: 'date', required: true, value: todayISO().slice(0, 8) + '01' })),
          field(L('Приказ', 'Order'), input('order_no', { maxlength: 40, value: r.order_no, placeholder: L('Приказ № … от …', 'Order no. … of …') })))),
      onSubmit: (v) => PUT('/api/staffing', { ...v, position_id: r.position_id }),
    });
    if (res) { toast(L('Штатное расписание изменено', 'Staffing table changed')); load(); }
  };

  async function load() {
    const d = await GET('/api/reports/staffing' + qs({ date }));
    const dIn = input('date', { type: 'date', value: date });
    dIn.addEventListener('change', () => { if (dIn.value) { date = dIn.value; load(); } });
    const sum = (k) => d.rows.reduce((s, r) => s + Number(r[k] || 0), 0);
    const vacant = sum('vacant'); const over = sum('over_plan');
    const orders = [...new Set(d.rows.map((r) => r.order_no).filter(Boolean))];
    const peopleOf = (pid) => d.people.filter((p) => p.position_id === pid);
    mount(body,
      h('div', { class: 'toolbar' }, h('span', { class: 'muted' }, L('На дату', 'As of')), dIn, h('span', { class: 'grow' }),
        btn(L('Скачать CSV', 'Download CSV'), () => downloadCsv(`staffing-${date}.csv`, [
          { label: L('Должность', 'Position'), key: 'position' }, { label: L('Штатных единиц', 'Units'), key: 'units' }, { label: L('Занято', 'Filled'), key: 'filled' },
          { label: L('Вакансий', 'Vacant'), key: 'vacant' }, { label: L('Оклад', 'Salary'), key: 'salary' }, { label: L('ФОТ по расписанию', 'Planned fund'), key: 'plan_fund' },
          { label: L('ФОТ фактический', 'Actual fund'), key: 'actual_fund' }], d.rows)),
        btn(L('Печать', 'Print'), () => window.print())),
      h('div', { class: 'doc-head' }, h('h2', { class: 'section__title' }, L('Штатное расписание', 'Staffing table')),
        h('div', { class: 'muted' }, L(`на ${fmtDate(d.asOf)}`, `as of ${fmtDate(d.asOf)}`), orders.length ? ` · ${L('утверждено', 'approved by')}: ${orders.join('; ')}` : '')),
      stats(stat(fmtNum(sum('units')), L('штатных единиц', 'staff units')), stat(fmtNum(sum('filled')), L('занято', 'filled'), { tone: 'ok' }),
        stat(fmtNum(vacant), L('вакансий', 'vacancies'), { tone: vacant ? 'warn' : '' }), over ? stat(fmtNum(over), L('сверх штата', 'over the plan'), { tone: 'bad' }) : null,
        stat(fmtNum(sum('plan_fund')), L('сом ФОТ в месяц по расписанию', 'KGS planned monthly fund'))),
      h('div', { style: { height: '16px' } }),
      table({ rows: d.rows, cols: [
        { label: L('Должность', 'Position'), render: (r) => h('div', null, h('b', null, r.position), h('div', { class: 'muted small' }, peopleOf(r.position_id).map((p) => p.staff_name.split(' ').slice(0, 2).join(' ')).join(', ') || L('никого нет', 'nobody'))) },
        { label: L('Единиц', 'Units'), cls: 'num', render: (r) => fmtNum(r.units) },
        { label: L('Занято', 'Filled'), cls: 'num', render: (r) => fmtNum(r.filled) },
        { label: L('Вакансии', 'Vacant'), cls: 'num', render: (r) => (r.vacant > 0 ? chip(fmtNum(r.vacant), 'warn') : (r.over_plan > 0 ? chip(L(`+${fmtNum(r.over_plan)} сверх`, `+${fmtNum(r.over_plan)} over`), 'bad') : '—')) },
        { label: L('Оклад', 'Salary'), cls: 'num', render: (r) => (r.salary ? fmtMoney(r.salary) : '—') },
        { label: L('ФОТ по расписанию', 'Planned fund'), cls: 'num', render: (r) => fmtMoney(r.plan_fund) },
        { label: L('ФОТ по факту', 'Actual fund'), cls: 'num', render: (r) => fmtMoney(r.actual_fund) },
        ...(admin ? [{ label: '', cls: 'actions noprint', render: (r) => btn(L('Изменить', 'Change'), () => edit(r), { small: true }) }] : []),
      ],
      foot: h('tr', null, h('td', null, L('Итого', 'Total')), h('td', { class: 'num' }, fmtNum(sum('units'))), h('td', { class: 'num' }, fmtNum(sum('filled'))),
        h('td', { class: 'num' }, fmtNum(vacant)), h('td'), h('td', { class: 'num' }, fmtMoney(sum('plan_fund'))), h('td', { class: 'num' }, fmtMoney(sum('actual_fund'))), admin ? h('td') : null) }),
      h('p', { class: 'muted small', style: { marginTop: '12px', maxWidth: '80ch' } },
        L('ФОТ по расписанию = единицы × оклад. ФОТ по факту — сумма текущих окладов работающих сотрудников (из истории окладов). Вакансия — незанятая ставка: её можно закрыть приёмом сотрудника в разделе «Сотрудники».',
          'Planned fund = units × salary. Actual fund = current salaries of the employees. A vacancy is an unfilled unit.')));
  }
  await load();
}
