import {
  boot, h, mount, L, GET, DEL, params, pageHead, section, table, panel, emptyState, chip, groupChip, statusChip, lbl, fmtDate, fmtMoney, fmtMonth,
  btn, confirmBox, toast, humanError, humanResult, todayISO,
} from '../app.js';
import { years, editStaffModal, profileModal, salaryModal, leaveModal, dismissModal } from '../hr.js';
import { documentsSection } from '../childx.js';

boot('employee', async ({ main }) => {
  const id = params().get('id');
  if (!id) { location.replace('staff.html'); return; }
  const crumb = h('div', { class: 'breadcrumb' }, h('a', { href: 'staff.html' }, L('← Все сотрудники', '← All staff')));

  async function render() {
    const d = await GET(`/api/staff/${id}`);
    if (!d) { mount(main, crumb, panel(emptyState(L('Сотрудник не найден', 'Employee not found')))); return; }
    const c = d.card;
    const p = d.profile || {};
    document.title = `${c.last_name} ${c.first_name} · Sunny Kids`;
    const act = async (fn, done) => { const r = await fn(); if (r) { toast(done || humanResult(r) || L('Сохранено', 'Saved')); render(); } };
    const kv = (pairs) => h('dl', { class: 'kv' }, pairs.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v === null || v === undefined || v === '' ? h('span', { class: 'muted' }, '—') : v)]));
    const bookExpired = p.medical_book_until && p.medical_book_until < todayISO();
    const docs = await documentsSection(id, render, 'staff');

    const actions = c.is_active ? [
      btn(L('Изменить оклад', 'Change salary'), () => act(() => salaryModal(c))),
      btn(L('Отпуск или больничный', 'Leave'), () => act(() => leaveModal([], c), L('Добавлено', 'Added'))),
      btn(L('Изменить данные', 'Edit details'), () => act(() => editStaffModal(c))),
      btn(L('Уволить', 'Dismiss'), () => act(() => dismissModal(c)), { kind: 'danger' }),
    ] : [];

    mount(main, crumb,
      pageHead({ title: c.full_name, sub: [c.position, c.is_active ? L(`работает с ${fmtDate(c.hire_date)}`, `since ${fmtDate(c.hire_date)}`) : L(`уволен ${fmtDate(c.termination_date)}`, `left on ${fmtDate(c.termination_date)}`)].join(' · '), actions }),
      c.leave_today ? h('div', { class: 'notice notice--warn', style: { marginBottom: '18px' } }, L('Сегодня: ', 'Today: '), h('strong', null, lbl('leaveType', c.leave_today).toLowerCase())) : null,
      bookExpired ? h('div', { class: 'notice notice--bad', style: { marginBottom: '18px' } }, L(`Санитарная книжка просрочена (${fmtDate(p.medical_book_until)}). Без неё работать с детьми нельзя.`, `The health book expired on ${fmtDate(p.medical_book_until)}.`)) : null,
      h('div', { class: 'cols' },
        section(L('Работа', 'Work'), null, h('div', { class: 'panel panel--pad' }, kv([
          [L('Должность', 'Position'), c.position],
          [L('Оклад сейчас', 'Current salary'), h('span', { class: 'money-big' }, fmtMoney(c.current_salary))],
          [L('Общий стаж', 'Total experience'), years(c.experience_months)],
          [L('Группы', 'Groups'), d.groups.filter((g) => !g.end_date).length ? d.groups.filter((g) => !g.end_date).map((g) => h('span', null, groupChip(g.group_name), ' ', lbl('teacherRole', g.role), ' ')) : null],
          [L('Телефон', 'Phone'), c.phone], [L('Эл. почта', 'Email'), c.email],
          [L('Вход в систему', 'Sign-in account'), c.db_login ? chip(c.db_login, 'info') : L('нет учётной записи', 'no account')],
        ]))),
        section(L('Личная карточка', 'Personal card'), null, h('div', { class: 'panel panel--pad' }, kv([
          [L('Дата рождения', 'Birth date'), fmtDate(p.birth_date)],
          [L('Адрес', 'Address'), p.address],
          [L('Образование', 'Education'), p.education ? lbl('education', p.education) : null],
          [L('Где учился', 'Institution'), [p.institution, p.specialty].filter(Boolean).join(', ')],
          [L('Медкнижка до', 'Health book until'), p.medical_book_until ? (bookExpired ? chip(fmtDate(p.medical_book_until), 'bad') : fmtDate(p.medical_book_until)) : chip(L('нет', 'none'), 'bad')],
          [L('Экстренный контакт', 'Emergency contact'), [p.emergency_contact, p.emergency_phone].filter(Boolean).join(', ')],
          [L('Заметки', 'Notes'), p.notes],
        ]), h('div', { style: { marginTop: '16px' } }, btn(L('Заполнить карточку', 'Edit the card'), () => act(() => profileModal(c, p)), { small: true }))))),
      docs,
      section(L('Зарплата по месяцам', 'Monthly pay'), h('span', null, h('a', { href: 'payroll.html' }, L('вся ведомость', 'full payroll')), ' · ', h('a', { href: 'staff.html?tab=timesheet&view=month' }, L('табель', 'timesheet'))), table({
        rows: d.payroll, empty: L('Зарплата ещё не рассчитывалась', 'No payroll yet'),
        cols: [
          { label: L('Месяц', 'Month'), cls: 'nowrap', render: (r) => fmtMonth(r.period_month) },
          { label: L('Оклад', 'Salary'), cls: 'num', render: (r) => fmtMoney(r.base_salary) },
          { label: L('Оплачено дней', 'Paid days'), cls: 'num', render: (r) => h('span', null, `${r.paid_days} / ${r.norm_days}`, r.absent_days || r.late_days ? h('div', { class: 'muted small' }, [r.absent_days ? L(`прогул ${r.absent_days}`, `absent ${r.absent_days}`) : '', r.late_days ? L(`опозд. ${r.late_days}`, `late ${r.late_days}`) : ''].filter(Boolean).join(', ')) : null) },
          { label: L('Начислено', 'Gross'), cls: 'num', render: (r) => fmtMoney(r.gross) },
          { label: L('Налоги и удержания', 'Taxes, deductions'), cls: 'num', render: (r) => fmtMoney(r.social_fund + r.income_tax + r.deduction) },
          { label: L('На руки', 'Net pay'), cls: 'num', render: (r) => h('b', null, fmtMoney(r.net_pay)) },
          { label: L('Статус', 'Status'), render: (r) => statusChip('payroll', r.status) },
        ] })),
      section(L('История оклада', 'Salary history'), L('прошлые изменения не стираются', 'past changes are never erased'), table({
        rows: d.salary,
        cols: [
          { label: L('С даты', 'From'), cls: 'nowrap', render: (r) => fmtDate(r.effective_from) },
          { label: L('Оклад', 'Salary'), cls: 'num', render: (r) => fmtMoney(r.base_salary) },
          { label: L('Причина', 'Reason'), render: (r) => r.reason || '' },
          { label: '', cls: 'actions', render: (r) => (r.is_future ? [chip(L('ещё не действует', 'not yet in force'), 'info'), ' ', btn(L('Отменить', 'Cancel'), async () => {
            if (!(await confirmBox({ title: L('Отменить изменение оклада?', 'Cancel the salary change?'), text: `${fmtDate(r.effective_from)}: ${fmtMoney(r.base_salary)}`, confirmLabel: L('Отменить изменение', 'Cancel the change'), danger: true }))) return;
            try { await DEL(`/api/salary/${r.salary_id}`); toast(L('Изменение отменено', 'Change cancelled')); render(); } catch (e) { toast(humanError(e).text, { tone: 'bad' }); }
          }, { small: true, kind: 'ghost' })] : null) },
        ] })),
      section(L('Отпуска и больничные', 'Leaves'), null, table({
        rows: d.leaves, empty: L('Не было', 'None'),
        cols: [
          { label: L('Что', 'Type'), render: (r) => statusChip('leaveType', r.leave_type) },
          { label: L('С', 'From'), cls: 'nowrap', render: (r) => fmtDate(r.start_date) }, { label: L('По', 'To'), cls: 'nowrap', render: (r) => fmtDate(r.end_date) },
          { label: L('Рабочих дней', 'Work days'), cls: 'num', render: (r) => r.work_days },
          { label: L('Заметка', 'Note'), render: (r) => r.note || '' },
          { label: '', cls: 'actions', render: (r) => (btn(L('Изменить', 'Edit'), () => act(() => leaveModal([], c, { ...r, staff_name: c.full_name }), L('Сохранено', 'Saved')), { small: true })) },
        ] })),
      d.groups.length ? section(L('Работа в группах', 'Group assignments'), L('включая прошлые', 'including past ones'), table({
        rows: d.groups, rowClass: (r) => (r.end_date ? 'is-dim' : ''),
        cols: [
          { label: L('Группа', 'Group'), render: (r) => groupChip(r.group_name) }, { label: L('Роль', 'Role'), render: (r) => lbl('teacherRole', r.role) },
          { label: L('С', 'From'), render: (r) => fmtDate(r.start_date) }, { label: L('По', 'To'), render: (r) => (r.end_date ? fmtDate(r.end_date) : L('сейчас', 'now')) },
        ] })) : null);
  }
  await render();
});
