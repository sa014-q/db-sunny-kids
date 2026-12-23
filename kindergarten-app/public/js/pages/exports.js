import { boot, h, L, GET, pageHead, btn, todayISO, addDays, mondayOf, downloadExport, select, panel, emptyState } from '../app.js';

boot('exports', async ({ main, role }) => {
  const list = await GET('/api/exports');
  const groups = list.some((x) => x.params.includes('group')) ? await GET('/api/groups') : [];
  const groupList = Array.isArray(groups) ? groups : groups.groups;
  const today = todayISO();
  const month = today.slice(0, 7);
  const ay = Number(today.slice(5, 7)) >= 9 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;

  const paramInput = (p) => {
    switch (p) {
      case 'month': return h('input', { class: 'input', type: 'month', name: 'month', value: month, 'aria-label': L('Месяц', 'Month') });
      case 'from': return h('input', { class: 'input', type: 'date', name: 'from', value: `${month}-01`, 'aria-label': L('С', 'From') });
      case 'to': return h('input', { class: 'input', type: 'date', name: 'to', value: today, 'aria-label': L('По', 'To') });
      case 'week': return h('input', { class: 'input', type: 'date', name: 'week', value: mondayOf(today), 'aria-label': L('Неделя (понедельник)', 'Week (Monday)'), title: L('Любой день недели', 'Any day of the week') });
      case 'year': return select('year', [ay + 1, ay, ay - 1, ay - 2, ay - 3, ay - 4, ay - 5].map((y) => ({ value: y, label: `${y}/${String(y + 1).slice(2)}` })), { value: ay });
      case 'group': { const s = select('group', groupList.map((g) => ({ value: g.group_id, label: g.group_name }))); s.setAttribute('aria-label', L('Группа', 'Group')); return s; }
      default: return h('input', { class: 'input', name: p });
    }
  };
  const PARAM_LABEL = { month: L('месяц', 'month'), from: L('с', 'from'), to: L('по', 'to'), week: L('неделя', 'week'), year: L('учебный год', 'year'), group: L('группа', 'group') };

  if (!list.length) { main.append(pageHead({ title: L('Выгрузки CSV', 'CSV exports') }), panel(emptyState(L('Для вашей роли выгрузок нет', 'No exports for your role')))); return; }
  const byGroup = new Map();
  list.forEach((x) => { if (!byGroup.has(x.group)) byGroup.set(x.group, []); byGroup.get(x.group).push(x); });

  main.append(
    pageHead({ title: L('Выгрузки CSV', 'CSV exports'), sub: L('Списки и табели одним файлом. Файл открывается в Excel и Google Таблицах: кодировка UTF-8, разделитель «;». Выгружается только то, что вам можно видеть.', 'Lists and sheets as one file. Opens in Excel and Google Sheets.') }),
    ...[...byGroup.entries()].map(([g, items]) => h('section', { class: 'exp-group' },
      h('h2', { class: 'section__title' }, g),
      h('div', { class: 'panel' }, items.map((x) => {
        const inputs = x.params.map((p) => ({ p, el: paramInput(p) }));
        const run = (e) => {
          const b = e.currentTarget; b.disabled = true;
          const q = {};
          inputs.forEach(({ p, el }) => { q[p] = p === 'week' ? mondayOf(el.value || today) : el.value; });
          downloadExport(x.name, q).finally(() => { b.disabled = false; });
        };
        return h('div', { class: 'exp-row' },
          h('div', null, h('div', { style: { fontWeight: 600 } }, x.title), x.params.length ? h('div', { class: 'muted small' }, L('Параметры: ', 'Parameters: ') + x.params.map((p) => PARAM_LABEL[p] || p).join(', ')) : null),
          h('div', { class: 'exp-params' }, inputs.map((i) => i.el)),
          btn(L('Скачать', 'Download'), run, { kind: 'primary' }));
      })))),
    h('p', { class: 'muted small', style: { maxWidth: '80ch' } }, L('Защита: ячейки, которые начинаются с =, +, − или @, сохраняются как текст, чтобы таблица не приняла их за формулу.', 'Cells starting with =, +, − or @ are saved as text so a spreadsheet never runs them as formulas.')));
});
