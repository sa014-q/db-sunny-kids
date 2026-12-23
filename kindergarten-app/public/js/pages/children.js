import { boot, h, mount, L, GET, pageHead, table, input, select, btn, chip, groupChip, statusChip, lbl, fmtDate, fmtMoney, plural , csvBtn } from '../app.js';
import { registerChildModal } from '../views.js';

boot('children', async ({ main, role }) => {
  const admin = role === 'admin';
  let rows = await GET('/api/children');
  const list = h('div');
  const count = h('span', { class: 'muted' });
  const q = h('input', { class: 'input input--search', type: 'search', placeholder: L('Поиск по имени', 'Search by name'), 'aria-label': L('Поиск по имени', 'Search by name') });
  const groups = [...new Map(rows.filter((r) => r.group_id).map((r) => [r.group_id, r.group_name])).entries()];
  const gsel = select('group', groups.map(([id, name]) => ({ value: id, label: name })), { blank: L('Все группы', 'All groups') });
  const ssel = select('status', ['active', 'graduated', 'withdrawn'].map((s) => ({ value: s, label: lbl('childStatus', s) })), { blank: L('Любой статус', 'Any status') });
  if (admin) ssel.value = 'active';

  const cols = admin ? [
    { label: L('Ребёнок', 'Child'), render: (r) => h('a', { href: `child.html?id=${r.child_id}` }, r.child_name) },
    { label: L('Возраст', 'Age'), cls: 'num', render: (r) => r.age_years },
    { label: L('Группа', 'Group'), render: (r) => (r.group_name ? groupChip(r.group_name, r.group_id) : chip(L('не зачислен', 'not enrolled'), 'warn')) },
    { label: L('Тариф', 'Fee plan'), render: (r) => h('span', null, r.fee_plan, r.benefits ? h('div', { class: 'small', style: { color: 'var(--primary-deep)' } }, r.benefits) : null) },
    { label: L('Родители', 'Parents'), render: (r) => { const p = (r.parents || '').split('; '); return h('span', { class: 'small' }, p[0], p.length > 1 ? h('span', { class: 'muted' }, ` +${p.length - 1}`) : null); } },
    { label: L('Долг', 'Balance due'), cls: 'num', render: (r) => (r.balance_due > 0 ? chip(fmtMoney(r.balance_due), 'bad') : '') },
    { label: L('Документы', 'Documents'), render: (r) => (r.docs_missing > 0 ? chip(L(`не хватает ${r.docs_missing}`, `${r.docs_missing} missing`), 'warn') : chip(L('все', 'complete'), 'ok')) },
    { label: L('Статус', 'Status'), render: (r) => statusChip('childStatus', r.status) },
  ] : [
    { label: L('Ребёнок', 'Child'), render: (r) => h('a', { href: `child.html?id=${r.child_id}` }, r.child_name) },
    { label: L('Возраст', 'Age'), cls: 'num', render: (r) => r.age_years },
    { label: L('Дата рождения', 'Born'), render: (r) => fmtDate(r.birth_date) },
    { label: L('Пол', 'Gender'), render: (r) => lbl('gender', r.gender) },
    { label: L('Группа', 'Group'), render: (r) => groupChip(r.group_name, r.group_id) },
  ];

  function draw() {
    const term = q.value.trim().toLowerCase();
    const shown = rows.filter((r) => (!term || r.child_name.toLowerCase().includes(term)) && (!gsel.value || String(r.group_id) === gsel.value) && (!admin || !ssel.value || r.status === ssel.value));
    count.textContent = `${shown.length} ${plural(shown.length, L('ребёнок', 'child'), L('ребёнка', 'children'), L('детей', 'children'))}`;
    mount(list, table({ rows: shown, cols, empty: L('Никого не нашли. Измените фильтры.', 'Nobody found. Change the filters.'), onRow: (r) => { location.href = `child.html?id=${r.child_id}`; } }));
  }
  [q, gsel, ssel].forEach((el) => el.addEventListener('input', draw));

  main.append(
    pageHead({
      title: admin ? L('Дети', 'Children') : L('Мои дети', 'My children'),
      sub: admin ? L('Регистрация, зачисление, переводы и карточки детей.', 'Registration, enrolment, transfers and child profiles.') : L('Дети из ваших групп. Адреса, медицинские данные и финансы вам не показываются.', 'Children from your groups. Addresses, medical data and finances are not shown to you.'),
      actions: admin ? [csvBtn('children'), csvBtn('parents', {}, L('Родители CSV', 'Parents CSV')), btn(L('Зарегистрировать ребёнка', 'Register a child'), async () => { const r = await registerChildModal(); if (r) location.href = `child.html?id=${r.child_id}&enroll=1`; }, { kind: 'primary' })] : [],
    }),
    h('div', { class: 'toolbar' }, q, gsel, admin ? ssel : null, h('span', { class: 'grow' }), count), list);
  draw();
});
