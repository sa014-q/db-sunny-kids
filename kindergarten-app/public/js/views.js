import {
  h, L, GET, POST, openModal, field, input, select, textarea, optionsOf, table, panel, emptyState, section, chip, groupChip, statusChip,
  cubbies, lbl, fmtDate, fmtMoney, fmtMonth, fmtPct, fmtNum, fmtTime, todayISO, toast, humanResult, groupStyle, plural,
} from './app.js';

const done = (res, msg) => { toast(msg || humanResult(res)); return res; };

export async function registerChildModal() {
  const plans = await GET('/api/fee-plans');
  return openModal({
    title: L('Регистрация ребёнка и родителя', 'Register a child and a parent'),
    sub: L('Одна транзакция: если хоть что-то не сохранится, не сохранится ничего.', 'One transaction: if anything fails, nothing is saved.'),
    submitLabel: L('Зарегистрировать', 'Register'),
    build: () => h('div', { class: 'formgrid' },
      h('div', { class: 'fieldset-title' }, L('Ребёнок', 'Child')),
      field(L('Фамилия', 'Last name'), input('c_last', { required: true, maxlength: 50 })),
      field(L('Имя', 'First name'), input('c_first', { required: true, maxlength: 50 })),
      field(L('Отчество', 'Middle name'), input('c_middle', { maxlength: 50 })),
      field(L('Дата рождения', 'Date of birth'), input('c_birth', { type: 'date', required: true, max: todayISO() }), { hint: L('Возраст от 1 до 8 лет, проверяет триггер.', 'Age 1 to 8, checked by a trigger.') }),
      field(L('Пол', 'Gender'), select('c_gender', optionsOf('gender', ['M', 'F']), { required: true })),
      field(L('Тариф', 'Fee plan'), select('c_plan', plans.map((p) => ({ value: p.fee_plan_id, label: `${p.name} · ${fmtMoney(p.monthly_fee)}` })), { required: true })),
      field(L('Адрес', 'Address'), input('c_address', { maxlength: 200 }), { span2: true }),
      h('div', { class: 'fieldset-title' }, L('Родитель или опекун', 'Parent or guardian')),
      field(L('Фамилия', 'Last name'), input('p_last', { required: true, maxlength: 50 })),
      field(L('Имя', 'First name'), input('p_first', { required: true, maxlength: 50 })),
      field(L('Отчество', 'Middle name'), input('p_middle', { maxlength: 50 })),
      field(L('Телефон', 'Phone'), input('p_phone', { required: true, placeholder: '+996555123456', maxlength: 20 }), { hint: L('Если такой телефон уже есть, берётся существующий родитель (брат или сестра).', 'If this phone already exists, the existing parent is reused (a sibling’s parent).') }),
      field('E-mail', input('p_email', { type: 'email', maxlength: 100 })),
      field(L('Кем приходится', 'Relationship'), select('p_rel', optionsOf('relationship', ['mother', 'father', 'guardian', 'grandmother', 'grandfather', 'other']), { required: true }))),
    onSubmit: async (v) => done(await POST('/api/children', {
      child: { last_name: v.c_last, first_name: v.c_first, middle_name: v.c_middle, birth_date: v.c_birth, gender: v.c_gender, address: v.c_address, fee_plan_id: v.c_plan },
      parent: { last_name: v.p_last, first_name: v.p_first, middle_name: v.p_middle, phone: v.p_phone, email: v.p_email, relationship: v.p_rel },
    })),
  });
}

export async function addParentModal(child) {
  return openModal({
    title: L('Добавить родителя или опекуна', 'Add a parent or guardian'), sub: child.child_name, submitLabel: L('Добавить', 'Add'),
    build: () => h('div', { class: 'formgrid' },
      field(L('Фамилия', 'Last name'), input('last', { required: true, maxlength: 50 })),
      field(L('Имя', 'First name'), input('first', { required: true, maxlength: 50 })),
      field(L('Отчество', 'Middle name'), input('middle', { maxlength: 50 })),
      field(L('Телефон', 'Phone'), input('phone', { required: true, placeholder: '+996555123456' })),
      field('E-mail', input('email', { type: 'email' })),
      field(L('Кем приходится', 'Relationship'), select('rel', optionsOf('relationship', ['mother', 'father', 'guardian', 'grandmother', 'grandfather', 'other']), { required: true })),
      h('label', { class: 'span2', style: { display: 'flex', gap: '8px', alignItems: 'center' } }, h('input', { type: 'checkbox', name: 'primary' }), L('Сделать основным контактом (прежний перестанет быть основным)', 'Make the main contact (the previous one stops being the main contact)'))),
    onSubmit: async (v) => done(await POST(`/api/children/${child.child_id}/parents`, { last_name: v.last, first_name: v.first, middle_name: v.middle, phone: v.phone, email: v.email, relationship: v.rel, is_primary: v.primary })),
  });
}

async function groupOptions(excludeId) {
  const g = await GET('/api/groups');
  return g.groups.filter((x) => x.group_id !== excludeId).map((x) => ({
    value: x.group_id,
    label: `${x.group_name} · ${x.free_places > 0 ? L(`свободно ${x.free_places} из ${x.capacity}`, `${x.free_places} of ${x.capacity} free`) : L('мест нет', 'full')}`,
  }));
}

export async function enrollModal(child) {
  const opts = await groupOptions(null);
  return openModal({
    title: L('Зачислить в группу', 'Enrol in a group'), sub: child.child_name, submitLabel: L('Зачислить', 'Enrol'),
    build: () => h('div', { class: 'formgrid' },
      field(L('Группа', 'Group'), select('group', opts, { required: true }), { hint: L('Лимит мест проверяет база данных (триггер). Попробуйте выбрать полную группу: зачисление будет отклонено.', 'The database enforces the capacity limit (a trigger). Try a full group: the enrolment will be rejected.') }),
      field(L('С даты', 'From'), input('date', { type: 'date', required: true, value: todayISO(), max: todayISO() }))),
    onSubmit: async (v) => done(await POST(`/api/children/${child.child_id}/enroll`, { group_id: v.group, start_date: v.date })),
  });
}

export async function transferModal(child) {
  const opts = await groupOptions(child.group_id);
  return openModal({
    title: L('Перевести в другую группу', 'Transfer to another group'), sub: `${child.child_name} · ${L('сейчас', 'now in')} ${child.group_name || '—'}`, submitLabel: L('Перевести', 'Transfer'),
    build: () => h('div', { class: 'formgrid' },
      field(L('Новая группа', 'New group'), select('group', opts, { required: true }), { hint: L('Если в новой группе нет мест, весь перевод откатывается.', 'If the new group is full, the whole transfer is rolled back.') }),
      field(L('Дата перевода', 'Transfer date'), input('date', { type: 'date', required: true, value: todayISO(), max: todayISO() })),
      field(L('Причина', 'Reason'), input('reason', { maxlength: 255 }), { span2: true, hint: L('Запись останется в журнале переводов навсегда.', 'The entry stays in the transfer log for good.') })),
    onSubmit: async (v) => done(await POST(`/api/children/${child.child_id}/transfer`, { group_id: v.group, date: v.date, reason: v.reason })),
  });
}

export async function withdrawModal(child) {
  return openModal({
    title: L('Ребёнок выбывает из сада', 'Child leaves the kindergarten'), sub: child.child_name, submitLabel: L('Подтвердить выбытие', 'Confirm'), kind: 'danger',
    build: () => h('div', { class: 'formgrid' },
      field(L('Причина', 'Reason'), select('reason', [{ value: 'graduated', label: L('Выпуск', 'Graduation') }, { value: 'withdrawn', label: L('Отчисление', 'Withdrawal') }], { required: true })),
      field(L('Последний день', 'Last day'), input('date', { type: 'date', required: true, value: todayISO() }))),
    onSubmit: async (v) => done(await POST(`/api/children/${child.child_id}/withdraw`, { date: v.date, reason: v.reason })),
  });
}

export async function assignTeacherModal(group) {
  const staff = await GET('/api/teaching-staff');
  return openModal({
    title: L('Назначить воспитателя', 'Assign a teacher'), sub: group.group_name, submitLabel: L('Назначить', 'Assign'),
    build: () => h('div', { class: 'formgrid' },
      field(L('Сотрудник', 'Staff member'), select('staff', staff.map((s) => ({ value: s.staff_id, label: `${s.name} · ${lbl('position', s.position)}` })), { required: true }), { span2: true }),
      field(L('Роль', 'Role'), select('role', optionsOf('teacherRole', ['assistant', 'lead']), { required: true }), { hint: L('Новый ведущий воспитатель автоматически заменяет прежнего.', 'A new lead teacher automatically replaces the previous one.') }),
      field(L('С даты', 'From'), input('date', { type: 'date', required: true, value: todayISO() }))),
    onSubmit: async (v) => done(await POST(`/api/groups/${group.group_id}/teachers`, { staff_id: v.staff, role: v.role, start_date: v.date }), L('Воспитатель назначен', 'Teacher assigned')),
  });
}

export function attendanceMeter(r) {
  const total = Number(r.days_recorded || r.records || 0) || (r.present + r.sick + r.excused + r.unexcused) || 1;
  const w = (n) => `${(100 * Number(n || 0)) / total}%`;
  return h('div', { class: 'pct' },
    h('div', { class: 'meter', title: `${L('Присутствует', 'Present')} ${r.present} · ${L('болеет', 'sick')} ${r.sick} · ${L('уважительная', 'excused')} ${r.excused} · ${L('без причины', 'unexcused')} ${r.unexcused}` },
      h('i', { class: 'm-present', style: { width: w(r.present) } }), h('i', { class: 'm-sick', style: { width: w(r.sick) } }),
      h('i', { class: 'm-excused', style: { width: w(r.excused) } }), h('i', { class: 'm-unexcused', style: { width: w(r.unexcused) } })),
    h('span', { class: 'num' }, fmtPct(r.attendance_pct)));
}

export function parentsTable(rows) {
  return table({
    rows, empty: L('Родители не указаны', 'No parents on file'),
    cols: [
      { label: L('Родитель', 'Parent'), render: (r) => r.parent_name },
      { label: L('Кем приходится', 'Relationship'), render: (r) => lbl('relationship', r.relationship) },
      { label: L('Телефон', 'Phone'), cls: 'nowrap', render: (r) => r.phone },
      ...(rows.some((r) => r.email !== undefined) ? [{ label: 'E-mail', render: (r) => r.email || '' }] : []),
      { label: L('Контакт', 'Contact'), render: (r) => (r.is_primary_contact ? chip(L('основной', 'main'), 'info') : '') },
      { label: L('Забирает', 'Pick-up'), render: (r) => (r.can_pick_up ? L('да', 'yes') : chip(L('нельзя', 'not allowed'), 'bad')) },
    ],
  });
}

export function childReport(data, { parents = true } = {}) {
  const c = data.card;
  if (!c) return panel(emptyState(L('Ребёнок не найден', 'Child not found')));
  const kv = h('dl', { class: 'kv' },
    h('dt', null, L('Дата рождения', 'Date of birth')), h('dd', null, `${fmtDate(c.birth_date)} · ${c.age_years} ${plural(c.age_years, L('год', 'year'), L('года', 'years'), L('лет', 'years'))}`),
    h('dt', null, L('Пол', 'Gender')), h('dd', null, lbl('gender', c.gender)),
    h('dt', null, L('Адрес', 'Address')), h('dd', null, c.address || '—'),
    h('dt', null, L('Группа', 'Group')), h('dd', null, c.current_group ? groupChip(c.current_group) : chip(L('не зачислен', 'not enrolled'), 'warn')),
    h('dt', null, L('Тариф', 'Fee plan')), h('dd', null, `${c.fee_plan} · ${fmtMoney(c.monthly_fee)} ${L('в месяц', 'a month')}`),
    h('dt', null, L('Статус', 'Status')), h('dd', null, statusChip('childStatus', c.status)),
    c.benefits ? h('dt', null, L('Льгота', 'Benefit')) : null, c.benefits ? h('dd', null, c.benefits) : null,
    h('dt', null, L('Долг сейчас', 'Balance due')), h('dd', null, c.balance_due > 0 ? chip(fmtMoney(c.balance_due), 'bad') : chip(L('нет долга', 'nothing owed'), 'ok')));
  const history = h('div', { class: 'panel panel--pad' }, data.history.length ? h('ul', { class: 'timeline' }, data.history.map((e) =>
    h('li', { style: groupStyle(e.group_name) },
      h('div', { class: 'timeline__title' }, e.group_name),
      h('div', { class: 'muted small' }, `${fmtDate(e.start_date)} — ${e.end_date ? fmtDate(e.end_date) : L('по сегодня', 'to date')}`,
        e.end_reason ? ` · ${lbl('endReason', e.end_reason)}` : '', e.transfer_reason ? ` · ${L('перевод', 'transfer')}: ${e.transfer_reason}` : '')))) : emptyState(L('Нет зачислений', 'No enrolments')));
  return h('div', null,
    h('div', { class: 'cols' },
      section(L('Карточка', 'Profile'), null, h('div', { class: 'panel panel--pad' }, kv)),
      section(L('История групп', 'Group history'), L('включая переводы', 'including transfers'), history)),
    parents ? section(L('Родители и опекуны', 'Parents and guardians'), null, parentsTable(data.parents)) : null,
    section(L('Посещаемость по месяцам', 'Attendance by month'), null, table({
      rows: data.attendance, empty: L('Отметок пока нет', 'No attendance recorded yet'),
      cols: [
        { label: L('Месяц', 'Month'), render: (r) => fmtMonth(r.month + '-01') }, { label: L('Дней', 'Days'), cls: 'num', render: (r) => r.days_recorded },
        { label: L('Был', 'Present'), cls: 'num', render: (r) => r.present }, { label: L('Болел', 'Sick'), cls: 'num', render: (r) => r.sick },
        { label: L('Уваж.', 'Excused'), cls: 'num', render: (r) => r.excused }, { label: L('Без причины', 'Unexcused'), cls: 'num', render: (r) => r.unexcused },
        { label: L('Посещаемость', 'Attendance'), render: (r) => attendanceMeter(r) },
      ] })),
    section(L('Счета и оплата', 'Charges and payments'), null, table({
      rows: data.finance, empty: L('Счетов пока нет', 'No charges yet'),
      cols: [
        { label: L('Месяц', 'Month'), render: (r) => fmtMonth(r.period_month) },
        { label: L('Начислено', 'Charged'), cls: 'num', render: (r) => h('span', null, fmtMoney(r.amount),
          r.discount_amount > 0 ? h('div', { class: 'muted small' }, L(`тариф ${fmtMoney(r.base_amount)} − льгота ${fmtMoney(r.discount_amount)}`, `fee ${fmtMoney(r.base_amount)} − ${fmtMoney(r.discount_amount)}`)) : null,
          r.services_amount > 0 ? h('div', { class: 'muted small', title: r.services || '' }, L(`+ услуги ${fmtMoney(r.services_amount)}`, `+ services ${fmtMoney(r.services_amount)}`)) : null) },
        { label: L('Оплачено', 'Paid'), cls: 'num', render: (r) => fmtMoney(r.paid_amount) }, { label: L('Остаток', 'Balance'), cls: 'num', render: (r) => fmtMoney(r.balance) },
        { label: L('Срок', 'Due'), render: (r) => fmtDate(r.due_date) },
        { label: L('Статус', 'Status'), render: (r) => (r.is_overdue ? chip(L('просрочен', 'overdue'), 'bad') : statusChip('payStatus', r.payment_status)) },
      ] })));
}

export function groupReport(data, { teachers = true, rosterLink = true } = {}) {
  const g = data.overview;
  if (!g) return panel(emptyState(L('Группа не найдена или недоступна', 'Group not found or not available')));
  const name = g.group_name;
  const head = g.capacity !== undefined ? h('div', { class: 'panel panel--pad stripe', style: groupStyle(name, g.group_id) },
    h('div', { class: 'cols', style: { gap: '18px' } },
      h('dl', { class: 'kv' },
        h('dt', null, L('Кабинет', 'Room')), h('dd', null, g.room || '—'),
        h('dt', null, L('Возраст', 'Ages')), h('dd', null, `${g.age_range} ${L('лет', 'y.o.')}`),
        h('dt', null, L('Занято', 'Taken')), h('dd', null, h('strong', null, `${g.enrolled} / ${g.capacity}`), ' ', g.free_places === 0 ? chip(L('мест нет', 'full'), 'bad') : chip(L(`свободно ${g.free_places}`, `${g.free_places} free`), 'ok')),
        h('dt', null, L('Ведущий', 'Lead teacher')), h('dd', null, g.lead_teacher || '—'),
        h('dt', null, L('Помощники', 'Assistants')), h('dd', null, g.assistants || '—')),
      cubbies({ name, id: g.group_id, capacity: g.capacity, roster: data.roster, large: true }))) : null;
  const roster = table({
    rows: data.roster, empty: L('В группе пока нет детей', 'No children in this group yet'),
    cols: [
      { label: L('Ребёнок', 'Child'), render: (r) => (rosterLink ? h('a', { href: `child.html?id=${r.child_id}` }, r.child_name) : r.child_name) },
      { label: L('Возраст', 'Age'), cls: 'num', render: (r) => r.age_years }, { label: L('Дата рождения', 'Born'), render: (r) => fmtDate(r.birth_date) },
      ...(data.roster.some((r) => r.in_group_since) ? [{ label: L('В группе с', 'In group since'), render: (r) => fmtDate(r.in_group_since) }] : []),
    ],
  });
  const tt = teachers ? section(L('Воспитатели', 'Teachers'), L('текущие и прежние', 'current and former'), table({
    rows: data.teachers, empty: L('Воспитатели не назначены', 'No teachers assigned'),
    cols: [
      { label: L('Сотрудник', 'Staff member'), render: (r) => r.teacher }, { label: L('Должность', 'Position'), render: (r) => lbl('position', r.position) },
      { label: L('Роль', 'Role'), render: (r) => lbl('teacherRole', r.role) }, { label: L('С', 'From'), render: (r) => fmtDate(r.start_date) },
      { label: L('По', 'To'), render: (r) => (r.end_date ? fmtDate(r.end_date) : chip(L('работает', 'current'), 'ok')) },
    ],
    rowClass: (r) => (r.end_date ? 'is-dim' : ''),
  })) : null;
  return h('div', null, head, section(L('Состав группы', 'Roster'), `${data.roster.length} ${plural(data.roster.length, L('ребёнок', 'child'), L('ребёнка', 'children'), L('детей', 'children'))}`, roster), tt);
}
