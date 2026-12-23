import {
  h, mount, L, GET, POST, PUT, DEL, openModal, confirmBox, toast, field, input, select, btn, chip, table, lbl, optionsOf,
  fmtMoney, fmtNum, fmtTime, humanError, errorNotice,
} from './app.js';

const yes = (v) => (v ? chip(L('да', 'yes'), 'ok') : h('span', { class: 'muted' }, L('нет', 'no')));
const T = (ru, en) => L(ru, en);

export const DICT_DEFS = {
  groups: {
    title: T('Группы', 'Groups'), one: T('группу', 'group'),
    note: T('Группу с историей нельзя удалить — сделайте её неактивной.', 'A group with history cannot be deleted — make it inactive.'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 50 },
      { k: 'min_age_years', label: T('Возраст от, лет', 'Age from'), type: 'number', req: true, min: 0, max: 7 },
      { k: 'max_age_years', label: T('Возраст до, лет', 'Age to'), type: 'number', req: true, min: 0, max: 7 },
      { k: 'capacity', label: T('Мест', 'Places'), type: 'number', req: true, min: 1, max: 40 },
      { k: 'room', label: T('Комната', 'Room'), type: 'text', max: 20 },
      { k: 'is_active', label: T('Работает', 'Active'), type: 'bool', def: true },
    ],
  },
  fee_plans: {
    title: T('Тарифы', 'Fee plans'), one: T('тариф', 'fee plan'),
    note: T('Новая цена действует для новых счетов. Чтобы пересчитать уже выставленные — «Финансы → Полный пересчёт».', 'A new price applies to new invoices; use the full recalculation for existing ones.'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 60 },
      { k: 'monthly_fee', label: T('В месяц, сом', 'Per month, KGS'), type: 'money', req: true, min: 1 },
      { k: 'day_end', label: T('Забирают до', 'Picked up by'), type: 'time', req: true, min: '09:00', max: '18:00', def: '18:00' },
      { k: 'includes_snack', label: T('Полдник', 'Snack'), type: 'bool', def: true },
      { k: 'includes_dinner', label: T('Ужин', 'Dinner'), type: 'bool', def: true, hint: T('Только если забирают не раньше 17:30', 'Only if picked up at 17:30 or later') },
      { k: 'description', label: T('Описание', 'Description'), type: 'text', max: 255, wide: true },
    ],
  },
  services: {
    title: T('Доп. услуги', 'Extra services'), one: T('услугу', 'service'),
    note: T('Цена из справочника попадает в счёт того месяца, когда он выставляется. Подключённую услугу нельзя удалить — выключите её.', 'The price goes into the invoice when it is issued. A used service cannot be deleted — switch it off.'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 80 },
      { k: 'category', label: T('Раздел', 'Category'), type: 'enum', kind: 'serviceCategory', req: true },
      { k: 'billing', label: T('Как оплачивается', 'Billing'), type: 'enum', kind: 'billing', req: true },
      { k: 'price', label: T('Цена, сом', 'Price, KGS'), type: 'money', req: true, min: 1 },
      { k: 'is_active', label: T('Оказывается', 'Offered'), type: 'bool', def: true },
      { k: 'description', label: T('Описание', 'Description'), type: 'text', max: 255, wide: true },
    ],
  },
  benefits: {
    title: T('Льготы', 'Benefits'), one: T('льготу', 'benefit'),
    note: T('Льгота уменьшает только плату за садик, доп. услуги оплачиваются полностью.', 'A benefit reduces the fee only, extra services are paid in full.'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 80 },
      { k: 'kind', label: T('Вид', 'Kind'), type: 'enum', kind: 'benefitKind', req: true },
      { k: 'value', label: T('Размер (% или сом)', 'Value (% or KGS)'), type: 'money', req: true, min: 0.01 },
      { k: 'description', label: T('Описание', 'Description'), type: 'text', max: 255, wide: true },
    ],
  },
  positions: {
    title: T('Должности', 'Positions'), one: T('должность', 'position'),
    fields: [
      { k: 'title', label: T('Название', 'Title'), type: 'text', req: true, max: 50 },
      { k: 'is_teaching', label: T('Педагог (может вести группу)', 'Teaching'), type: 'bool' },
      { k: 'default_salary', label: T('Оклад по умолчанию', 'Default salary'), type: 'money', min: 1 },
    ],
  },
  shifts: {
    title: T('Смены', 'Shifts'), one: T('смену', 'shift'),
    fields: [
      { k: 'code', label: T('Код в графике', 'Code'), type: 'text', req: true, max: 3 },
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 40 },
      { k: 'start_time', label: T('Начало', 'Start'), type: 'time', req: true, min: '05:00', max: '20:00' },
      { k: 'end_time', label: T('Конец', 'End'), type: 'time', req: true, min: '05:00', max: '20:00' },
    ],
  },
  activities: {
    title: T('Виды занятий', 'Activities'), one: T('занятие', 'activity'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 60 },
      { k: 'category', label: T('Тип', 'Type'), type: 'enum', kind: 'category', req: true },
    ],
  },
  dishes: {
    title: T('Блюда', 'Dishes'), one: T('блюдо', 'dish'),
    note: T('Аллергены блюда сверяются с аллергиями детей в меню. Нормы продуктов — на странице «Продукты».', 'Dish allergens are checked against children’s allergies. Product norms are on the Food page.'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 100 },
      { k: 'calories_kcal', label: T('Ккал на порцию', 'kcal per portion'), type: 'number', req: true, min: 0, max: 2000 },
      { k: 'portion_g', label: T('Порция, г', 'Portion, g'), type: 'number', min: 1, max: 2000 },
      { k: 'allergens', label: T('Аллергены', 'Allergens'), type: 'allergens', wide: true },
    ],
  },
  allergens: {
    title: T('Аллергены', 'Allergens'), one: T('аллерген', 'allergen'),
    fields: [{ k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 50 }],
  },
  products: {
    title: T('Продукты', 'Products'), one: T('продукт', 'product'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 80 },
      { k: 'unit', label: T('Единица', 'Unit'), type: 'enum', kind: 'unit', req: true },
      { k: 'price', label: T('Цена за единицу, сом', 'Price per unit'), type: 'money', req: true, min: 0 },
      { k: 'category_id', label: T('Группа закупки', 'Purchase group'), type: 'ref', src: '/api/product-categories', id: 'category_id', name: 'name', req: true },
    ],
  },
  product_categories: {
    title: T('Группы продуктов', 'Product groups'), one: T('группу продуктов', 'product group'),
    note: T('По группам строится план закупок. «Поставок в неделю» = сколько раз привозят: 2 — понедельник (на пн–ср) и четверг (на чт–пт), 1 — раз в понедельник на всю неделю.',
      'The purchase plan is built by these groups. Deliveries a week: 2 = Monday (Mon–Wed) and Thursday (Thu–Fri), 1 = Monday for the whole week.'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 60 },
      { k: 'deliveries_per_week', label: T('Поставок в неделю', 'Deliveries a week'), type: 'number', req: true, min: 1, max: 5, def: 1 },
      { k: 'sort_order', label: T('Порядок в списке', 'Order'), type: 'number', req: true, min: 0, max: 255, def: 50 },
      { k: 'note', label: T('Требования (свежесть, хранение)', 'Requirements'), type: 'text', max: 200, wide: true },
    ],
  },
  document_types: {
    title: T('Типы документов', 'Document types'), one: T('тип документа', 'document type'),
    note: T('«Со сроком» — система следит за датой окончания и предупреждает за 30–60 дней. Тип с загруженными документами нельзя перевести между детьми и сотрудниками.', 'With expiry: the system watches the end date and warns 30–60 days before.'),
    fields: [
      { k: 'name', label: T('Название', 'Name'), type: 'text', req: true, max: 100, wide: true },
      { k: 'applies_to', label: T('Для кого', 'For'), type: 'enum', kind: 'appliesTo', req: true },
      { k: 'is_required', label: T('Обязательный', 'Required'), type: 'bool', def: true },
      { k: 'has_expiry', label: T('Со сроком действия', 'Has an expiry date'), type: 'bool' },
      { k: 'note', label: T('Заметка', 'Note'), type: 'text', max: 200, wide: true },
    ],
  },
};
export const DICT_ORDER = ['groups', 'fee_plans', 'services', 'benefits', 'positions', 'shifts', 'activities', 'dishes', 'allergens', 'products', 'product_categories', 'document_types'];

let allergenCache = null;
const refCache = {};
const refList = async (f) => (refCache[f.src] = refCache[f.src] || (await GET(f.src)));
async function refsOf(def) {
  const out = {};
  for (const f of def.fields.filter((x) => x.type === 'ref')) out[f.k] = await refList(f);
  return out;
}
const allergenList = async () => (allergenCache = allergenCache || (await GET('/api/dict/allergens')));

function show(f, v, extra) {
  if (v === null || v === undefined || v === '') return f.type === 'allergens' ? h('span', { class: 'muted' }, '—') : f.type === 'bool' ? yes(false) : '';
  switch (f.type) {
    case 'bool': return yes(Number(v));
    case 'money': return f.k === 'value' ? fmtNum(v) : fmtMoney(v);
    case 'time': return fmtTime(v);
    case 'enum': return lbl(f.kind, v);
    case 'allergens': return v.length ? v.map((id) => (extra.find((a) => a.id === id) || {}).name).filter(Boolean).join(', ') : h('span', { class: 'muted' }, '—');
    case 'ref': return ((extra.refs && extra.refs[f.k]) || []).reduce((n, o) => (String(o[f.id]) === String(v) ? o[f.name] : n), String(v));
    default: return String(v);
  }
}

function control(f, value, extra) {
  const val = value === undefined || value === null ? (f.def === undefined ? '' : f.def) : value;
  switch (f.type) {
    case 'bool': return h('label', { class: 'check' }, h('input', { type: 'checkbox', name: f.k, checked: !!Number(val === true ? 1 : val) }), ' ', f.label);
    case 'enum': return select(f.k, optionsOf(f.kind), { value: val === '' ? undefined : val, required: f.req, blank: f.req ? undefined : '—' });
    case 'number': return input(f.k, { type: 'number', value: val, required: f.req, min: f.min, max: f.max, step: 1 });
    case 'money': return input(f.k, { type: 'number', value: val === '' ? '' : Number(val), required: f.req, min: f.min, step: 0.01 });
    case 'time': return input(f.k, { type: 'time', value: val ? String(val).slice(0, 5) : '', required: f.req, min: f.min, max: f.max });
    case 'ref': return select(f.k, ((extra.refs && extra.refs[f.k]) || []).map((o) => ({ value: o[f.id], label: o[f.name] })), { value: val === '' ? undefined : val, required: f.req });
    case 'allergens': return h('div', { class: 'chips-check', 'data-allergens': '1' },
      extra.map((a) => h('label', null, h('input', { type: 'checkbox', value: a.id, checked: (val || []).includes(a.id) }), a.name)));
    default: return input(f.k, { value: val, required: f.req, maxlength: f.max });
  }
}

const baseOf = (name, opts) => (opts && opts.base) || `/api/dict/${name}`;
const idOf = (r, opts) => (r.id !== undefined ? r.id : r[(opts && opts.idKey) || 'id']);
export function dictModal(name, row, opts = {}) {
  const def = DICT_DEFS[name];
  return (async () => {
    const extra = def.fields.some((f) => f.type === 'allergens') ? await allergenList() : [];
    extra.refs = await refsOf(def);
    return openModal({
      title: row ? L(`Изменить ${def.one}`, `Edit ${def.one}`) : L(`Добавить ${def.one}`, `Add ${def.one}`),
      sub: row ? row.name || row.title : null,
      submitLabel: row ? L('Сохранить', 'Save') : L('Добавить', 'Add'),
      build: () => h('div', { class: 'formgrid' }, def.fields.map((f) => (f.type === 'bool'
        ? h('div', { class: 'field' + (f.wide ? ' span2' : '') }, control(f, row && row[f.k]), f.hint ? h('span', { class: 'field__hint' }, f.hint) : null)
        : field(f.label, control(f, row && row[f.k], extra), { span2: !!f.wide, hint: f.hint })))),
      onSubmit: async (v, form) => {
        const body = {};
        for (const f of def.fields) {
          if (f.type === 'allergens') body.allergens = [...form.querySelectorAll('[data-allergens] input:checked')].map((x) => Number(x.value));
          else if (f.type === 'bool') body[f.k] = !!v[f.k];
          else body[f.k] = v[f.k] === '' ? null : v[f.k];
        }
        if (row) await PUT(`${baseOf(name, opts)}/${idOf(row, opts)}`, body); else await POST(baseOf(name, opts), body);
        if (name === 'allergens') allergenCache = null;
        if (name === 'product_categories') delete refCache['/api/product-categories'];
        return true;
      },
    });
  })();
}

export async function dictEditor(body, name, opts = {}) {
  const def = DICT_DEFS[name];
  const canDelete = opts.canDelete !== false;
  const canEdit = opts.canEdit !== false;
  mount(body, h('div', { class: 'loading' }, L('Загрузка…', 'Loading…')));
  let rows; let extra = [];
  try {
    rows = (await GET(opts.listUrl || baseOf(name, opts))).map((r) => ({ ...r, id: idOf(r, opts) }));
    if (def.fields.some((f) => f.type === 'allergens')) extra = await allergenList();
    extra.refs = await refsOf(def);
  } catch (e) { mount(body, errorNotice(e)); return; }
  const changed = () => { if (opts.onChange) opts.onChange(); return dictEditor(body, name, opts); };
  const errBox = h('div');
  const fail = (e) => { const t = humanError(e).text; mount(errBox, h('div', { class: 'notice notice--bad', role: 'alert', style: { marginBottom: '12px' } }, t)); toast(t, { tone: 'bad', ms: 9000 }); };
  const remove = async (r) => {
    if (!(await confirmBox({ title: L(`Удалить ${def.one}?`, `Delete the ${def.one}?`), text: r.name || r.title, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
    try { await DEL(`${baseOf(name, opts)}/${r.id}`); toast(L('Удалено', 'Deleted')); if (name === 'allergens') allergenCache = null; changed(); }
    catch (e) { fail(e); }
  };
  const search = h('input', { class: 'input', type: 'search', placeholder: L('Поиск по названию', 'Search'), 'aria-label': L('Поиск', 'Search'), style: { maxWidth: '280px' } });
  const listBox = h('div');
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = q ? rows.filter((r) => String(r.name || r.title || '').toLowerCase().includes(q)) : rows;
    mount(listBox, table({
      rows: shown, empty: L('Пусто', 'Empty'),
      rowClass: (r) => ('is_active' in r && !Number(r.is_active) ? 'is-dim' : ''),
      cols: [
        ...def.fields.map((f) => ({ label: f.type === 'bool' ? f.label.split(' (')[0] : f.label, cls: ['money', 'number'].includes(f.type) ? 'num' : '', render: (r) => show(f, r[f.k], extra) })),
        ...(canEdit || canDelete ? [{ label: '', cls: 'actions', render: (r) => [
          canEdit ? btn(L('Изменить', 'Edit'), async () => { if (await dictModal(name, r, opts)) { toast(L('Сохранено', 'Saved')); changed(); } }, { small: true }) : null,
          canDelete ? btn(L('Удалить', 'Delete'), () => remove(r), { small: true, kind: 'ghost' }) : null] }] : []),
      ] }));
  };
  search.addEventListener('input', draw);
  mount(body,
    h('div', { class: 'toolbar' }, opts.noTitle ? null : h('h2', { class: 'section__title', style: { margin: 0 } }, def.title), h('span', { class: 'muted' }, `${rows.length}`), h('span', { class: 'grow' }), rows.length > 8 ? search : null,
      canEdit ? btn(L(`Добавить ${def.one}`, `Add ${def.one}`), async () => { if (await dictModal(name, null, opts)) { toast(L('Добавлено', 'Added')); changed(); } }, { kind: 'primary' }) : null),
    opts.note || def.note ? h('p', { class: 'muted', style: { margin: '0 0 14px', maxWidth: '80ch' } }, opts.note || def.note) : null,
    errBox, listBox);
  draw();
}

export async function dictDialog(name, opts = {}) {
  let changed = false;
  const box = h('div', { style: { minHeight: '120px' } });
  await openModal({
    title: DICT_DEFS[name].title, submitLabel: L('Готово', 'Done'),
    build: () => { dictEditor(box, name, { ...opts, noTitle: true, onChange: () => { changed = true; } }); return box; },
  });
  return changed;
}
