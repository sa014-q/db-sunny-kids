import {
  boot, h, mount, L, GET, POST, PUT, params, qs, pageHead, table, panel, emptyState, stats, stat, chip, statusChip, fmtMoney, fmtMonth, fmtDate, fmtNum,
  btn, select, input, field, textarea, openModal, toast, humanError, todayISO, downloadCsv,
} from '../app.js';
import { recalcPayroll } from '../recalc.js';

const curMonth = todayISO().slice(0, 7);

boot('payroll', async ({ main, role }) => {
  const admin = role === 'admin';
  let month = params().get('month') || curMonth;
  const head = h('div');
  const body = h('div');
  main.append(pageHead({
    title: L('Зарплата', 'Payroll'),
    sub: admin
      ? L('Ведомость за месяц: рассчитать, проверить, утвердить. Бухгалтер видит утверждённую ведомость и отмечает выплату.', 'Monthly payroll: calculate, check, approve. The accountant sees the approved payroll and marks it as paid.')
      : L('Ведомость утверждает администратор. Вы отмечаете, что зарплата выплачена.', 'The administrator approves the payroll. You mark it as paid.'),
  }), head, body);

  async function editRow(r) {
    const res = await openModal({
      title: L('Премия и удержания', 'Bonus and deductions'), sub: `${r.staff_name} · ${fmtMonth(r.period_month)}`,
      build: () => h('div', null,
        h('div', { class: 'notice notice--info' }, L(`Оклад ${fmtMoney(r.base_salary)}, оплачено ${r.paid_days} из ${r.norm_days} рабочих дней: начислено ${fmtMoney(r.accrued)}. Налоги посчитаются сами.`, `Salary ${fmtMoney(r.base_salary)}, ${r.paid_days} of ${r.norm_days} days paid: ${fmtMoney(r.accrued)}. Taxes are calculated automatically.`)),
        h('div', { class: 'formgrid' },
          field(L('Премия, сом', 'Bonus, KGS'), input('bonus', { type: 'number', min: '0', step: 'any', value: String(r.bonus) })),
          field(L('Удержать, сом', 'Deduct, KGS'), input('deduction', { type: 'number', min: '0', step: 'any', value: String(r.deduction) }), { hint: L('Например, выданный аванс.', 'e.g. an advance already paid.') }),
          field(L('За что', 'Reason'), textarea('note', { value: r.note || '', maxlength: 200, rows: 2 }), { span2: true }))),
      onSubmit: (v) => PUT(`/api/payroll/${r.payroll_id}`, v),
    });
    if (res) { toast(L('Сохранено', 'Saved')); load(); }
  }

  async function payModal(rows, one) {
    const sum = rows.reduce((s, r) => s + r.net_pay, 0);
    const res = await openModal({
      title: L('Отметить выплату', 'Mark as paid'), submitLabel: L('Выплачено', 'Paid'),
      sub: one ? one.staff_name : L(`${rows.length} сотрудникам за ${fmtMonth(month + '-01')}`, `${rows.length} employees, ${fmtMonth(month + '-01')}`),
      build: () => h('div', null,
        h('p', { style: { marginBottom: '14px' } }, L('Сумма на руки: ', 'Net amount: '), h('b', { class: 'money-big' }, fmtMoney(sum))),
        h('div', { class: 'formgrid' }, field(L('Дата выплаты', 'Payment date'), input('paid_on', { type: 'date', required: true, value: todayISO(), max: todayISO() })))),
      onSubmit: (v) => POST('/api/payroll/pay', { month, payroll_id: one ? one.payroll_id : null, paid_on: v.paid_on }),
    });
    if (res) { toast(L('Выплата отмечена', 'Marked as paid'), { detail: res.rows_paid !== undefined ? L(`Строк: ${res.rows_paid}`, `Rows: ${res.rows_paid}`) : null }); load(); }
  }

  const run = async (b, fn, msg) => { b.disabled = true; try { const r = await fn(); toast(msg(r)); await load(); } catch (e) { b.disabled = false; toast(humanError(e).text, { tone: 'bad', ms: 8000 }); } };

  async function load() {
    const months = await GET('/api/payroll/months');
    const list = months.map((m) => m.period_month.slice(0, 7));
    if (admin && !list.includes(curMonth)) list.unshift(curMonth);
    if (!list.includes(month)) list.unshift(month);
    const msel = select('month', list.map((m) => ({ value: m, label: fmtMonth(m + '-01') })), { value: month });
    msel.setAttribute('aria-label', L('Месяц', 'Month'));
    msel.addEventListener('change', () => { month = msel.value; history.replaceState(null, '', `payroll.html?month=${month}`); load(); });

    const rows = await GET('/api/payroll' + qs({ month }));
    const sum = (k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
    const drafts = rows.filter((r) => r.status === 'draft');
    const approved = rows.filter((r) => r.status === 'approved');
    const paid = rows.filter((r) => r.status === 'paid');

    let next = null;
    if (!rows.length) {
      next = admin
        ? h('div', { class: 'panel panel--pad', style: { display: 'grid', gap: '12px', justifyItems: 'start' } },
          h('strong', { style: { fontSize: '19px' } }, L(`Зарплата за ${fmtMonth(month + '-01')} ещё не рассчитана`, `Payroll for ${fmtMonth(month + '-01')} is not calculated yet`)),
          h('p', { class: 'muted' }, L('База возьмёт оклад каждого сотрудника, число рабочих дней, дни «за свой счёт» и посчитает налоги.', 'The database takes each salary, working days and unpaid leave, and calculates taxes.')),
          btn(L('Рассчитать зарплату', 'Calculate payroll'), (e) => run(e.currentTarget, () => POST('/api/payroll/generate', { month }), (r) => L(`Рассчитано: ${r.rows_created}`, `Calculated: ${r.rows_created}`)), { kind: 'primary' }))
        : panel(emptyState(L('За этот месяц ведомости ещё нет', 'No payroll for this month yet'), L('Её рассчитывает администратор.', 'The administrator calculates it.')));
    } else if (drafts.length) {
      next = h('div', { class: 'notice notice--warn', style: { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' } },
        h('span', { class: 'grow' }, admin
          ? L(`Черновик: ${drafts.length}. Проверьте премии и удержания, затем утвердите. Если поменяли табель, отпуск или оклад — пересчитайте.`, `${drafts.length} drafts. Check bonuses and deductions, then approve. Recalculate after a leave or salary change.`)
          : L('Ведомость ещё не утверждена администратором.', 'The administrator has not approved the payroll yet.')),
        admin ? btn(L('Утвердить ведомость', 'Approve'), (e) => run(e.currentTarget, () => POST('/api/payroll/approve', { month }), (r) => L(`Утверждено: ${r.rows_approved}`, `Approved: ${r.rows_approved}`)), { kind: 'primary' }) : null);
    } else if (approved.length) {
      next = h('div', { class: 'notice notice--info', style: { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' } },
        h('span', { class: 'grow' }, L(`Утверждено к выплате: ${approved.length}, на руки ${fmtMoney(approved.reduce((s, r) => s + r.net_pay, 0))}.`, `${approved.length} approved, net ${fmtMoney(approved.reduce((s, r) => s + r.net_pay, 0))}.`)),
        btn(L('Отметить выплату всем', 'Mark all as paid'), () => payModal(approved), { kind: 'primary' }));
    } else {
      next = h('div', { class: 'notice notice--ok' }, L(`Зарплата за ${fmtMonth(month + '-01')} выплачена всем.`, `Payroll for ${fmtMonth(month + '-01')} is fully paid.`));
    }

    mount(head, h('div', { class: 'toolbar' }, msel, h('span', { class: 'grow' }),
      admin && rows.length && paid.length < rows.length ? btn(L('Пересчитать всё', 'Recalculate everything'), async () => { if (await recalcPayroll(month)) load(); }, { kind: 'primary' }) : null,
      rows.length ? btn(L('Скачать таблицу', 'Download CSV'), () => downloadCsv(`payroll-${month}.csv`, [
        { label: L('Сотрудник', 'Employee'), key: 'staff_name' }, { label: L('Должность', 'Position'), key: 'position' }, { label: L('Оклад', 'Salary'), key: 'base_salary' },
        { label: L('Дней норма', 'Norm days'), key: 'norm_days' }, { label: L('Дней оплачено', 'Paid days'), key: 'paid_days' }, { label: L('Начислено', 'Accrued'), key: 'accrued' },
        { label: L('Премия', 'Bonus'), key: 'bonus' }, { label: L('Всего начислено', 'Gross'), key: 'gross' }, { label: L('Соцфонд', 'Social fund'), key: 'social_fund' },
        { label: L('Подоходный налог', 'Income tax'), key: 'income_tax' }, { label: L('Удержания', 'Deductions'), key: 'deduction' }, { label: L('На руки', 'Net'), key: 'net_pay' },
        { label: L('Статус', 'Status'), key: 'status' }], rows)) : null,
      rows.length ? btn(L('Печать', 'Print'), () => window.print()) : null));

    mount(body,
      next,
      rows.length ? h('div', { class: 'section' }, stats(
        stat(fmtNum(sum('gross')), L('сом начислено', 'KGS gross')),
        stat(fmtNum(sum('social_fund') + sum('income_tax')), L('сом Соцфонд и подоходный налог', 'KGS social fund and income tax')),
        stat(fmtNum(sum('net_pay')), L('сом на руки', 'KGS net pay'), { tone: 'ok' }),
        stat(`${paid.length} / ${rows.length}`, L('выплачено сотрудникам', 'employees paid')))) : null,
      rows.length ? h('div', { class: 'section' }, table({
        rows,
        cols: [
          { label: L('Сотрудник', 'Employee'), render: (r) => h('div', null, h('div', { class: 'nowrap' }, admin ? h('a', { href: `employee.html?id=${r.staff_id}` }, r.staff_name) : r.staff_name),
            h('div', { class: 'muted small' }, `${r.position} · ${L('оклад', 'salary')} ${fmtMoney(r.base_salary)}`)) },
          { label: L('Дней', 'Days'), cls: 'num', render: (r) => h('span', null, `${r.paid_days} ${L('из', 'of')} ${r.norm_days}`,
            r.sick_days || r.vacation_days || r.absent_days || r.late_days ? h('div', { class: 'muted small' }, [r.absent_days ? L(`прогул ${r.absent_days}`, `absent ${r.absent_days}`) : '', r.late_days ? L(`опозд. ${r.late_days}`, `late ${r.late_days}`) : '', r.sick_days ? L(`больн. ${r.sick_days}`, `sick ${r.sick_days}`) : '', r.vacation_days ? L(`отп. ${r.vacation_days}`, `vac. ${r.vacation_days}`) : ''].filter(Boolean).join(', ')) : null) },
          { label: L('Начислено', 'Gross'), cls: 'num', render: (r) => h('span', null, fmtMoney(r.gross), r.bonus ? h('div', { class: 'muted small' }, L(`премия ${fmtMoney(r.bonus)}`, `bonus ${fmtMoney(r.bonus)}`)) : null) },
          { label: L('Налоги и удержания', 'Taxes, deductions'), cls: 'num', render: (r) => h('span', { title: L(`Соцфонд ${fmtMoney(r.social_fund)}, подоходный ${fmtMoney(r.income_tax)}, удержано ${fmtMoney(r.deduction)}`, `Social fund ${fmtMoney(r.social_fund)}, income tax ${fmtMoney(r.income_tax)}, deducted ${fmtMoney(r.deduction)}`) },
            fmtMoney(r.social_fund + r.income_tax + r.deduction), r.deduction ? h('div', { class: 'muted small' }, L(`удержано ${fmtMoney(r.deduction)}`, `deducted ${fmtMoney(r.deduction)}`)) : null) },
          { label: L('На руки', 'Net pay'), cls: 'num', render: (r) => h('b', null, fmtMoney(r.net_pay)) },
          { label: L('Статус', 'Status'), render: (r) => h('div', null, statusChip('payroll', r.status), r.paid_on ? h('div', { class: 'muted small' }, fmtDate(r.paid_on)) : null, r.note ? h('div', { class: 'muted small' }, r.note) : null) },
          { label: '', cls: 'actions', render: (r) => {
            if (r.status === 'draft' && admin) return btn(L('Премия', 'Bonus'), () => editRow(r), { small: true });
            if (r.status === 'approved') return [admin ? btn(L('В черновик', 'To draft'), (e) => run(e.currentTarget, () => POST(`/api/payroll/${r.payroll_id}/draft`), () => L('Возвращено в черновик', 'Back to draft')), { small: true, kind: 'ghost' }) : null,
              btn(L('Выплачено', 'Paid'), () => payModal([r], r), { small: true })];
            return null;
          } },
        ],
        foot: h('tr', null, h('td', { colspan: 2 }, L(`Итого: ${rows.length}`, `Total: ${rows.length}`)), h('td', { class: 'num' }, fmtMoney(sum('gross'))),
          h('td', { class: 'num' }, fmtMoney(sum('social_fund') + sum('income_tax') + sum('deduction'))), h('td', { class: 'num' }, fmtMoney(sum('net_pay'))), h('td', { colspan: 2 })),
      })) : null,
      rows.length ? h('p', { class: 'muted small', style: { marginTop: '14px', maxWidth: '80ch' } },
        L('Как считается: оклад × оплаченные дни / рабочие дни месяца + премия = начислено. Из начисленного: Соцфонд 10% и подоходный налог 10% (с суммы после Соцфонда), затем прочие удержания. Отпуск, больничный и учебный отпуск оплачиваются; «за свой счёт» и прогулы из табеля — нет. Праздники не учитываются.',
          'How it works: salary × paid days / working days + bonus = gross. From gross: social fund 10% and income tax 10% (after the social fund), then other deductions. Vacation, sick and study leave are paid; unpaid leave and timesheet absences are not. Public holidays are not modelled.')) : null);
  }
  await load();
});
