import {
  h, mount, L, GET, POST, PUT, DEL, qs, openModal, confirmBox, toast, field, input, select, btn, chip, table, panel, emptyState, stats, stat, lbl, optionsOf,
  fmtDate, fmtMoney, WEEKDAYS_SHORT, weekdayOf, fmtNum, todayISO, addDays, mondayOf, humanError, downloadCsv, MEALS, csvBtn,
} from './app.js';
import { dictDialog } from './dicts.js';

const fail = (e) => toast(humanError(e).text, { tone: 'bad', ms: 8000 });
const qty = (n, unit) => `${Number(n).toLocaleString(undefined, { maximumFractionDigits: unit === 'pcs' ? 1 : 3 })} ${lbl('unit', unit)}`;
const small = { pcs: L('шт', 'pcs'), kg: L('г', 'g'), l: L('мл', 'ml') };

function groupedProducts(rows, { note } = {}) {
  const groups = [];
  for (const r of rows) {
    let g = groups.find((x) => x.id === r.category_id);
    if (!g) { g = { id: r.category_id, name: r.category, deliveries: r.deliveries, note: r.category_note, rows: [] }; groups.push(g); }
    g.rows.push(r);
  }
  const total = rows.reduce((t, r) => t + Number(r.cost), 0);
  const body = [];
  for (const g of groups) {
    const sub = g.rows.reduce((t, r) => t + Number(r.cost), 0);
    body.push(h('tr', { class: 'grp-row' }, h('td', { colspan: 3 }, h('b', null, g.name),
      g.deliveries > 1 ? h('span', { class: 'chip chip--warn', style: { marginLeft: '8px' } }, L(`${g.deliveries} раза в неделю`, `${g.deliveries} times a week`)) : null,
      note && g.note ? h('div', { class: 'muted small' }, g.note) : null), h('td', { class: 'num' }, h('b', null, fmtMoney(Math.round(sub * 100) / 100)))));
    for (const r of g.rows) {
      body.push(h('tr', null, h('td', { style: { paddingLeft: '28px' } }, r.product), h('td', { class: 'num' }, qty(r.quantity, r.unit)),
        h('td', { class: 'num' }, `${fmtMoney(r.price)} / ${lbl('unit', r.unit)}`), h('td', { class: 'num' }, fmtMoney(r.cost))));
    }
  }
  return h('div', { class: 'panel scroll-x' }, h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, h('th', null, L('Продукт', 'Product')), h('th', { class: 'num' }, L('Количество', 'Quantity')), h('th', { class: 'num' }, L('Цена', 'Price')), h('th', { class: 'num' }, L('Сумма', 'Cost')))),
    h('tbody', null, body),
    h('tfoot', null, h('tr', null, h('td', { colspan: 3 }, L('Итого', 'Total')), h('td', { class: 'num' }, fmtMoney(Math.round(total * 100) / 100))))));
}

const DAY_FULL = [L('Понедельник', 'Monday'), L('Вторник', 'Tuesday'), L('Среда', 'Wednesday'), L('Четверг', 'Thursday'), L('Пятница', 'Friday'), L('Суббота', 'Saturday'), L('Воскресенье', 'Sunday')];
const span = (a, b) => (a === b ? `${WEEKDAYS_SHORT[weekdayOf(a)]} ${fmtDate(a).slice(0, 5)}` : `${WEEKDAYS_SHORT[weekdayOf(a)]}–${WEEKDAYS_SHORT[weekdayOf(b)]} (${fmtDate(a).slice(0, 5)}–${fmtDate(b).slice(0, 5)})`);
export async function purchaseView(body, { role } = {}) {
  let week = mondayOf(todayISO());
  async function load() {
    const d = await GET('/api/reports/food-weekly' + qs({ date: week }));
    const dIn = input('week', { type: 'date', value: week });
    dIn.addEventListener('change', () => { if (dIn.value) { week = mondayOf(dIn.value); load(); } });
    const rows = d.purchase || [];
    const dates = [...new Set(rows.map((r) => r.delivery_date))].sort();
    const total = rows.reduce((t, r) => t + Number(r.cost), 0);
    const multi = [...new Map(rows.filter((r) => r.deliveries > 1).map((r) => [r.category_id, r])).values()];
    mount(body,
      h('div', { class: 'toolbar' },
        btn(L('← Пред. неделя', '← Previous week'), () => { week = addDays(week, -7); load(); }), dIn,
        btn(L('След. неделя →', 'Next week →'), () => { week = addDays(week, 7); load(); }), h('span', { class: 'grow' }),
        role === 'admin' ? btn(L('Группы продуктов…', 'Product groups…'), async () => { if (await dictDialog('product_categories')) load(); }) : null,
        csvBtn('purchase_plan', () => ({ week })), btn(L('Печать', 'Print'), () => window.print())),
      h('div', { class: 'doc-head' }, h('h2', { class: 'section__title' }, L('План закупок на неделю', 'Purchase plan for the week')),
        h('div', { class: 'muted' }, `${fmtDate(d.totals.week_start)} — ${fmtDate(d.totals.week_end)}`)),
      rows.length ? stats(
        stat(String(dates.length), L(`${dates.length === 1 ? 'поставка' : dates.length < 5 ? 'поставки' : 'поставок'}: ${dates.map((x) => WEEKDAYS_SHORT[weekdayOf(x)]).join(', ')}`, `deliveries: ${dates.map((x) => WEEKDAYS_SHORT[weekdayOf(x)]).join(', ')}`)),
        stat(fmtNum(Math.round(total)), L('сом на все продукты', 'KGS for all products')),
        stat(fmtNum(new Set(rows.map((r) => r.product_id)).size), L('наименований', 'items'))) : null,
      multi.length ? h('div', { class: 'notice notice--info', style: { margin: '14px 0' } },
        multi.map((g) => h('div', null, h('b', null, g.category), ': ', L(`${g.deliveries} поставки в неделю — каждая только на ближайшие дни. `, `${g.deliveries} deliveries a week. `), g.category_note || ''))) : null,
      rows.length ? dates.map((dt) => {
        const part = rows.filter((r) => r.delivery_date === dt);
        const cats = [...new Map(part.map((r) => [r.category_id, r])).values()];
        const sum = part.reduce((t, r) => t + Number(r.cost), 0);
        return h('section', { class: 'section' },
          h('div', { class: 'section__head' }, h('h3', { class: 'section__title' }, `${DAY_FULL[weekdayOf(dt)]}, ${fmtDate(dt)}`),
            h('span', { class: 'muted' }, [
              ...cats.filter((c) => c.deliveries > 1).map((c) => `${c.category} — ${L('на', 'for')} ${span(c.delivery_date, c.covers_to)}`),
              ...(cats.some((c) => c.deliveries === 1)
                ? [`${cats.some((c) => c.deliveries > 1) ? L('остальное', 'the rest') : L('всё', 'everything')} — ${L('на', 'for')} ${span(cats.find((c) => c.deliveries === 1).delivery_date, cats.find((c) => c.deliveries === 1).covers_to)}`] : []),
            ].join(' · ')),
            h('span', { class: 'grow' }), h('b', null, fmtMoney(Math.round(sum * 100) / 100))),
          groupedProducts(part, { note: false }));
      }) : panel(emptyState(L('На этой неделе нет меню — закупать нечего', 'No menu this week — nothing to buy'), L('Составьте меню в разделе «Питание».', 'Plan the menu on the Meals page.'))),
      h('p', { class: 'muted small' }, L('Количество = порции (по посещаемости, а на будущие дни — по спискам групп) × нормы на порцию. Сколько раз в неделю привозят группу продуктов, задаётся в «Группах продуктов».',
        'Quantity = portions × norms per portion. How often a group is delivered is set in Product groups.')));
  }
  await load();
}

export async function foodWeekly(body, { onWeek } = {}) {
  let week = mondayOf(todayISO());
  async function load() {
    const d = await GET('/api/reports/food-weekly' + qs({ date: week }));
    const dIn = input('week', { type: 'date', value: week });
    dIn.addEventListener('change', () => { if (dIn.value) { week = mondayOf(dIn.value); load(); } });
    const t = d.totals;
    const perChild = t.child_days ? t.total_cost / t.child_days : 0;
    if (onWeek) onWeek(week);
    mount(body,
      h('div', { class: 'toolbar' },
        btn(L('← Пред. неделя', '← Previous week'), () => { week = addDays(week, -7); load(); }), dIn,
        btn(L('След. неделя →', 'Next week →'), () => { week = addDays(week, 7); load(); }), h('span', { class: 'grow' }),
        csvBtn('food_week', () => ({ week })),
        btn(L('Печать', 'Print'), () => window.print())),
      h('div', { class: 'doc-head' }, h('h2', { class: 'section__title' }, L('Продуктовая ведомость за неделю', 'Weekly food report')),
        h('div', { class: 'muted' }, `${fmtDate(t.week_start)} — ${fmtDate(t.week_end)}`)),
      t.planned_days ? h('div', { class: 'notice notice--info', style: { marginBottom: '14px' } },
        L(`Дней по плану: ${t.planned_days}. Пока посещаемость за день не отмечена, порции считаются по списку зачисленных детей; после отметки — по пришедшим.`,
          `${t.planned_days} planned days: until attendance is taken, portions count every enrolled child; afterwards only those present.`)) : null,
      d.noNorms.length ? h('div', { class: 'notice notice--warn', style: { marginBottom: '14px' } },
        L(`Нет норм продуктов для блюд: ${d.noNorms.map((x) => x.dish).join(', ')} — их стоимость не посчитана.`, `No product norms for: ${d.noNorms.map((x) => x.dish).join(', ')}.`)) : null,
      stats(stat(fmtNum(t.child_days), L('детодней (питающихся)', 'child-days fed')), stat(fmtNum(t.total_cost), L('сом стоимость продуктов', 'KGS product cost')),
        stat(fmtNum(Math.round(perChild * 100) / 100), L('сом на ребёнка в день', 'KGS per child per day'))),
      h('div', { style: { height: '16px' } }),
      d.days.length ? h('div', null,
        h('section', { class: 'section' }, h('h3', { class: 'section__title' }, L('Порции по дням', 'Portions by day')),
          table({ rows: d.days, cols: [
            { label: L('День', 'Day'), render: (r) => h('div', { class: 'nowrap' }, `${WEEKDAYS_SHORT[weekdayOf(r.day)]} ${fmtDate(r.day)} `, r.is_fact ? chip(L('факт', 'actual'), 'ok') : chip(L('план', 'plan'), 'info')) },
            ...MEALS.map((m) => ({ label: lbl('meal', m), cls: 'num', render: (r) => r[m] || '—' })),
            { label: L('Сумма', 'Cost'), cls: 'num', render: (r) => fmtMoney(r.cost) }] })),
        h('section', { class: 'section' }, h('h3', { class: 'section__title' }, L('По приёмам пищи', 'By meal')),
          table({ rows: d.meals, cols: [
            { label: L('Приём пищи', 'Meal'), render: (r) => lbl('meal', r.meal_type) }, { label: L('Порций', 'Portions'), cls: 'num', render: (r) => fmtNum(r.portions) },
            { label: L('Сумма', 'Cost'), cls: 'num', render: (r) => fmtMoney(r.cost) },
            { label: L('За порцию', 'Per portion'), cls: 'num', render: (r) => (r.portions ? fmtMoney(Math.round((r.cost / r.portions) * 100) / 100) : '—') }] }),
          h('p', { class: 'muted small', style: { marginTop: '10px' } }, L('Завтрак и обед — всем пришедшим; полдник и ужин — только детям с тарифом полного дня.', 'Breakfast and lunch for everyone present; snack and dinner only for full-day plans.'))))
        : panel(emptyState(L('На этой неделе нет меню', 'No menu this week'), L('Составьте меню в разделе «Питание».', 'Plan the menu on the Meals page.'))),
      d.products.length ? h('section', { class: 'section' }, h('h3', { class: 'section__title' }, L('Расход продуктов по группам', 'Products used, by group')),
        groupedProducts(d.products)) : null);
  }
  await load();
}

export async function productsView(body, { role }) {
  const canName = role === 'admin' || role === 'cook';
  const canPrice = role === 'admin' || role === 'accountant';
  const [rows, cats] = await Promise.all([GET('/api/products'), GET('/api/product-categories')]);
  let catFilter = '';
  const edit = async (p) => {
    const r = await openModal({
      title: p ? p.name : L('Новый продукт', 'New product'), submitLabel: L('Сохранить', 'Save'),
      build: () => h('div', { class: 'formgrid' },
        field(L('Название', 'Name'), input('name', { required: true, maxlength: 80, value: p && p.name, readOnly: !!p && !canName }), { span2: true }),
        p && !canName ? input('unit', { type: 'hidden', value: p.unit }) : field(L('Единица учёта', 'Unit'), select('unit', optionsOf('unit', ['kg', 'l', 'pcs']), { value: p ? p.unit : 'kg' })),
        p && !canName ? input('category_id', { type: 'hidden', value: p.category_id })
          : field(L('Группа закупки', 'Purchase group'), select('category_id', cats.map((c) => ({ value: c.category_id, label: `${c.name}${c.deliveries_per_week > 1 ? L(` (${c.deliveries_per_week} раза в неделю)`, ` (${c.deliveries_per_week}×/week)`) : ''}` })),
            { value: p ? p.category_id : (catFilter || 9), required: true }), { hint: L('Определяет, в какой поставке продукт придёт: молочка — 2 раза в неделю.', 'Decides in which delivery the product comes.') }),
        p && !canPrice ? null : field(L('Цена за единицу, сом', 'Price per unit, KGS'), input('price', { type: 'number', required: true, min: '0', step: '0.01', value: p ? String(p.price) : '' }))),
      onSubmit: (v) => (p ? PUT(`/api/products/${p.product_id}`, v) : POST('/api/products', v)),
    });
    if (r) productsView(body, { role });
  };
  const remove = async (p) => {
    if (!(await confirmBox({ title: L('Удалить продукт?', 'Delete the product?'), text: p.name, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
    try { await DEL(`/api/products/${p.product_id}`); productsView(body, { role }); } catch (e) { fail(e); }
  };
  const listBox = h('div');
  const csel = select('cat', cats.map((c) => ({ value: c.category_id, label: `${c.name} (${c.products})` })), { blank: L('Все группы', 'All groups') });
  csel.setAttribute('aria-label', L('Группа продуктов', 'Product group'));
  csel.addEventListener('change', () => { catFilter = csel.value; draw(); });
  mount(body,
    h('div', { class: 'toolbar' }, h('span', { class: 'muted' }, role === 'cook' ? L('Повар ведёт названия продуктов, цены меняет бухгалтер.', 'The cook keeps names, the accountant sets prices.')
      : role === 'accountant' ? L('Бухгалтер меняет только цены — права заданы на уровне столбцов в MySQL.', 'The accountant changes prices only — column-level grants in MySQL.') : ''),
    h('span', { class: 'grow' }), csel,
    role === 'admin' ? btn(L('Группы продуктов…', 'Product groups…'), async () => { if (await dictDialog('product_categories')) productsView(body, { role }); }) : null,
    role !== 'accountant' ? btn(L('Добавить продукт', 'Add a product'), () => edit(null), { kind: 'primary' }) : null),
    listBox);
  draw();
  function draw() {
    const shown = catFilter ? rows.filter((p) => String(p.category_id) === String(catFilter)) : rows;
    mount(listBox, table({ rows: shown, cols: [
      { label: L('Продукт', 'Product'), render: (p) => p.name },
      { label: L('Группа закупки', 'Purchase group'), render: (p) => h('span', null, p.category, p.deliveries > 1 ? h('span', { class: 'muted small' }, L(` · ${p.deliveries}× в неделю`, ` · ${p.deliveries}×/week`)) : null) },
      { label: L('Ед.', 'Unit'), render: (p) => lbl('unit', p.unit) },
      { label: L('Цена', 'Price'), cls: 'num', render: (p) => fmtMoney(p.price) },
      { label: L('В блюдах', 'In dishes'), cls: 'num', render: (p) => p.dishes || '—' },
      { label: '', cls: 'actions', render: (p) => [btn(canPrice && !canName ? L('Цена', 'Price') : L('Изменить', 'Edit'), () => edit(p), { small: true }),
        role === 'admin' && !p.dishes ? btn(L('Удалить', 'Delete'), () => remove(p), { small: true, kind: 'ghost' }) : null] }] }));
  }
}

export async function normsView(body, { role }) {
  const canEdit = role === 'admin' || role === 'cook';
  const [dishes, products, ings] = await Promise.all([GET('/api/dishes'), GET('/api/products'), GET('/api/dish-ingredients')]);
  let dishId = String(dishes[0] ? dishes[0].dish_id : '');
  const dsel = select('dish', dishes.map((d) => {
    const n = ings.filter((i) => i.dish_id === d.dish_id).length;
    return { value: d.dish_id, label: `${d.name}${n ? '' : L(' — нет норм', ' — no norms')}` };
  }), { value: dishId });
  dsel.addEventListener('change', () => { dishId = dsel.value; draw(); });
  const out = h('div');
  const setQty = async (productId, cur, unit) => {
    const r = await openModal({
      title: L('Норма на одну порцию', 'Norm per portion'), submitLabel: L('Сохранить', 'Save'),
      build: () => h('div', { class: 'formgrid' },
        cur === null ? field(L('Продукт', 'Product'), select('product', products.map((p) => ({ value: p.product_id, label: `${p.name} (${small[p.unit]})` })), { required: true }), { span2: true }) : null,
        field(L('Количество на порцию (г, мл или шт)', 'Per portion (g, ml or pcs)'), input('qty', { type: 'number', required: true, min: '0.01', step: '0.01', value: cur === null ? '' : String(cur) }))),
      onSubmit: (v) => PUT(`/api/dishes/${dishId}/ingredients/${cur === null ? v.product : productId}`, { qty: v.qty }),
    });
    if (r) normsView(body, { role });
  };
  const remove = async (i) => { try { await DEL(`/api/dishes/${dishId}/ingredients/${i.product_id}`); normsView(body, { role }); } catch (e) { fail(e); } };
  function draw() {
    const rows = ings.filter((i) => String(i.dish_id) === String(dishId));
    const dish = dishes.find((d) => String(d.dish_id) === String(dishId));
    const cost = rows.reduce((s, i) => s + Number(i.cost_per_portion), 0);
    mount(out,
      table({ rows, empty: L('Нормы для этого блюда не заданы — в недельном отчёте оно не учтётся.', 'No norms — the weekly report cannot count this dish.'), cols: [
        { label: L('Продукт', 'Product'), render: (i) => i.product },
        { label: L('На порцию', 'Per portion'), cls: 'num', render: (i) => `${fmtNum(i.qty_per_portion)} ${small[i.unit]}` },
        { label: L('Стоимость', 'Cost'), cls: 'num', render: (i) => fmtMoney(i.cost_per_portion) },
        ...(canEdit ? [{ label: '', cls: 'actions', render: (i) => [btn(L('Изменить', 'Edit'), () => setQty(i.product_id, i.qty_per_portion, i.unit), { small: true }), btn('✕', () => remove(i), { small: true, kind: 'ghost', title: L('Убрать', 'Remove') })] }] : [])],
      foot: rows.length ? h('tr', null, h('td', { colspan: 2 }, L(`Порция${dish && dish.portion_g ? ' ' + dish.portion_g + ' г' : ''}`, 'Portion')), h('td', { class: 'num' }, fmtMoney(Math.round(cost * 100) / 100)), canEdit ? h('td') : null) : null }));
  }
  mount(body, h('div', { class: 'toolbar' }, dsel, h('span', { class: 'grow' }), canEdit ? btn(L('Добавить продукт в блюдо', 'Add a product'), () => setQty(null, null), { kind: 'primary' }) : null), out);
  draw();
}
