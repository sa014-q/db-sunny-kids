import {
  boot, h, mount, L, GET, POST, PUT, DEL, params, pageHead, panel, emptyState, table, btn, field, input, select, textarea, openModal, confirmBox, toast, chip, groupChip, statusChip, lbl,
  fmtDate, optionsOf, humanError, errorNotice, formValues, fmtMonth, isAdmin, plural,
  csvBtn,
} from '../app.js';
import { dictDialog } from '../dicts.js';

const BLOOD = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

boot('medical', async ({ main, role }) => {
  const children = (await GET('/api/children')).filter((c) => c.status === 'active' || params().get('id') === String(c.child_id));
  let selected = Number(params().get('id')) || null;
  const list = h('div', { class: 'panel picklist' });
  const detail = h('div');
  const search = h('input', { class: 'input input--search', type: 'search', placeholder: L('Поиск по имени', 'Search by name'), style: { marginBottom: '10px', width: '100%' }, 'aria-label': L('Поиск по имени', 'Search by name') });

  function drawList() {
    const t = search.value.trim().toLowerCase();
    const shown = children.filter((c) => !t || c.child_name.toLowerCase().includes(t));
    mount(list, shown.length ? shown.map((c) => h('button', { class: 'pick', type: 'button', 'aria-current': c.child_id === selected ? 'true' : 'false', onclick: () => open(c.child_id) },
      h('div', { class: 'pick__name' }, c.child_name), h('div', { class: 'pick__meta' }, `${c.age_years} ${plural(c.age_years, L('год', 'year'), L('года', 'years'), L('лет', 'years'))} · ${c.group_name || L('не зачислен', 'not enrolled')}`)))
      : emptyState(L('Никого не нашли', 'Nobody found')));
  }
  search.addEventListener('input', drawList);

  async function open(id) {
    selected = id; history.replaceState(null, '', `medical.html?id=${id}`); drawList();
    mount(detail, h('div', { class: 'loading' }, L('Загрузка…', 'Loading…')));
    const data = await GET(`/api/medical/${id}`);
    const child = children.find((c) => c.child_id === id);
    const rec = data.record || {};
    const name = rec.child_name || (child && child.child_name) || '';
    const canDelete = role === 'admin';
    const form = h('form', { class: 'panel panel--pad', novalidate: false });
    const msg = h('div');
    form.append(msg, h('div', { class: 'formgrid' },
      field(L('Группа крови', 'Blood type'), select('blood_type', BLOOD.map((b) => ({ value: b, label: b })), { blank: L('— не указана —', '— unknown —'), value: rec.blood_type || '' })),
      field(L('Дата последнего осмотра', 'Last check-up'), input('last_checkup_date', { type: 'date', value: rec.last_checkup_date || '' })),
      field(L('Хронические заболевания', 'Chronic conditions'), textarea('chronic_conditions', { value: rec.chronic_conditions || '' }), { span2: true }),
      field(L('Постоянные лекарства', 'Regular medication'), textarea('regular_medication', { value: rec.regular_medication || '' })),
      field(L('Особые потребности', 'Special needs'), textarea('special_needs', { value: rec.special_needs || '' })),
      field(L('Врач', 'Doctor'), input('doctor_name', { value: rec.doctor_name || '', maxlength: 100 })), field(L('Телефон врача', 'Doctor phone'), input('doctor_phone', { value: rec.doctor_phone || '', maxlength: 20 })),
      field(L('Страховой номер', 'Insurance number'), input('insurance_number', { value: rec.insurance_number || '', maxlength: 30 })),
      field(L('Заметки', 'Notes'), textarea('notes', { value: rec.notes || '', rows: 2 }))),
      h('div', { class: 'toolbar', style: { marginTop: '14px', marginBottom: 0 } }, h('button', { class: 'btn btn--primary', type: 'submit' }, L('Сохранить медкарту', 'Save the record')),
        rec.updated_at ? h('span', { class: 'muted small' }, `${L('Обновлено', 'Updated')}: ${rec.updated_at}`) : h('span', { class: 'muted small' }, L('Карточка ещё не заполнялась', 'The record has not been filled in yet'))));
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); mount(msg);
      try { await PUT(`/api/medical/${id}`, formValues(form)); toast(L('Медкарта сохранена', 'Record saved')); open(id); } catch (err) { mount(msg, errorNotice(err)); }
    });

    const allergens = await GET('/api/allergens');
    const allergyModal = async (x) => {
      const r = await openModal({ title: x ? L('Изменить аллергию', 'Edit the allergy') : L('Аллергия', 'Allergy'), sub: x ? `${name} · ${x.allergen}` : name, submitLabel: L('Сохранить', 'Save'),
        build: () => h('div', { class: 'formgrid' },
          x ? null : field(L('Аллерген', 'Allergen'), select('allergen', allergens.map((a) => ({ value: a.allergen_id, label: a.name })), { required: true }),
            { hint: L('Нет в списке — «Справочник аллергенов» над таблицей', 'Not listed: use “Allergen list” above the table') }),
          field(L('Тяжесть', 'Severity'), select('severity', optionsOf('severity', ['mild', 'moderate', 'severe']), { required: true, value: x ? x.severity : undefined })),
          field(L('Реакция', 'Reaction'), input('reaction', { maxlength: 150, value: x ? x.reaction : '' }), { span2: true })),
        onSubmit: async (v) => { await POST(`/api/medical/${id}/allergies`, { allergen_id: x ? x.allergen_id : v.allergen, severity: v.severity, reaction: v.reaction }); toast(L('Аллергия сохранена', 'Allergy saved')); } });
      if (r) open(id);
    };
    const delAllergy = async (x) => {
      if (!(await confirmBox({ title: L('Удалить аллергию из медкарты?', 'Remove the allergy?'), text: `${name}: ${x.allergen}`, danger: true, confirmLabel: L('Удалить', 'Remove') }))) return;
      try { await DEL(`/api/medical/${id}/allergies/${x.allergen_id}`); toast(L('Удалено', 'Removed')); open(id); } catch (e) { toast(humanError(e).text, { tone: 'bad' }); }
    };
    const addAllergy = h('span', { style: { display: 'inline-flex', gap: '8px', flexWrap: 'wrap' } },
      btn(L('Справочник аллергенов…', 'Allergen list…'), async () => { if (await dictDialog('allergens', { base: '/api/allergens', idKey: 'allergen_id', canDelete: role === 'admin', note: L('Аллергены общие для медкарт и меню. Добавлять и переименовывать могут медсестра, повар и администратор, удалять — только администратор и только неиспользуемые.', 'Shared by medical records and the menu.') })) open(id); }, { small: true }),
      btn(L('Добавить аллергию', 'Add an allergy'), () => allergyModal(null), { small: true }));
    const addVacc = btn(L('Добавить прививку', 'Add a vaccination'), async () => {
      const r = await openModal({ title: L('Прививка', 'Vaccination'), sub: name, submitLabel: L('Сохранить', 'Save'),
        build: () => h('div', { class: 'formgrid' },
          field(L('Вакцина', 'Vaccine'), input('vaccine', { required: true, maxlength: 80 }), { span2: true }),
          field(L('Дата прививки', 'Date given'), input('date', { type: 'date', required: true })), field(L('Следующая', 'Next due'), input('next', { type: 'date' }), { hint: L('Должна быть позже даты прививки.', 'Must be after the date given.') })),
        onSubmit: async (v) => { await POST(`/api/medical/${id}/vaccinations`, { vaccine_name: v.vaccine, vaccination_date: v.date, next_due_date: v.next }); toast(L('Прививка записана', 'Vaccination saved')); } });
      if (r) open(id);
    }, { small: true });

    const editVacc = async (x) => {
      const r = await openModal({ title: L('Исправить прививку', 'Correct the vaccination'), sub: name, submitLabel: L('Сохранить', 'Save'),
        build: () => h('div', { class: 'formgrid' },
          field(L('Вакцина', 'Vaccine'), input('vaccine', { required: true, maxlength: 80, value: x.vaccine_name }), { span2: true }),
          field(L('Дата прививки', 'Date given'), input('date', { type: 'date', required: true, value: x.vaccination_date })), field(L('Следующая', 'Next due'), input('next', { type: 'date', value: x.next_due_date }))),
        onSubmit: (v) => PUT(`/api/vaccinations/${x.vaccination_id}`, { vaccine_name: v.vaccine, vaccination_date: v.date, next_due_date: v.next }) });
      if (r) { toast(L('Сохранено', 'Saved')); open(id); }
    };
    const delVacc = async (x) => {
      if (!(await confirmBox({ title: L('Удалить запись о прививке?', 'Delete the vaccination record?'), text: `${x.vaccine_name} · ${fmtDate(x.vaccination_date)}`, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
      try { await DEL(`/api/vaccinations/${x.vaccination_id}`); toast(L('Удалено', 'Deleted')); open(id); } catch (e) { toast(humanError(e).text, { tone: 'bad' }); }
    };
    mount(detail,
      h('div', { class: 'page-head' }, h('div', { class: 'page-head__text' }, h('h2', { class: 'section__title', style: { fontSize: '20px' } }, name),
        h('p', { class: 'muted' }, child ? `${child.age_years} ${plural(child.age_years, L('год', 'year'), L('года', 'years'), L('лет', 'years'))} · ${child.group_name || ''}` : ''))),
      form,
      h('section', { class: 'section' }, h('div', { class: 'section__head' }, h('h3', { class: 'section__title' }, L('Аллергии', 'Allergies')), h('span', { class: 'grow' }), addAllergy),
        table({ rows: data.allergies, empty: L('Аллергий не отмечено', 'No allergies recorded'),
          cols: [{ label: L('Аллерген', 'Allergen'), render: (r) => r.allergen }, { label: L('Тяжесть', 'Severity'), render: (r) => statusChip('severity', r.severity) }, { label: L('Реакция', 'Reaction'), render: (r) => r.reaction || '' },
            { label: '', cls: 'actions', render: (r) => (r.allergen_id ? [btn(L('Изменить', 'Edit'), () => allergyModal(r), { small: true }), btn('✕', () => delAllergy(r), { small: true, kind: 'ghost', title: L('Удалить', 'Remove') })] : null) }] })),
      h('section', { class: 'section' }, h('div', { class: 'section__head' }, h('h3', { class: 'section__title' }, L('Прививки', 'Vaccinations')), h('span', { class: 'grow' }), addVacc),
        table({ rows: data.vaccinations, empty: L('Прививок не записано', 'No vaccinations recorded'),
          cols: [{ label: L('Вакцина', 'Vaccine'), render: (r) => r.vaccine_name }, { label: L('Дата', 'Date'), render: (r) => fmtDate(r.vaccination_date) }, { label: L('Следующая', 'Next due'), render: (r) => (r.next_due_date ? fmtDate(r.next_due_date) : '') },
            { label: '', cls: 'actions', render: (r) => (r.vaccination_id ? [btn(L('Изменить', 'Edit'), () => editVacc(r), { small: true }),
              isAdmin() ? btn('✕', () => delVacc(r), { small: true, kind: 'ghost', title: L('Удалить запись', 'Delete the record') }) : null] : null) }] })));
  }

  main.append(pageHead({ title: L('Медицина', 'Medical'), sub: L('Медицинские данные доступны только медсестре и администратору. Остальные роли получают отказ от самой базы данных.', 'Medical data is available only to the nurse and the administrator. Other roles are refused by the database itself.'),
    actions: [csvBtn('medical', {}, L('Медкарты CSV', 'Records CSV')), csvBtn('vaccinations', {}, L('Прививки CSV', 'Vaccinations CSV')), csvBtn('allergies', {}, L('Аллергии CSV', 'Allergies CSV'))] }),
    h('div', { class: 'split' }, h('div', null, search, list), detail));
  drawList();
  if (selected) await open(selected); else mount(detail, panel(emptyState(L('Выберите ребёнка слева', 'Pick a child on the left'), L('Здесь откроется медкарта, аллергии и прививки.', 'The medical record, allergies and vaccinations open here.'))));
});
