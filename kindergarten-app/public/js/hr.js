import {
  h, L, GET, POST, PUT, openModal, field, input, select, textarea, optionsOf, toast, todayISO, fmtMoney, humanResult,
} from './app.js';

export const years = (months) => {
  const y = Math.floor((months || 0) / 12);
  const m = (months || 0) % 12;
  if (L('ru', 'en') === 'en') return y ? `${y} y ${m} m` : `${m} m`;
  const yw = y % 10 === 1 && y % 100 !== 11 ? 'год' : [2, 3, 4].includes(y % 10) && ![12, 13, 14].includes(y % 100) ? 'года' : 'лет';
  return y ? `${y} ${yw}${m ? ` ${m} мес.` : ''}` : `${m} мес.`;
};

const positionOptions = (positions) => positions.map((p) => ({ value: p.position_id, label: p.title }));

export async function hireModal() {
  const positions = await GET('/api/positions');
  let salaryInput;
  const r = await openModal({
    title: L('Принять сотрудника', 'Hire an employee'), submitLabel: L('Принять на работу', 'Hire'),
    build: () => {
      const pos = select('position_id', positionOptions(positions), { required: true, blank: L('Выберите должность', 'Choose a position') });
      salaryInput = input('salary', { type: 'number', min: '1', step: 'any' });
      pos.addEventListener('change', () => {
        const p = positions.find((x) => String(x.position_id) === pos.value);
        salaryInput.placeholder = p && p.default_salary ? String(p.default_salary) : '';
      });
      return h('div', { class: 'formgrid' },
        field(L('Фамилия', 'Last name'), input('last_name', { required: true, maxlength: 50 })),
        field(L('Имя', 'First name'), input('first_name', { required: true, maxlength: 50 })),
        field(L('Отчество', 'Middle name'), input('middle_name', { maxlength: 50 })),
        field(L('Должность', 'Position'), pos),
        field(L('Телефон', 'Phone'), input('phone', { required: true, placeholder: '+996555123456', maxlength: 20 })),
        field(L('Эл. почта', 'Email'), input('email', { type: 'email', maxlength: 100 })),
        field(L('Дата приёма', 'Hire date'), input('hire_date', { type: 'date', required: true, value: todayISO() })),
        field(L('Оклад, сом', 'Salary, KGS'), salaryInput, { hint: L('Пусто — возьмётся рекомендуемый оклад должности.', 'Empty — the position’s default salary is used.') }));
    },
    onSubmit: (v) => POST('/api/staff', v),
  });
  if (r) toast(humanResult(r), { detail: r.base_salary ? `${L('Оклад', 'Salary')}: ${fmtMoney(r.base_salary)}` : null });
  return r;
}

export async function editStaffModal(card) {
  const positions = await GET('/api/positions');
  return openModal({
    title: L('Изменить данные', 'Edit details'), sub: card.full_name,
    build: () => h('div', { class: 'formgrid' },
      field(L('Фамилия', 'Last name'), input('last_name', { required: true, value: card.last_name })),
      field(L('Имя', 'First name'), input('first_name', { required: true, value: card.first_name })),
      field(L('Отчество', 'Middle name'), input('middle_name', { value: card.middle_name || '' })),
      field(L('Должность', 'Position'), select('position_id', positionOptions(positions), { required: true, value: card.position_id })),
      field(L('Телефон', 'Phone'), input('phone', { required: true, value: card.phone })),
      field(L('Эл. почта', 'Email'), input('email', { type: 'email', value: card.email || '' })),
      field(L('Учётная запись MySQL', 'MySQL account'), input('db_login', { value: card.db_login || '', maxlength: 32 }),
        { span2: true, hint: L('Через неё сотрудник входит в систему. Саму учётную запись создаёт администратор базы данных.', 'The person signs in with it. The account itself is created by the database administrator.') })),
    onSubmit: (v) => PUT(`/api/staff/${card.staff_id}`, v),
  });
}

export function profileModal(card, p) {
  return openModal({
    title: L('Личная карточка', 'Personal card'), sub: card.full_name,
    build: () => h('div', { class: 'formgrid' },
      field(L('Дата рождения', 'Birth date'), input('birth_date', { type: 'date', value: p.birth_date || '' })),
      field(L('Образование', 'Education'), select('education', optionsOf('education', ['secondary', 'vocational', 'higher', 'master']), { blank: '—', value: p.education || '' })),
      field(L('Адрес', 'Address'), input('address', { value: p.address || '', maxlength: 200 }), { span2: true }),
      field(L('Учебное заведение', 'Institution'), input('institution', { value: p.institution || '', maxlength: 150 })),
      field(L('Специальность', 'Specialty'), input('specialty', { value: p.specialty || '', maxlength: 100 })),
      field(L('Стаж до прихода в сад, месяцев', 'Experience before joining, months'), input('prior_experience_months', { type: 'number', min: '0', max: '720', value: p.prior_experience_months || 0 })),
      field(L('Санитарная книжка действует до', 'Health book valid until'), input('medical_book_until', { type: 'date', value: p.medical_book_until || '' })),
      field(L('Кому звонить в экстренном случае', 'Emergency contact'), input('emergency_contact', { value: p.emergency_contact || '', maxlength: 100 })),
      field(L('Телефон для экстренной связи', 'Emergency phone'), input('emergency_phone', { value: p.emergency_phone || '', maxlength: 20, placeholder: '+996700123456' })),
      field(L('Заметки', 'Notes'), textarea('notes', { value: p.notes || '', maxlength: 255 }), { span2: true })),
    onSubmit: (v) => PUT(`/api/staff/${card.staff_id}/profile`, v),
  });
}

export function salaryModal(card) {
  const next = new Date(); next.setMonth(next.getMonth() + 1, 1);
  const first = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
  return openModal({
    title: L('Изменить оклад', 'Change salary'), sub: `${card.full_name} · ${L('сейчас', 'now')} ${fmtMoney(card.current_salary)}`,
    build: () => h('div', null,
      h('div', { class: 'notice notice--info' }, L('Старый оклад не стирается: в истории останется, сколько человек получал и когда оклад изменился.', 'The old salary is not erased: the history keeps what the person earned and when it changed.')),
      h('div', { class: 'formgrid' },
        field(L('Новый оклад, сом', 'New salary, KGS'), input('salary', { type: 'number', required: true, min: '1', step: 'any' })),
        field(L('Действует с', 'Effective from'), input('effective_from', { type: 'date', required: true, value: first }), { hint: L('Не раньше начала текущего месяца.', 'Not earlier than this month.') }),
        field(L('Причина', 'Reason'), input('reason', { maxlength: 150, placeholder: L('Например: повышение квалификации', 'e.g. new qualification') }), { span2: true }))),
    onSubmit: (v) => POST(`/api/staff/${card.staff_id}/salary`, v),
  });
}

export function leaveModal(staffList, preset, existing) {
  const e = existing || {};
  return openModal({
    title: existing ? L('Изменить отпуск / больничный', 'Edit the leave') : L('Отпуск или больничный', 'Leave or sick leave'),
    sub: preset ? preset.full_name : existing ? existing.staff_name : null, submitLabel: existing ? L('Сохранить', 'Save') : L('Добавить', 'Add'),
    build: () => h('div', { class: 'formgrid' },
      preset || existing ? null : field(L('Сотрудник', 'Employee'), select('staff_id', staffList.filter((s) => s.is_active).map((s) => ({ value: s.staff_id, label: `${s.full_name} · ${s.position}` })), { required: true, blank: L('Выберите', 'Choose') }), { span2: true }),
      field(L('Что это', 'Type'), select('leave_type', optionsOf('leaveType', ['vacation', 'sick', 'unpaid', 'study']), { required: true, value: e.leave_type }), { span2: true,
        hint: L('Отпуск, больничный и учебный оплачиваются, «за свой счёт» уменьшает зарплату.', 'Vacation, sick and study leave are paid; unpaid leave reduces the salary.') }),
      field(L('С', 'From'), input('start_date', { type: 'date', required: true, value: e.start_date || todayISO() })),
      field(L('По (включительно)', 'To (inclusive)'), input('end_date', { type: 'date', required: true, value: e.end_date || todayISO() })),
      field(L('Заметка', 'Note'), input('note', { maxlength: 200, value: e.note, placeholder: L('Например: больничный лист № 123', 'e.g. sick note no. 123') }), { span2: true })),
    onSubmit: (v) => (existing ? PUT(`/api/leaves/${existing.leave_id}`, v) : POST(`/api/staff/${preset ? preset.staff_id : v.staff_id}/leaves`, v)),
  });
}

export function dismissModal(card) {
  return openModal({
    title: L('Уволить сотрудника', 'Dismiss the employee'), sub: card.full_name, submitLabel: L('Уволить', 'Dismiss'), kind: 'danger',
    build: () => h('div', null,
      h('div', { class: 'notice notice--warn' }, L('Сотрудник перестанет числиться в группах и в расписании. Его история (оклады, зарплата, отпуска) сохранится.', 'The person is removed from groups and the timetable. The history (salaries, payroll, leaves) is kept.')),
      h('div', { class: 'formgrid' }, field(L('Последний рабочий день', 'Last working day'), input('date', { type: 'date', required: true, value: todayISO(), max: todayISO() })))),
    onSubmit: (v) => POST(`/api/staff/${card.staff_id}/dismiss`, v),
  });
}

export function positionModal(p) {
  return openModal({
    title: p ? L('Изменить должность', 'Edit position') : L('Новая должность', 'New position'), submitLabel: p ? L('Сохранить', 'Save') : L('Добавить должность', 'Add position'),
    build: () => {
      const cb = h('input', { type: 'checkbox', name: 'is_teaching', checked: !!(p && p.is_teaching) });
      return h('div', { class: 'formgrid' },
        field(L('Название', 'Title'), input('title', { required: true, maxlength: 50, value: p ? p.title : '', placeholder: L('Например: Логопед', 'e.g. Speech therapist') }), { span2: true }),
        field(L('Рекомендуемый оклад, сом', 'Default salary, KGS'), input('default_salary', { type: 'number', min: '1', step: 'any', value: p && p.default_salary ? String(p.default_salary) : '' }),
          { hint: L('Подставится при приёме на работу.', 'Suggested when hiring.') }),
        h('label', { class: 'check', style: { alignSelf: 'center' } }, cb, L('Работает с детьми в группе', 'Works with a group of children')));
    },
    onSubmit: (v) => (p ? PUT(`/api/positions/${p.position_id}`, v) : POST('/api/positions', v)),
  });
}
