import {
  boot, h, mount, L, GET, params, pageHead, btn, chip, table, fmtDate, todayISO, errorNotice, csvBtn, plural,
} from '../app.js';
import { documentModal } from '../childx.js';
import { dictEditor } from '../dicts.js';

const DOT = {
  ok: ['✓', 'dm-ok', L('есть', 'received')],
  expiring: ['!', 'dm-expiring', L('скоро истекает', 'expires soon')],
  expired: ['!', 'dm-expired', L('просрочен', 'expired')],
  missing: ['×', 'dm-missing', L('нет', 'missing')],
  none: ['–', 'dm-optional', L('не нужен / нет', 'optional')],
};

boot('documents', async ({ main }) => {
  const TABS = [
    ['children', L('Документы детей', 'Children')],
    ['staff', L('Документы сотрудников', 'Staff')],
    ['expiring', L('Сроки', 'Expiry dates')],
    ['types', L('Типы документов', 'Document types')],
  ];
  let tab = TABS.some(([k]) => k === params().get('tab')) ? params().get('tab') : 'children';
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const drawTabs = () => tabs.replaceChildren(...TABS.map(([k, t]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false',
    onclick: () => { tab = k; history.replaceState(null, '', `documents.html?tab=${k}`); drawTabs(); show(); } }, t)));
  let onlyProblems = false;
  let query = '';

  async function matrix(owner) {
    const d = await GET('/api/documents/matrix?owner=' + owner);
    const today = todayISO();
    const problem = (p) => d.types.some((t) => { const x = p.docs[t.doc_type_id]; return x && (x.status === 'missing' || x.status === 'expired' || x.status === 'expiring'); });
    const counts = { missing: 0, expired: 0, expiring: 0 };
    d.people.forEach((p) => Object.values(p.docs).forEach((x) => { if (x.status in counts) counts[x.status]++; }));
    const box = h('div');
    const openDoc = async (p, t) => {
      const rows = await GET(owner === 'staff' ? `/api/staff/${p.id}/documents` : `/api/children/${p.id}/documents`);
      const r = rows.find((x) => x.doc_type_id === t.doc_type_id);
      if (r && (await documentModal(p.id, r, owner))) show();
    };
    const draw = () => {
      const q = query.trim().toLowerCase();
      const people = d.people.filter((p) => (!onlyProblems || problem(p)) && (!q || p.name.toLowerCase().includes(q) || String(p.sub || '').toLowerCase().includes(q)));
      if (!people.length) { mount(box, h('div', { class: 'notice notice--ok' }, onlyProblems ? L('Ни у кого нет проблем с документами.', 'No problems.') : L('Никого не найдено.', 'Nobody found.'))); return; }
      const head = h('tr', null, h('th', { class: 'sticky' }, owner === 'staff' ? L('Сотрудник', 'Employee') : L('Ребёнок', 'Child')), h('th', { class: 'num' }, L('Собрано', 'Done')),
        d.types.map((t) => h('th', { class: 'dm-h', title: t.name }, t.name, t.is_required ? null : h('div', { class: 'muted' }, L('по необх.', 'optional')))));
      const rows = people.map((p) => {
        const req = d.types.filter((t) => t.is_required);
        const done = req.filter((t) => ['ok', 'expiring'].includes((p.docs[t.doc_type_id] || {}).status)).length;
        return h('tr', null,
          h('td', { class: 'nowrap sticky' }, h('a', { href: owner === 'staff' ? `employee.html?id=${p.id}` : `child.html?id=${p.id}` }, p.name), p.sub ? h('div', { class: 'muted small' }, p.sub) : null),
          h('td', { class: 'num' }, done === req.length ? chip(`${done}/${req.length}`, 'ok') : chip(`${done}/${req.length}`, 'bad')),
          d.types.map((t) => {
            const x = p.docs[t.doc_type_id] || { status: t.is_required ? 'missing' : 'none' };
            const [sym, cls, word] = DOT[x.status] || DOT.none;
            const title = `${p.name}: ${t.name} — ${word}${x.valid_until ? ' · ' + L('до ', 'until ') + fmtDate(x.valid_until) : ''}${x.file_name ? ' · ' + x.file_name : ''}`;
            return h('td', { class: 'dm-c' }, h('button', { type: 'button', class: 'ts-cell', title, 'aria-label': title, onclick: () => openDoc(p, t) },
              h('span', { class: `dm-dot ${cls}` }, sym), t.has_expiry && x.valid_until ? h('span', { class: 'dm-date' + (x.valid_until < today ? ' text-bad' : '') }, fmtDate(x.valid_until).slice(0, 5) + '.' + String(x.valid_until).slice(2, 4)) : null));
          }));
      });
      mount(box, h('div', { class: 'panel scroll-x' }, h('table', { class: 'tbl ts dm' }, h('thead', null, head), h('tbody', null, rows))));
    };
    const search = h('input', { class: 'input', type: 'search', value: query, placeholder: owner === 'staff' ? L('Имя или должность', 'Name or position') : L('Имя или группа', 'Name or group'), 'aria-label': L('Поиск', 'Search'), style: { maxWidth: '260px' } });
    search.addEventListener('input', () => { query = search.value; draw(); });
    const only = h('input', { type: 'checkbox', checked: onlyProblems });
    only.addEventListener('change', () => { onlyProblems = only.checked; draw(); });
    mount(body,
      h('div', { class: 'toolbar' },
        chip(L(`нет: ${counts.missing}`, `missing: ${counts.missing}`), counts.missing ? 'bad' : 'ok'),
        chip(L(`просрочено: ${counts.expired}`, `expired: ${counts.expired}`), counts.expired ? 'bad' : 'ok'),
        chip(L(`истекает за 30 дней: ${counts.expiring}`, `expiring in 30 days: ${counts.expiring}`), counts.expiring ? 'warn' : 'ok'),
        h('span', { class: 'grow' }), search, h('label', { class: 'check' }, only, L('Только с проблемами', 'Problems only')),
        csvBtn(owner === 'staff' ? 'documents_staff' : 'documents_children')),
      h('div', { class: 'legend' }, Object.entries(DOT).map(([, [s, c, w]]) => h('span', null, h('b', { class: `dm-dot ${c}` }, s), ' ', w)),
        h('span', { class: 'muted' }, L('Нажмите на клетку, чтобы добавить или изменить документ.', 'Click a cell to add or edit the document.'))),
      box);
    draw();
  }

  async function expiring() {
    const rows = await GET('/api/documents/expiring');
    const lost = rows.filter((r) => r.days_left < 0).length;
    mount(body,
      h('div', { class: 'toolbar' }, h('span', { class: 'muted grow' }, L('Документы со сроком действия, которые уже закончились или закончатся в ближайшие 60 дней. Медкнижки и флюорография сотрудников — здесь же.', 'Documents that expired or expire in the next 60 days.')),
        csvBtn('documents_expiring')),
      lost ? h('div', { class: 'notice notice--bad', style: { marginBottom: '14px' } }, L(`Просрочено: ${lost} ${plural(lost, 'документ', 'документа', 'документов')}. Сотрудник без действующей медкнижки не допускается к работе с детьми.`, `${lost} expired.`)) : null,
      table({
        rows, empty: L('В ближайшие 60 дней сроки ни у кого не истекают', 'Nothing expires in the next 60 days'),
        cols: [
          { label: L('Срок', 'Until'), cls: 'nowrap', render: (r) => fmtDate(r.valid_until) },
          { label: L('Осталось', 'Left'), cls: 'nowrap', render: (r) => (r.days_left < 0 ? chip(L(`просрочен ${-r.days_left} дн.`, `${-r.days_left} days ago`), 'bad') : chip(L(`${r.days_left} дн.`, `${r.days_left} days`), r.days_left <= 30 ? 'warn' : 'info')) },
          { label: L('Чей', 'Whose'), render: (r) => h('span', null, h('a', { href: r.owner_type === 'staff' ? `employee.html?id=${r.owner_id}` : `child.html?id=${r.owner_id}` }, r.owner_name), ' ', h('span', { class: 'muted small' }, r.owner_type === 'staff' ? L('сотрудник', 'staff') : L('ребёнок', 'child'))) },
          { label: L('Документ', 'Document'), render: (r) => r.doc_type },
          { label: L('Номер', 'Number'), render: (r) => r.doc_number || '' },
          { label: '', cls: 'actions', render: (r) => btn(L('Обновить', 'Renew'), async () => {
            const list = await GET(r.owner_type === 'staff' ? `/api/staff/${r.owner_id}/documents` : `/api/children/${r.owner_id}/documents`);
            const d = list.find((x) => x.doc_type_id === r.doc_type_id);
            if (d && (await documentModal(r.owner_id, d, r.owner_type === 'staff' ? 'staff' : 'child'))) show();
          }, { small: true }) },
        ] }));
  }

  async function show() {
    try {
      if (tab === 'children') await matrix('child');
      else if (tab === 'staff') await matrix('staff');
      else if (tab === 'expiring') await expiring();
      else await dictEditor(body, 'document_types');
    } catch (e) { mount(body, errorNotice(e)); }
  }

  main.append(pageHead({ title: L('Документы', 'Documents'), sub: L('Папки детей и сотрудников: чего не хватает, у чего истекает срок. Медкнижка, флюорография и другие документы с датой окончания отслеживаются автоматически.', 'Folders of children and staff: what is missing and what expires.') }), tabs, body);
  drawTabs();
  await show();
});
