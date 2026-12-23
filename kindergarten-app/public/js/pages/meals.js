import {
  boot, h, mount, L, GET, POST, PUT, DEL, params, qs, pageHead, panel, emptyState, table, btn, field, input, select, openModal, confirmBox, toast, chip, groupChip, statusChip, lbl, fmtDate,
  todayISO, addDays, mondayOf, WEEKDAYS, WEEKDAYS_SHORT, MEALS, fmtLongDate, optionsOf, humanError,
  link, csvBtn,
} from '../app.js';
import { dictEditor } from '../dicts.js';

const allergenChips = (s) => (s ? s.split(', ').filter(Boolean).map((a) => chip(a, 'warn')) : null);

boot('meals', async ({ main, role }) => {
  const canPlan = role === 'admin' || role === 'cook';
  const canDelete = role === 'admin';
  const tabsDef = canPlan
    ? [['menu', L('Меню на неделю', 'Weekly menu')], ['alerts', L('Аллергии сегодня', 'Allergies today')], ['dishes', L('Блюда', 'Dishes')], ['allergens', L('Аллергены', 'Allergens')]]
    : [['menu', L('Меню на сегодня', 'Today’s menu')], ['alerts', L('Аллергии в моих группах', 'Allergies in my groups')]];
  let tab = params().get('tab') || 'menu';
  let week = mondayOf(params().get('date') || todayISO());
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const drawTabs = () => mount(tabs, tabsDef.map(([k, label]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false', onclick: () => { tab = k; drawTabs(); show(); } }, label)));

  async function addDish(date, meal) {
    const dishes = await GET('/api/dishes');
    const r = await openModal({
      title: L('Добавить блюдо в меню', 'Add a dish to the menu'), submitLabel: L('Добавить', 'Add'),
      build: () => h('div', { class: 'formgrid' },
        field(L('Дата', 'Date'), input('date', { type: 'date', required: true, value: date })),
        field(L('Приём пищи', 'Meal'), select('meal', MEALS.map((m) => ({ value: m, label: lbl('meal', m) })), { required: true, value: meal })),
        field(L('Блюдо', 'Dish'), select('dish', dishes.map((d) => ({ value: d.dish_id, label: `${d.name} · ${d.calories_kcal} ${L('ккал', 'kcal')}${d.allergens ? ' · ' + d.allergens : ''}` })), { required: true }), { span2: true })),
      onSubmit: async (v) => { await POST('/api/menu', { menu_date: v.date, meal_type: v.meal, dish_id: v.dish }); toast(L('Блюдо добавлено', 'Dish added')); },
    });
    if (r) show();
  }

  async function weekly() {
    if (!canPlan) {
      const rows = await GET('/api/menu' + qs({ from: todayISO() }));
      mount(body, h('p', { class: 'muted', style: { marginBottom: '12px' } }, fmtLongDate(todayISO())),
        rows.length ? h('div', { class: 'panel' }, MEALS.map((m) => { const items = rows.filter((r) => r.meal_type === m); return items.length ? h('div', { class: 'groupline', style: { gridTemplateColumns: '110px minmax(0,1fr)' } }, h('strong', null, lbl('meal', m)),
          h('div', null, items.map((r) => h('div', { class: 'dish' }, h('div', { class: 'dish__name' }, r.dish, h('span', { class: 'dish__meta' }, ` · ${r.calories_kcal} ${L('ккал', 'kcal')}`)), r.allergens && r.allergens !== '-' ? h('div', null, allergenChips(r.allergens)) : null)))) : null; }))
          : panel(emptyState(L('На сегодня меню не составлено', 'No menu for today'))));
      return;
    }
    const rows = await GET('/api/menu' + qs({ from: week, to: addDays(week, 6) }));
    const days = rows.some((r) => r.menu_date >= addDays(week, 5)) ? 7 : 5;
    const dates = Array.from({ length: days }, (_, i) => addDays(week, i));
    const cells = [h('div', { class: 'mg-head' }, '')];
    dates.forEach((d, i) => cells.push(h('div', { class: 'mg-head' + (d === todayISO() ? ' is-today' : '') }, `${WEEKDAYS_SHORT[i]} ${d.slice(8)}.${d.slice(5, 7)}`)));
    MEALS.forEach((m) => {
      cells.push(h('div', { class: 'mg-meal' }, lbl('meal', m)));
      dates.forEach((d) => {
        const items = rows.filter((r) => r.menu_date === d && r.meal_type === m);
        cells.push(h('div', null,
          items.map((r) => h('div', { class: 'dish' },
            h('div', { class: 'dish__row' }, h('div', { class: 'dish__name' }, r.dish),
              canDelete ? h('button', { class: 'btn btn--small btn--ghost', type: 'button', 'aria-label': L('Убрать блюдо', 'Remove the dish'), title: L('Убрать из меню', 'Remove from the menu'), onclick: async () => {
                if (await confirmBox({ title: L('Убрать блюдо из меню?', 'Remove the dish from the menu?'), text: `${fmtDate(d)} · ${lbl('meal', m)} · ${r.dish}`, confirmLabel: L('Убрать', 'Remove'), danger: true })) {
                  try { await DEL('/api/menu' + qs({ menu_date: d, meal_type: m, dish_id: r.dish_id })); toast(L('Блюдо убрано', 'Dish removed')); show(); } catch (e) { toast(humanError(e).text, { tone: 'bad' }); } } } }, '×') : null),
            h('div', { class: 'dish__meta' }, `${r.calories_kcal} ${L('ккал', 'kcal')}`), h('div', null, allergenChips(r.allergens)))),
          h('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => addDish(d, m), 'aria-label': L('Добавить блюдо', 'Add a dish') }, L('+ блюдо', '+ dish'))));
      });
    });
    const grid = h('div', { class: 'menugrid', style: { gridTemplateColumns: `100px repeat(${days}, minmax(150px, 1fr))` } }, cells);
    mount(body,
      h('div', { class: 'toolbar' }, btn('←', () => { week = addDays(week, -7); weekly(); }), h('strong', null, `${fmtDate(week)} — ${fmtDate(addDays(week, days - 1))}`), btn('→', () => { week = addDays(week, 7); weekly(); }),
        btn(L('Эта неделя', 'This week'), () => { week = mondayOf(todayISO()); weekly(); }), h('span', { class: 'grow' }),
        csvBtn('menu', () => ({ from: week, to: addDays(week, 6) })),
        rows.length ? btn(L('Скопировать неделю…', 'Copy the week…'), () => copyWeek(rows.length), { kind: 'primary' }) : null),
      h('div', { class: 'scroll-x' }, grid),
      !rows.length ? h('p', { class: 'muted', style: { marginTop: '12px' } }, L('На этой неделе меню ещё не составлено. Добавьте блюда кнопками «+ блюдо».', 'No menu for this week yet. Add dishes with the “+ dish” buttons.')) : null);
  }

  async function copyWeek(n) {
    const r = await openModal({
      title: L('Скопировать меню недели', 'Copy the week’s menu'), sub: `${fmtDate(week)} — ${fmtDate(addDays(week, 6))} · ${L('блюд', 'dishes')}: ${n}`, submitLabel: L('Скопировать', 'Copy'),
      build: () => h('div', { class: 'formgrid' },
        field(L('На неделю (любой её день)', 'To the week (any day of it)'), input('to', { type: 'date', required: true, value: addDays(week, 7) }), { span2: true,
          hint: L('Меню той недели будет заменено этим. Удобно для цикличного меню: скопируйте 1–2 недели вперёд и поправьте отдельные блюда.', 'The menu of that week is replaced.') })),
      onSubmit: (v) => POST('/api/menu/copy-week', { from: week, to: v.to }),
    });
    if (r) { toast(L(`Скопировано блюд: ${r.rows_copied}`, `Dishes copied: ${r.rows_copied}`)); week = mondayOf(String(r.week_start).slice(0, 10)); weekly(); }
  }

  async function alerts() {
    const al = await GET('/api/allergy-alerts');
    const parts = [];
    if (canPlan) {
      const cf = await GET('/api/menu/conflicts');
      parts.push(h('h2', { class: 'section__title', style: { margin: '0 0 12px' } }, L('Кому нельзя сегодняшние блюда', 'Who must not get today’s dishes')),
        table({ rows: cf, empty: L('Сегодня конфликтов нет (или меню на сегодня не составлено)', 'No conflicts today (or no menu for today)'),
          cols: [{ label: L('Приём пищи', 'Meal'), render: (r) => lbl('meal', r.meal_type) }, { label: L('Блюдо', 'Dish'), render: (r) => r.dish }, { label: L('Аллерген', 'Allergen'), render: (r) => chip(r.allergen, 'warn') },
            { label: L('Ребёнок', 'Child'), render: (r) => r.child_name }, { label: L('Группа', 'Group'), render: (r) => groupChip(r.group_name) }, { label: L('Тяжесть', 'Severity'), render: (r) => statusChip('severity', r.severity) }] }));
    }
    parts.push(h('h2', { class: 'section__title', style: { margin: canPlan ? '28px 0 12px' : '0 0 12px' } }, L('Все записи об аллергиях', 'All allergy records')),
      table({ rows: al, empty: L('Аллергий не отмечено', 'No allergies recorded'),
        cols: [{ label: L('Ребёнок', 'Child'), render: (r) => r.child_name }, { label: L('Группа', 'Group'), render: (r) => groupChip(r.group_name) }, { label: L('Аллерген', 'Allergen'), render: (r) => r.allergen },
          { label: L('Тяжесть', 'Severity'), render: (r) => statusChip('severity', r.severity) }, { label: L('Реакция', 'Reaction'), render: (r) => r.reaction || '' }] }));
    mount(body, ...parts);
  }

  async function dishModal(dish, allergens) {
    const have = new Set(String((dish && dish.allergen_ids) || '').split(',').filter(Boolean).map(Number));
    return openModal({
      title: dish ? L('Изменить блюдо', 'Edit the dish') : L('Новое блюдо', 'New dish'), sub: dish ? dish.name : null,
      submitLabel: dish ? L('Сохранить', 'Save') : L('Добавить блюдо', 'Add the dish'),
      build: () => h('div', null,
        h('div', { class: 'formgrid' },
          field(L('Название', 'Name'), input('name', { required: true, maxlength: 100, value: dish && dish.name, placeholder: L('Например: Суп с фрикадельками', 'e.g. Meatball soup') }), { span2: true }),
          field(L('Калорий на порцию, ккал', 'kcal per portion'), input('calories_kcal', { type: 'number', required: true, min: 0, max: 2000, step: 1, value: dish ? dish.calories_kcal : '' })),
          field(L('Порция, г', 'Portion, g'), input('portion_g', { type: 'number', min: 1, max: 2000, step: 1, value: dish && dish.portion_g ? dish.portion_g : '' }), { hint: L('Можно оставить пустым', 'May be empty') }),
          h('div', { class: 'field span2' }, h('span', { class: 'field__label' }, L('Аллергены в блюде', 'Allergens in the dish')),
            h('div', { class: 'chips-check', 'data-allergens': '1' }, allergens.map((a) => h('label', null, h('input', { type: 'checkbox', value: a.allergen_id, checked: have.has(a.allergen_id) }), a.name))),
            h('span', { class: 'field__hint' }, L('По ним меню сверяется с аллергиями детей: отметьте всё, что есть в блюде.', 'The menu is checked against the children’s allergies by these.')))),
        dish && dish.in_menu ? h('p', { class: 'muted small', style: { marginBottom: 0 } }, L(`Блюдо стоит в меню ${dish.in_menu} раз: изменения сразу видны и там.`, `The dish is in the menu ${dish.in_menu} times.`)) : null),
      onSubmit: (v, form) => {
        const body = { name: v.name.trim(), calories_kcal: v.calories_kcal, portion_g: v.portion_g || null,
          allergens: [...form.querySelectorAll('[data-allergens] input:checked')].map((x) => Number(x.value)) };
        return dish ? PUT(`/api/dishes/${dish.dish_id}`, body) : POST('/api/dishes', body);
      },
    });
  }
  let dishQuery = '';
  async function dishes() {
    const [d, allergens] = await Promise.all([GET('/api/dishes'), canPlan ? GET('/api/allergens') : []]);
    const listBox = h('div');
    const edit = async (r) => { if (await dishModal(r, allergens)) { toast(r ? L('Блюдо сохранено', 'Dish saved') : L('Блюдо добавлено', 'Dish added')); dishes(); } };
    const remove = async (r) => {
      if (!(await confirmBox({ title: L('Удалить блюдо?', 'Delete the dish?'), text: r.name, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
      try { await DEL(`/api/dishes/${r.dish_id}`); toast(L('Блюдо удалено', 'Dish deleted')); dishes(); } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); }
    };
    const search = h('input', { class: 'input input--search', type: 'search', value: dishQuery, placeholder: L('Поиск блюда', 'Search dishes'), 'aria-label': L('Поиск блюда', 'Search dishes') });
    const draw = () => {
      const q = dishQuery.trim().toLowerCase();
      const rows = q ? d.filter((r) => r.name.toLowerCase().includes(q) || r.allergens.toLowerCase().includes(q)) : d;
      mount(listBox, table({ rows, empty: q ? L('Ничего не найдено', 'Nothing found') : L('Блюд пока нет', 'No dishes yet'),
        onRow: canPlan ? (r) => edit(r) : null,
        cols: [
          { label: L('Блюдо', 'Dish'), render: (r) => h('b', null, r.name) },
          { label: L('Ккал', 'kcal'), cls: 'num', render: (r) => r.calories_kcal },
          { label: L('Порция, г', 'Portion, g'), cls: 'num', render: (r) => r.portion_g || '' },
          { label: L('Аллергены', 'Allergens'), render: (r) => allergenChips(r.allergens) || h('span', { class: 'muted' }, '—') },
          { label: L('В меню', 'In menu'), cls: 'num', render: (r) => r.in_menu || '—' },
          ...(canPlan ? [{ label: '', cls: 'actions', render: (r) => [
            btn(L('Изменить', 'Edit'), () => edit(r), { small: true }),
            canDelete ? btn(L('Удалить', 'Delete'), () => remove(r), { small: true, kind: 'ghost', disabled: r.in_menu > 0, title: r.in_menu > 0 ? L('Блюдо есть в меню — сначала уберите его оттуда', 'The dish is in the menu') : '' }) : null] }] : []),
        ] }));
    };
    search.addEventListener('input', () => { dishQuery = search.value; draw(); });
    mount(body,
      h('div', { class: 'toolbar' }, search, h('span', { class: 'muted' }, L(`Блюд: ${d.length}`, `Dishes: ${d.length}`)), h('span', { class: 'grow' }),
        canPlan ? link(L('Нормы продуктов', 'Product norms'), 'food.html?tab=norms') : null,
        canPlan ? btn(L('Добавить блюдо', 'Add a dish'), () => edit(null), { kind: 'primary' }) : null),
      listBox);
    draw();
  }

  async function allergensTab() {
    await dictEditor(body, 'allergens', { base: '/api/allergens', idKey: 'allergen_id', canDelete: role === 'admin', note: L('Аллергены общие для медкарт и меню. Добавлять и переименовывать могут медсестра, повар и администратор, удалять — только администратор и только неиспользуемые.', 'Shared by medical records and the menu.') });
  }

  function show() { ({ menu: weekly, alerts, dishes, allergens: allergensTab }[tab] || weekly)().catch((e) => mount(body, h('div', { class: 'notice notice--bad' }, humanError(e).text))); }
  main.append(pageHead({ title: L('Питание', 'Meals'), actions: canPlan ? [link(L('Продукты и нормы', 'Products and norms'), 'food.html'), link(L('Отчёт по продуктам за неделю', 'Weekly food report'), 'food.html?tab=weekly')] : [], sub: canPlan ? L('Меню по дням, аллергены блюд и конфликты с аллергиями детей.', 'Menus by day, dish allergens and conflicts with the children’s allergies.') : L('Меню на сегодня и аллергии детей ваших групп.', 'Today’s menu and the allergies of your children.') }), tabs, body);
  drawTabs();
  show();
});
