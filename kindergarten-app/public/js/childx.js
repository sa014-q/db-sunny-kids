import {
  h, L, GET, POST, PUT, DEL, openModal, confirmBox, toast, field, input, select, btn, chip, statusChip, table, section, lbl, optionsOf,
  fmtDate, fmtMoney, fmtNum, todayISO, humanError, humanResult,
} from './app.js';

const RELS = ['mother', 'father', 'guardian', 'grandmother', 'grandfather', 'other'];
const fail = (e) => toast(humanError(e).text, { tone: 'bad', ms: 8000 });

export async function editChildModal(id) {
  const [d, plans] = await Promise.all([GET(`/api/children/${id}/edit`), GET('/api/fee-plans')]);
  const c = d.child;
  return openModal({
    title: L('Редактировать данные ребёнка', 'Edit the child'), sub: `${c.last_name} ${c.first_name}`, submitLabel: L('Сохранить', 'Save'),
    build: () => h('div', null,
      h('div', { class: 'formgrid' },
        field(L('Фамилия', 'Last name'), input('last_name', { required: true, maxlength: 50, value: c.last_name })),
        field(L('Имя', 'First name'), input('first_name', { required: true, maxlength: 50, value: c.first_name })),
        field(L('Отчество', 'Middle name'), input('middle_name', { maxlength: 50, value: c.middle_name })),
        field(L('Дата рождения', 'Date of birth'), input('birth_date', { type: 'date', required: true, value: c.birth_date })),
        field(L('Пол', 'Gender'), select('gender', [{ value: 'M', label: L('Мальчик', 'Boy') }, { value: 'F', label: L('Девочка', 'Girl') }], { value: c.gender })),
        field(L('Тариф', 'Fee plan'), select('fee_plan_id', plans.map((p) => ({ value: p.fee_plan_id, label: `${p.name} · ${fmtMoney(p.monthly_fee)}` })), { value: c.fee_plan_id }),
          { hint: L('Новый тариф попадёт в следующие счета. Текущий месяц — кнопкой «Пересчитать счета месяца».', 'Applies to the next charges; recalculate the current month on the Fees page.') }),
        field(L('Адрес', 'Address'), input('address', { maxlength: 200, value: c.address }), { span2: true }),
        field(L('Статус', 'Status'), select('status', optionsOf('childStatus', ['active', 'graduated', 'withdrawn']), { value: c.status }),
          { hint: L('«Выпущен» или «Выбыл» закроет текущую группу сегодняшним днём.', '“Graduated” or “Withdrawn” closes the current group today.') }),
        field(L('Дата регистрации', 'Registered on'), input('registered_on', { type: 'date', value: c.registered_on, max: todayISO() })))),
    onSubmit: async (v) => { const r = await PUT(`/api/children/${id}`, v); toast(humanResult(r)); return r; },
  });
}

export async function deleteChild(id, name) {
  const ok = await confirmBox({ title: L('Удалить карточку ребёнка?', 'Delete the child?'), danger: true, confirmLabel: L('Удалить', 'Delete'),
    text: L(`«${name}» будет удалён вместе с медкартой, льготами и документами. Родители, у которых нет других детей и платежей, тоже удалятся. Удалить можно только ребёнка, который ни разу не был в группе и не получал счетов.`,
      `“${name}” is deleted with the medical record, benefits and documents. This is possible only if the child never was in a group and never got a charge.`) });
  if (!ok) return false;
  try { await DEL(`/api/children/${id}`); toast(L('Карточка удалена', 'Deleted')); return true; } catch (e) { fail(e); return false; }
}

async function parentModal(childId, p) {
  return openModal({
    title: L('Родитель / опекун', 'Parent / guardian'), sub: `${p.last_name} ${p.first_name}`, submitLabel: L('Сохранить', 'Save'),
    build: () => h('div', null,
      p.children_count > 1 ? h('div', { class: 'notice notice--info', style: { marginBottom: '14px' } }, L(`Этот человек — родитель ещё ${p.children_count - 1} ${p.children_count - 1 === 1 ? 'ребёнка' : 'детей'}: имя и телефон поменяются и там.`, 'This person is linked to other children too: name and phone change there as well.')) : null,
      h('div', { class: 'formgrid' },
        field(L('Фамилия', 'Last name'), input('last_name', { required: true, maxlength: 50, value: p.last_name })),
        field(L('Имя', 'First name'), input('first_name', { required: true, maxlength: 50, value: p.first_name })),
        field(L('Отчество', 'Middle name'), input('middle_name', { maxlength: 50, value: p.middle_name })),
        field(L('Телефон', 'Phone'), input('phone', { required: true, maxlength: 20, value: p.phone, placeholder: '+996555123456' })),
        field('E-mail', input('email', { type: 'email', maxlength: 100, value: p.email })),
        field(L('Место работы', 'Workplace'), input('workplace', { maxlength: 100, value: p.workplace })),
        field(L('Адрес', 'Address'), input('address', { maxlength: 200, value: p.address }), { span2: true }),
        field(L('Кем приходится ребёнку', 'Relationship'), select('relationship', optionsOf('relationship', RELS), { value: p.relationship })),
        h('div', { class: 'field' }, h('span', { class: 'field__label' }, L('Для этого ребёнка', 'For this child')),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'is_primary_contact', checked: !!p.is_primary_contact }), ' ', L('основной контакт', 'main contact')),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'can_pick_up', checked: !!p.can_pick_up }), ' ', L('может забирать', 'may pick up'))))),
    onSubmit: async (v) => {
      await PUT(`/api/parents/${p.parent_id}`, v);
      await PUT(`/api/children/${childId}/parents/${p.parent_id}`, v);
      toast(L('Сохранено', 'Saved'));
    },
  });
}

export async function parentsEditor(childId, onChange, addBtn) {
  const { parents } = await GET(`/api/children/${childId}/edit`);
  const unlink = async (p) => {
    if (!(await confirmBox({ title: L('Отвязать родителя?', 'Unlink the parent?'), confirmLabel: L('Отвязать', 'Unlink'), danger: true,
      text: L(`${p.last_name} ${p.first_name} больше не будет связан с ребёнком (запись о человеке и его платежи остаются).`, 'The person stays in the database, only the link is removed.') }))) return;
    try { const r = await DEL(`/api/children/${childId}/parents/${p.parent_id}`); toast(humanResult(r)); onChange(); } catch (e) { fail(e); }
  };
  return section(L('Родители и опекуны', 'Parents and guardians'), L('нажмите «Изменить», чтобы исправить данные', 'press Edit to correct'), table({
    rows: parents, empty: L('Родители не указаны', 'No parents on file'),
    cols: [
      { label: L('Родитель', 'Parent'), render: (p) => h('div', null, `${p.last_name} ${p.first_name}${p.middle_name ? ' ' + p.middle_name : ''}`, p.workplace ? h('div', { class: 'muted small' }, p.workplace) : null) },
      { label: L('Кем приходится', 'Relationship'), render: (p) => lbl('relationship', p.relationship) },
      { label: L('Телефон', 'Phone'), cls: 'nowrap', render: (p) => h('span', null, p.phone, p.email ? h('div', { class: 'muted small' }, p.email) : null) },
      { label: L('Контакт', 'Contact'), render: (p) => (p.is_primary_contact ? chip(L('основной', 'main'), 'info') : '') },
      { label: L('Забирает', 'Pick-up'), render: (p) => (p.can_pick_up ? L('да', 'yes') : chip(L('нельзя', 'not allowed'), 'bad')) },
      { label: '', cls: 'actions', render: (p) => [btn(L('Изменить', 'Edit'), async () => { if (await parentModal(childId, p)) onChange(); }, { small: true }),
        parents.length > 1 ? btn(L('Отвязать', 'Unlink'), () => unlink(p), { small: true, kind: 'ghost' }) : null] },
    ] }), addBtn);
}

export async function benefitsSection(childId, onChange) {
  const [rows, kinds] = await Promise.all([GET(`/api/children/${childId}/benefits`), GET('/api/benefits')]);
  const size = (r) => (r.kind === 'percent' ? `${fmtNum(r.value)}%` : fmtMoney(r.value));
  const modal = async (r) => {
    const res = await openModal({
      title: r ? L('Льгота ребёнка', 'Child benefit') : L('Назначить льготу', 'Grant a benefit'), submitLabel: L('Сохранить', 'Save'),
      build: () => h('div', null, h('div', { class: 'formgrid' },
        r ? field(L('Льгота', 'Benefit'), input('x', { readOnly: true, value: `${r.benefit} · ${size(r)}` }), { span2: true })
          : field(L('Льгота', 'Benefit'), select('benefit_id', kinds.map((k) => ({ value: k.benefit_id, label: `${k.name} · ${k.kind === 'percent' ? fmtNum(k.value) + '%' : fmtMoney(k.value)}` })), { required: true }), { span2: true }),
        field(L('Действует с', 'Valid from'), input('valid_from', { type: 'date', required: true, value: r ? r.valid_from : todayISO().slice(0, 8) + '01' })),
        field(L('по (пусто — бессрочно)', 'to (empty = open-ended)'), input('valid_to', { type: 'date', value: r && r.valid_to })),
        field(L('Основание (документ)', 'Basis (document)'), input('basis', { maxlength: 150, value: r && r.basis, placeholder: L('например: удостоверение № 01123', 'e.g. certificate no. 01123') }), { span2: true })),
      h('p', { class: 'muted small', style: { marginTop: '12px' } }, L('Если месяц уже выставлен, пересчитайте его: «Оплата за сад» → «Пересчитать счета месяца».', 'If the month is already invoiced, recalculate it on the Fees page.'))),
      onSubmit: (v) => (r ? PUT(`/api/child-benefits/${r.child_benefit_id}`, v) : POST(`/api/children/${childId}/benefits`, v)),
    });
    if (res) onChange();
  };
  const remove = async (r) => {
    if (!(await confirmBox({ title: L('Удалить льготу?', 'Remove the benefit?'), danger: true, confirmLabel: L('Удалить', 'Remove'),
      text: L('Уже выставленные счета не изменятся, пока их не пересчитать. Если льгота просто закончилась, лучше укажите дату окончания.', 'Existing charges do not change until recalculated. If it simply ended, set an end date instead.') }))) return;
    try { await DEL(`/api/child-benefits/${r.child_benefit_id}`); onChange(); } catch (e) { fail(e); }
  };
  return section(L('Льготы по оплате', 'Fee benefits'), L('в месяц применяется одна, самая выгодная', 'the single best one applies each month'), table({
    rows, empty: L('Льгот нет — оплата по тарифу', 'No benefits — full fee'), rowClass: (r) => (r.is_current ? '' : 'is-dim'),
    cols: [
      { label: L('Льгота', 'Benefit'), render: (r) => h('b', null, r.benefit) },
      { label: L('Скидка', 'Discount'), cls: 'num', render: size },
      { label: L('Период', 'Period'), cls: 'nowrap', render: (r) => `${fmtDate(r.valid_from)} — ${r.valid_to ? fmtDate(r.valid_to) : L('бессрочно', 'open-ended')}` },
      { label: L('Основание', 'Basis'), render: (r) => r.basis || '' },
      { label: '', render: (r) => (r.is_current ? chip(L('действует', 'active'), 'ok') : chip(L('не действует', 'inactive'))) },
      { label: '', cls: 'actions', render: (r) => [btn(L('Изменить', 'Edit'), () => modal(r), { small: true }), btn(L('Удалить', 'Remove'), () => remove(r), { small: true, kind: 'ghost' })] },
    ] }), btn(L('Назначить льготу', 'Grant a benefit'), () => modal(null), { small: true, kind: 'primary' }));
}

const nextMonth = () => { const t = todayISO(); const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 1)); return d.toISOString().slice(0, 10); };
const monthEnd = (iso) => { const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)); return d.toISOString().slice(0, 10); };
export async function serviceModal(childId, r, catalogue) {
  const list = catalogue || (await GET('/api/services'));
  const active = list.filter((x) => x.is_active || (r && x.service_id === r.service_id));
  return openModal({
    title: r ? L('Услуга ребёнка', 'Child service') : L('Подключить услугу', 'Connect a service'), sub: r ? `${r.service} · ${fmtMoney(r.price)}` : null, submitLabel: L('Сохранить', 'Save'),
    build: () => {
      const sel = r ? null : select('service_id', active.map((x) => ({ value: x.service_id, label: `${x.name} · ${fmtMoney(x.price)} ${x.billing === 'monthly' ? L('в месяц', 'per month') : L('разово', 'once')}` })), { required: true });
      const endF = field(L('По (пусто — пока не отключат)', 'To (empty = until cancelled)'), input('end_date', { type: 'date', value: r && r.end_date }));
      const hint = h('p', { class: 'muted small', style: { margin: '8px 0 0' } });
      const sync = () => {
        const sv = r ? list.find((x) => x.service_id === r.service_id) : active.find((x) => String(x.service_id) === sel.value);
        const once = sv && sv.billing === 'one_time';
        endF.hidden = !!once;
        hint.textContent = once
          ? L('Разовая услуга попадёт в счёт месяца, на который приходится дата.', 'A one-time service is billed in the month of the date.')
          : L('Ежемесячная услуга добавляется в каждый счёт, пока подключена (если подключена хотя бы один день месяца). Льгота на неё не действует.', 'A monthly service is added to every invoice while connected. Benefits do not apply.');
      };
      if (sel) sel.addEventListener('change', sync);
      setTimeout(sync);
      return h('div', null, h('div', { class: 'formgrid' },
        sel ? field(L('Услуга', 'Service'), sel, { span2: true }) : null,
        field(L('С', 'From'), input('start_date', { type: 'date', required: true, value: r ? r.start_date : nextMonth() })), endF,
        field(L('Заметка', 'Note'), input('note', { maxlength: 150, value: r && r.note }), { span2: true })), hint,
        h('p', { class: 'muted small' }, L('Уже выставленный месяц пересчитайте: «Оплата за сад» → «Пересчитать счета месяца».', 'Recalculate an already invoiced month on the Fees page.')));
    },
    onSubmit: (v) => (r ? PUT(`/api/child-services/${r.child_service_id}`, v) : POST(`/api/children/${childId}/services`, v)),
  });
}
export async function servicesSection(childId, onChange) {
  const [rows, catalogue] = await Promise.all([GET(`/api/children/${childId}/services`), GET('/api/services')]);
  const monthly = rows.filter((r) => r.is_current && r.billing === 'monthly').reduce((s, r) => s + Number(r.price), 0);
  const stop = async (r) => {
    const end = monthEnd(todayISO());
    if (!(await confirmBox({ title: L('Отключить услугу?', 'Stop the service?'), confirmLabel: L('Отключить', 'Stop'),
      text: L(`«${r.service}» будет действовать до ${fmtDate(end)} (конец этого месяца) и в следующие счета не попадёт.`, `“${r.service}” ends on ${fmtDate(end)}.`) }))) return;
    try { await PUT(`/api/child-services/${r.child_service_id}`, { start_date: r.start_date, end_date: end < r.start_date ? r.start_date : end, note: r.note }); onChange(); } catch (e) { fail(e); }
  };
  const remove = async (r) => {
    if (!(await confirmBox({ title: L('Удалить запись об услуге?', 'Delete the service record?'), danger: true, confirmLabel: L('Удалить', 'Delete'),
      text: L('Используйте, если услугу подключили по ошибке. Уже выставленные счета не изменятся, пока их не пересчитать. Если услуга просто закончилась — нажмите «Отключить».', 'Use it for a mistake. If it simply ended, press “Stop”.') }))) return;
    try { await DEL(`/api/child-services/${r.child_service_id}`); onChange(); } catch (e) { fail(e); }
  };
  return section(L('Доп. услуги', 'Extra services'), monthly ? L(`сейчас ${fmtMoney(monthly)} в месяц сверх тарифа`, `${fmtMoney(monthly)} per month on top of the fee`) : L('платные услуги сверх тарифа', 'paid on top of the fee'), table({
    rows, empty: L('Услуги не подключены', 'No services'), rowClass: (r) => (r.is_current || r.start_date > todayISO() ? '' : 'is-dim'),
    cols: [
      { label: L('Услуга', 'Service'), render: (r) => h('div', null, h('b', null, r.service), h('div', { class: 'muted small' }, lbl('serviceCategory', r.category))) },
      { label: L('Цена', 'Price'), cls: 'num nowrap', render: (r) => h('span', null, fmtMoney(r.price), h('div', { class: 'muted small' }, lbl('billing', r.billing))) },
      { label: L('Период', 'Period'), cls: 'nowrap', render: (r) => (r.billing === 'one_time' ? fmtDate(r.start_date) : `${fmtDate(r.start_date)} — ${r.end_date ? fmtDate(r.end_date) : L('пока не отключат', 'until stopped')}`) },
      { label: L('Заметка', 'Note'), render: (r) => r.note || '' },
      { label: '', render: (r) => (r.is_current ? chip(L('подключена', 'active'), 'ok') : r.start_date > todayISO() ? chip(L('с ' + fmtDate(r.start_date), 'from ' + fmtDate(r.start_date)), 'info') : chip(L('закончилась', 'ended'))) },
      { label: '', cls: 'actions', render: (r) => [
        r.billing === 'monthly' && (r.is_current || r.start_date > todayISO()) && !r.end_date ? btn(L('Отключить', 'Stop'), () => stop(r), { small: true }) : null,
        btn(L('Изменить', 'Edit'), async () => { if (await serviceModal(childId, r, catalogue)) onChange(); }, { small: true }),
        btn('✕', () => remove(r), { small: true, kind: 'ghost', title: L('Удалить (ошибка)', 'Delete (mistake)') })] },
    ] }), btn(L('Подключить услугу', 'Connect a service'), async () => { if (await serviceModal(childId, null, catalogue)) onChange(); }, { small: true, kind: 'primary' }));
}

const docBase = (owner, id) => (owner === 'staff' ? `/api/staff/${id}/documents` : `/api/children/${id}/documents`);
export async function documentModal(childId, d, owner = 'child') {
  let picked = null;
  const fileIn = h('input', { class: 'input', type: 'file', accept: '.pdf,.jpg,.jpeg,.png', 'aria-label': L('Файл', 'File') });
  const fileInfo = h('span', { class: 'field__hint' }, d.file_name ? L(`Сейчас: ${d.file_name} (${fmtNum(d.file_size_kb)} КБ)`, `Now: ${d.file_name}`) : L('Файл не выбран', 'No file chosen'));
  fileIn.addEventListener('change', () => {
    const f = fileIn.files && fileIn.files[0];
    picked = f ? { name: f.name, kb: Math.max(1, Math.round(f.size / 1024)) } : null;
    fileInfo.textContent = picked ? L(`Выбран: ${picked.name} (${fmtNum(picked.kb)} КБ)`, `Chosen: ${picked.name}`) : L('Файл не выбран', 'No file chosen');
  });
  return openModal({
    title: d.document_id ? L('Заменить документ', 'Replace the document') : L('Добавить документ', 'Add the document'), sub: d.doc_type, submitLabel: L('Сохранить', 'Save'),
    build: () => h('div', null,
      h('div', { class: 'notice notice--info', style: { marginBottom: '14px' } }, L('Учебная имитация: в базу записываются только имя и размер файла, сам скан не сохраняется.', 'Simulation: only the file name and size are stored, not the scan itself.')),
      h('div', { class: 'formgrid' },
        h('label', { class: 'field span2' }, h('span', { class: 'field__label' }, L('Скан или фото', 'Scan or photo')), fileIn, fileInfo),
        field(L('Номер документа', 'Number'), input('doc_number', { maxlength: 50, value: d.doc_number })),
        field(L('Дата выдачи', 'Issued on'), input('issued_on', { type: 'date', value: d.issued_on })),
        d.has_expiry ? field(L('Действует до', 'Valid until'), input('valid_until', { type: 'date', value: d.valid_until, required: d.is_required ? true : undefined }), { hint: L('По этой дате система предупредит заранее', 'You will be warned before this date') }) : null,
        field(L('Принят', 'Received on'), input('received_on', { type: 'date', value: d.received_on || todayISO(), max: todayISO() })),
        field(L('Заметка', 'Note'), input('note', { maxlength: 200, value: d.note }), { span2: true }))),
    onSubmit: async (v) => {
      await PUT(`${docBase(owner, childId)}/${d.doc_type_id}`, { ...v, file_name: picked ? picked.name : null, file_size_kb: picked ? picked.kb : null });
      toast(L('Документ сохранён', 'Document saved'));
    },
  });
}

export async function documentsSection(childId, onChange, owner = 'child') {
  const rows = await GET(docBase(owner, childId));
  const req = rows.filter((r) => r.is_required);
  const okN = req.filter((r) => r.doc_status === 'ok' || r.doc_status === 'expiring').length;
  const remove = async (r) => {
    if (!(await confirmBox({ title: L('Убрать документ из папки?', 'Remove the document?'), text: r.doc_type, danger: true, confirmLabel: L('Убрать', 'Remove') }))) return;
    try { await DEL(`${docBase(owner, childId)}/${r.doc_type_id}`); onChange(); } catch (e) { fail(e); }
  };
  return section(L('Документы', 'Documents'), L(`обязательных собрано ${okN} из ${req.length}`, `${okN} of ${req.length} required received`), table({
    rows,
    rowClass: (r) => (r.doc_status === 'none' ? 'is-dim' : ''),
    cols: [
      { label: L('Документ', 'Document'), render: (r) => h('div', null, r.doc_type, r.is_required ? null : h('div', { class: 'muted small' }, L('по необходимости', 'if applicable')),
        r.has_expiry ? h('div', { class: 'muted small' }, L('со сроком действия', 'has an expiry date')) : null) },
      { label: L('Статус', 'Status'), render: (r) => statusChip('docStatus', r.doc_status) },
      { label: L('Номер, даты', 'Number, dates'), render: (r) => (r.document_id ? h('div', { class: 'small' }, r.doc_number || '', r.issued_on ? h('div', { class: 'muted' }, L(`выдан ${fmtDate(r.issued_on)}`, `issued ${fmtDate(r.issued_on)}`)) : null,
        r.valid_until ? h('div', { class: 'muted' }, L(`до ${fmtDate(r.valid_until)}`, `until ${fmtDate(r.valid_until)}`)) : null) : '') },
      { label: L('Файл', 'File'), render: (r) => (r.file_name ? h('span', { class: 'small', title: L(`загрузил ${r.uploaded_by || ''}`, `by ${r.uploaded_by || ''}`) }, r.file_name, h('div', { class: 'muted' }, `${fmtNum(r.file_size_kb)} ${L('КБ', 'KB')} · ${fmtDate(r.received_on)}`)) : '') },
      { label: '', cls: 'actions', render: (r) => [btn(r.document_id ? L('Изменить', 'Edit') : L('Добавить', 'Add'), async () => { if (await documentModal(childId, r, owner)) onChange(); }, { small: true, kind: r.document_id ? '' : 'primary' }),
        r.document_id ? btn(L('Убрать', 'Remove'), () => remove(r), { small: true, kind: 'ghost' }) : null] },
    ] }));
}
