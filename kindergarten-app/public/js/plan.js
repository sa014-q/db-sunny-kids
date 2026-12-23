import {
  h, mount, L, GET, POST, PUT, DEL, qs, openModal, confirmBox, toast, field, input, select, textarea, btn, chip, statusChip, table, panel, emptyState,
  groupChip, lbl, optionsOf, fmtDate, fmtMonth, fmtMoney, fmtNum, todayISO, humanError, stats, stat, csvBtn, errorNotice,
} from './app.js';

const CATS = ['education', 'holiday', 'methodical', 'parents', 'health', 'admin'];
const sessionStorageGet = (k) => { try { return sessionStorage.getItem(k); } catch (_) { return null; } };
const sessionStorageSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) {} };
const curYear = () => { const t = todayISO(); const y = +t.slice(0, 4); return +t.slice(5, 7) >= 9 ? y : y - 1; };

export async function annualPlanView(body, { role }) {
  const admin = role === 'admin' || role === 'methodist';
  const money = role === 'admin' || role === 'accountant';
  let year = curYear();
  let cat = '';
  let mode = admin && sessionStorageGet('planMode') === 'table' ? 'table' : 'months';
  const lookups = admin ? await Promise.all([GET('/api/staff-names'), GET('/api/groups')]) : null;

  const edit = async (it) => {
    const [staff, groups] = lookups;
    const r = await openModal({
      title: it ? L('Мероприятие', 'Event') : L('Новое мероприятие', 'New event'), submitLabel: L('Сохранить', 'Save'),
      build: () => h('div', { class: 'formgrid' },
        field(L('Название', 'Title'), input('title', { required: true, maxlength: 150, value: it && it.title }), { span2: true }),
        field(L('Направление', 'Category'), select('category', optionsOf('planCategory', CATS), { value: it ? it.category : 'education' })),
        field(L('Статус', 'Status'), select('status', optionsOf('planStatus', ['planned', 'done', 'cancelled']), { value: it ? it.status : 'planned' })),
        field(L('С', 'From'), input('start_date', { type: 'date', required: true, value: it ? it.start_date : todayISO() })),
        field(L('По (пусто — один день)', 'To (empty = one day)'), input('end_date', { type: 'date', value: it && it.end_date !== it.start_date ? it.end_date : '' })),
        field(L('Группа', 'Group'), select('group_id', groups.groups.map((g) => ({ value: g.group_id, label: g.group_name })), { blank: L('Весь детский сад', 'Whole kindergarten'), value: it && it.group_id })),
        field(L('Ответственный', 'Responsible'), select('responsible_id', staff.filter((s) => s.is_active).map((s) => ({ value: s.staff_id, label: `${s.full_name} · ${s.position}` })), { blank: '—', value: it && it.responsible_id })),
        field(L('Описание', 'Description'), input('description', { maxlength: 255, value: it && it.description }), { span2: true }),
        field(L('Итог / заметка', 'Result / note'), input('result_note', { maxlength: 255, value: it && it.result_note }), { span2: true })),
      onSubmit: (v) => (it ? PUT(`/api/annual-plan/${it.plan_item_id}`, v) : POST('/api/annual-plan', v)),
    });
    if (r) { toast(L('Сохранено', 'Saved')); load(); }
  };
  const setStatus = async (it, status) => {
    try { await PUT(`/api/annual-plan/${it.plan_item_id}`, { ...it, status }); load(); } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); }
  };
  const remove = async (it) => {
    if (!(await confirmBox({ title: L('Удалить мероприятие?', 'Delete the event?'), text: it.title, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
    try { await DEL(`/api/annual-plan/${it.plan_item_id}`); load(); } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); }
  };

  async function copyYear(d) {
    const yOpts = [0, 1, 2].map((k) => ({ value: year + k, label: `${year + k}/${year + k + 1}` }));
    const r = await openModal({
      title: L('Скопировать годовой план', 'Copy the annual plan'), submitLabel: L('Скопировать', 'Copy'),
      sub: L(`Из ${year}/${year + 1}: ${d.items.filter((i) => i.status !== 'cancelled').length} мероприятий (отменённые не копируются)`, `From ${year}/${year + 1}`),
      build: () => h('div', { class: 'formgrid' },
        field(L('Из учебного года', 'From'), select('from_year', [-1, 0].map((k) => ({ value: year + k, label: `${year + k}/${year + k + 1}` })), { value: year })),
        field(L('В учебный год', 'To'), select('to_year', yOpts, { value: year + 1 })),
        h('div', { class: 'field span2' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'replace' }), L('Сначала удалить то, что уже есть в том году', 'Remove what the target year already has')),
          h('span', { class: 'field__hint' }, L('Даты сдвигаются на год, статус становится «запланировано», итоги не копируются. Ответственный копируется, если ещё работает.', 'Dates move by a year, status becomes planned, results are not copied.')))),
      onSubmit: (v) => POST('/api/annual-plan/copy', { from_year: +v.from_year, to_year: +v.to_year, replace: v.replace }),
    });
    if (r) { toast(L(`Скопировано: ${r.copied}`, `Copied: ${r.copied}`), { detail: r.removed ? L(`Удалено старых: ${r.removed}`, `Removed: ${r.removed}`) : '' }); load(); }
  }

  function parseDate(x) {
    const t = String(x || '').trim();
    let m;
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if ((m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/))) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return null;
  }
  function parseRows(text) {
    const [staff, groups] = lookups;
    const catOf = (x) => { const t = String(x || '').trim().toLowerCase(); return CATS.find((c) => c === t || lbl('planCategory', c).toLowerCase() === t || (t && lbl('planCategory', c).toLowerCase().startsWith(t))) || 'education'; };
    const groupOf = (x) => { const t = String(x || '').trim().toLowerCase(); return t ? (groups.groups.find((g) => g.group_name.toLowerCase() === t) || {}).group_id || null : null; };
    const staffOf = (x) => { const t = String(x || '').trim().toLowerCase(); return t ? (staff.find((s) => s.is_active && s.full_name.toLowerCase().startsWith(t)) || {}).staff_id || null : null; };
    return text.split(/\r?\n/).map((line) => line.split(line.includes('\t') ? '\t' : ';')).filter((c) => c.some((x) => x.trim()))
      .map((c) => {
        const start = parseDate(c[0]);
        if (!start) return null;
        return { start_date: start, end_date: parseDate(c[1]), title: (c[2] || '').trim(), category: catOf(c[3]), group_id: groupOf(c[4]), responsible_id: staffOf(c[5]), description: (c[6] || '').trim() || null, status: 'planned',
          _group: (c[4] || '').trim(), _resp: (c[5] || '').trim() };
      }).filter((r) => r && r.title);
  }
  async function pasteModal() {
    let parsed = [];
    const preview = h('div', { class: 'muted small' }, L('Пока ничего не вставлено', 'Nothing pasted yet'));
    const ta = h('textarea', { class: 'textarea', rows: 8, placeholder: '01.09.2026\t\tДень знаний\tПраздники\t\tИванова\n15.09.2026\t19.09.2026\tНеделя безопасности\tЗдоровье', style: { fontFamily: 'var(--font-code)', fontSize: '13.5px' } });
    ta.addEventListener('input', () => {
      parsed = parseRows(ta.value);
      const miss = parsed.filter((r) => (r._group && !r.group_id) || (r._resp && !r.responsible_id)).length;
      mount(preview, parsed.length
        ? h('div', null, h('b', null, L(`Распознано строк: ${parsed.length}`, `Rows recognised: ${parsed.length}`)),
          miss ? h('div', { class: 'text-bad' }, L(`У ${miss} строк не найдена группа или сотрудник — они будут пустыми.`, `${miss} rows: group or person not found.`)) : null,
          h('ul', { style: { margin: '6px 0 0', paddingLeft: '18px' } }, parsed.slice(0, 5).map((r) => h('li', null, `${fmtDate(r.start_date)}${r.end_date ? '–' + fmtDate(r.end_date) : ''} · ${r.title} · ${lbl('planCategory', r.category)}`)),
            parsed.length > 5 ? h('li', null, '…') : null))
        : L('Не найдено ни одной строки с датой в первой колонке', 'No rows with a date in the first column'));
    });
    const r = await openModal({
      title: L('Вставить мероприятия из таблицы', 'Paste events from a table'), submitLabel: L('Добавить в план', 'Add to the plan'),
      build: () => h('div', null,
        h('p', { class: 'muted', style: { marginTop: 0 } }, L('Скопируйте строки в Excel или Google Таблицах и вставьте сюда. Колонки по порядку: дата начала · дата окончания (можно пусто) · мероприятие · направление · группа · ответственный (фамилия) · описание. Строка заголовков пропускается сама.',
          'Copy rows from a spreadsheet and paste here. Columns: start · end · title · category · group · responsible · description.')),
        ta, h('div', { style: { marginTop: '10px' } }, preview)),
      onSubmit: async () => {
        if (!parsed.length) throw new Error(L('Нечего добавлять: вставьте строки с датой в первой колонке.', 'Nothing to add.'));
        const res = await POST('/api/annual-plan/bulk', { items: parsed.map(({ _group, _resp, ...x }) => x) });
        return res;
      },
    });
    if (r) {
      const bad = r.filter((x) => !x.ok);
      toast(L(`Добавлено: ${r.length - bad.length}`, `Added: ${r.length - bad.length}`), bad.length ? { tone: 'bad', ms: 9000, detail: bad.slice(0, 3).map((x) => `${x.title}: ${humanError({ info: { message: x.error } }).text}`).join('\n') } : {});
      load();
    }
  }

  function planTable(items) {
    const [staff, groups] = lookups;
    const gOpts = groups.groups.map((g) => ({ value: g.group_id, label: g.group_name }));
    const sOpts = staff.filter((s) => s.is_active).map((s) => ({ value: s.staff_id, label: s.full_name }));
    const norm = (it) => ({ start_date: it.start_date || '', end_date: it.end_date && it.end_date !== it.start_date ? it.end_date : '', category: it.category || 'education', title: it.title || '',
      group_id: it.group_id ? String(it.group_id) : '', responsible_id: it.responsible_id ? String(it.responsible_id) : '', status: it.status || 'planned', result_note: it.result_note || '', description: it.description || '' });
    const rows = items.map((it) => ({ id: it.plan_item_id, orig: norm(it), cur: norm(it) }));
    const dirty = (r) => !r.id || JSON.stringify(r.orig) !== JSON.stringify(r.cur);
    const tbody = h('tbody');
    const info = h('span', { class: 'muted' });
    const saveBtn = btn(L('Сохранить изменения', 'Save changes'), () => save(), { kind: 'primary' });
    saveBtn.classList.add('btn--big');
    const refresh = () => {
      const n = rows.filter(dirty).length;
      saveBtn.disabled = !n;
      info.textContent = n ? L(`Изменено строк: ${n}`, `Changed rows: ${n}`) : L('Изменений нет', 'No changes');
      [...tbody.children].forEach((tr, i) => rows[i] && tr.classList.toggle('is-changed', dirty(rows[i])));
    };
    const bind = (r, el, k) => { el.value = r.cur[k]; el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => { r.cur[k] = el.value; refresh(); }); return el; };
    const mk = {
      date: (r, k, req) => bind(r, h('input', { class: 'input', type: 'date', required: req, 'aria-label': k }), k),
      text: (r, k, max, ph) => bind(r, h('input', { class: 'input', type: 'text', maxlength: max, placeholder: ph || '', 'aria-label': k }), k),
      sel: (r, k, opts, blank) => bind(r, select(k, opts, { blank }), k),
    };
    const draw = () => {
      tbody.replaceChildren(...rows.map((r, i) => h('tr', { class: dirty(r) ? 'is-changed' : '' },
        h('td', { style: { minWidth: '150px' } }, mk.date(r, 'start_date', true)),
        h('td', { style: { minWidth: '150px' } }, mk.date(r, 'end_date', false)),
        h('td', { style: { minWidth: '240px' } }, mk.text(r, 'title', 150, L('Мероприятие', 'Event'))),
        h('td', null, mk.sel(r, 'category', optionsOf('planCategory', CATS))),
        h('td', null, mk.sel(r, 'group_id', gOpts, L('Весь сад', 'Whole kindergarten'))),
        h('td', null, mk.sel(r, 'responsible_id', sOpts, '—')),
        h('td', null, mk.sel(r, 'status', optionsOf('planStatus', ['planned', 'done', 'cancelled']))),
        h('td', { style: { minWidth: '180px' } }, mk.text(r, 'result_note', 255, L('Итог', 'Result'))),
        h('td', { class: 'actions' },
          btn('⧉', () => { rows.splice(i + 1, 0, { id: null, orig: null, cur: { ...r.cur, status: 'planned', result_note: '' } }); draw(); refresh(); }, { small: true, kind: 'ghost', title: L('Дублировать строку', 'Duplicate the row') }),
          btn('✕', async () => {
            if (r.id) {
              if (!(await confirmBox({ title: L('Удалить мероприятие?', 'Delete the event?'), text: r.cur.title, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
              try { await DEL(`/api/annual-plan/${r.id}`); } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); return; }
              toast(L('Удалено', 'Deleted'));
            }
            rows.splice(i, 1); draw(); refresh();
          }, { small: true, kind: 'ghost', title: L('Удалить', 'Delete') })))));
    };
    const addRow = () => {
      const last = rows[rows.length - 1];
      rows.push({ id: null, orig: null, cur: norm({ start_date: last ? last.cur.start_date : todayISO(), category: last ? last.cur.category : 'education' }) });
      draw(); refresh();
      const inp = tbody.lastElementChild && tbody.lastElementChild.querySelector('input[type=text]'); if (inp) inp.focus();
    };
    const errBox = h('div');
    async function save() {
      const changed = rows.filter((r) => r.id && dirty(r));
      const fresh = rows.filter((r) => !r.id && r.cur.title.trim());
      const blank = rows.filter((r) => !r.id && !r.cur.title.trim()).length;
      saveBtn.disabled = true;
      const bad = [];
      for (const r of changed) {
        try { await PUT(`/api/annual-plan/${r.id}`, r.cur); r.orig = { ...r.cur }; } catch (e) { bad.push(`${r.cur.title || '—'}: ${humanError(e).text}`); }
      }
      if (fresh.length) {
        try {
          const res = await POST('/api/annual-plan/bulk', { items: fresh.map((r) => r.cur) });
          res.forEach((x, i) => { if (x.ok) { fresh[i].id = x.plan_item_id; fresh[i].orig = { ...fresh[i].cur }; } else bad.push(`${fresh[i].cur.title}: ${humanError({ info: { message: x.error } }).text}`); });
        } catch (e) { bad.push(humanError(e).text); }
      }
      if (bad.length) mount(errBox, h('div', { class: 'notice notice--bad', role: 'alert', style: { marginBottom: '14px' } }, h('strong', null, L('Не сохранилось:', 'Not saved:')), bad.map((t) => h('div', null, t))));
      else { mount(errBox); toast(L('План сохранён', 'Plan saved'), { detail: blank ? L(`Пустых строк без названия пропущено: ${blank}`, `Blank rows skipped: ${blank}`) : '' }); }
      refresh();
    }
    draw(); refresh();
    return h('div', null, errBox,
      h('p', { class: 'muted', style: { margin: '0 0 12px', maxWidth: '80ch' } }, L('Правьте прямо в клетках — изменённые строки подсвечиваются, сохраняются все сразу. ⧉ — копия строки (удобно для повторяющихся мероприятий).', 'Edit right in the cells; changed rows are highlighted and saved together. ⧉ duplicates a row.')),
      h('div', { class: 'panel scroll-x' }, h('table', { class: 'tbl edit-tbl' },
        h('thead', null, h('tr', null, [L('С', 'From'), L('По', 'To'), L('Мероприятие', 'Event'), L('Направление', 'Category'), L('Группа', 'Group'), L('Ответственный', 'Responsible'), L('Статус', 'Status'), L('Итог', 'Result'), ''].map((t) => h('th', null, t)))),
        tbody)),
      h('div', { class: 'savebar' }, saveBtn, info, h('span', { class: 'grow' }), btn(L('+ Строка', '+ Row'), addRow),
        btn(L('Отменить изменения', 'Discard changes'), () => load(), { kind: 'ghost' })));
  }

  async function load() {
    const d = await GET('/api/reports/annual' + qs({ year }));
    const ysel = select('year', [-1, 0, 1].map((k) => ({ value: curYear() + k, label: `${curYear() + k}/${curYear() + k + 1}` })), { value: year });
    ysel.setAttribute('aria-label', L('Учебный год', 'Academic year'));
    ysel.addEventListener('change', () => { year = +ysel.value; load(); });
    const csel = select('cat', optionsOf('planCategory', CATS), { blank: L('Все направления', 'All categories'), value: cat });
    csel.addEventListener('change', () => { cat = csel.value; load(); });
    const items = d.items.filter((it) => !cat || it.category === cat);
    const done = d.items.filter((i) => i.status === 'done').length;
    const cancelled = d.items.filter((i) => i.status === 'cancelled').length;

    const months = [];
    for (let k = 0; k < 12; k++) { const m = new Date(Date.UTC(year, 8 + k, 1)); months.push(`${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, '0')}`); }
    const nowM = todayISO().slice(0, 7);
    const plan = h('div', { class: 'plan' }, months.map((m) => {
      const list = items.filter((i) => i.start_date.slice(0, 7) === m);
      return h('section', { class: 'plan__month' + (m === nowM ? ' is-now' : '') },
        h('h3', { class: 'plan__title' }, fmtMonth(m + '-01'), list.length ? h('span', { class: 'muted small' }, ` · ${list.length}`) : null),
        list.length ? h('ul', { class: 'plan__list' }, list.map((it) => h('li', { class: 'plan__item' + (it.status === 'cancelled' ? ' is-dim' : '') },
          h('div', { class: 'plan__date' }, fmtDate(it.start_date).slice(0, 5), it.end_date !== it.start_date ? `–${fmtDate(it.end_date).slice(0, 5)}` : ''),
          h('div', { class: 'plan__body' },
            h('div', null, h('b', null, it.title), ' ', it.group_name ? groupChip(it.group_name, it.group_id) : null),
            h('div', { class: 'muted small' }, [lbl('planCategory', it.category), it.responsible ? L(`отв. ${it.responsible}`, `by ${it.responsible}`) : '', it.description || ''].filter(Boolean).join(' · ')),
            it.result_note ? h('div', { class: 'small' }, it.result_note) : null),
          h('div', { class: 'plan__side' }, statusChip('planStatus', it.status),
            admin ? h('div', { class: 'plan__acts' },
              it.status === 'planned' && it.start_date <= todayISO() ? btn(L('Проведено', 'Done'), () => setStatus(it, 'done'), { small: true }) : null,
              btn(L('Изменить', 'Edit'), () => edit(it), { small: true, kind: 'ghost' }), btn('✕', () => remove(it), { small: true, kind: 'ghost', title: L('Удалить', 'Delete') })) : null)))) : h('p', { class: 'muted small' }, L('Мероприятий нет', 'No events')));
    }));

    let fin = null;
    if (money && d.months) {
      const sum = (k) => d.months.reduce((s, r) => s + Number(r[k] || 0), 0);
      fin = h('section', { class: 'section' },
        h('div', { class: 'section__head' }, h('h2', { class: 'section__title' }, L('Финансы по месяцам', 'Money by month')),
          h('span', { class: 'section__note' }, L('плановый ФОТ — по штатному расписанию; факт — из ведомостей и счетов', 'planned payroll from the staffing table; actual from payroll and charges'))),
        table({ rows: d.months, cols: [
          { label: L('Месяц', 'Month'), cls: 'nowrap', render: (r) => fmtMonth(r.month_start) },
          { label: L('Мероприятий', 'Events'), cls: 'num', render: (r) => (r.events ? `${r.events_done}/${r.events}` : '—') },
          { label: L('Счетов', 'Charges'), cls: 'num', render: (r) => r.invoices || '—' },
          { label: L('По тарифу', 'At fee'), cls: 'num', render: (r) => (r.invoices ? fmtMoney(r.charged_base) : '—') },
          { label: L('Льготы', 'Benefits'), cls: 'num', render: (r) => (r.discounts > 0 ? `−${fmtMoney(r.discounts)}` : '—') },
          { label: L('Собрано', 'Collected'), cls: 'num', render: (r) => (r.invoices ? h('span', null, fmtMoney(r.collected), h('div', { class: 'muted small' }, L(`из ${fmtMoney(r.charged)}`, `of ${fmtMoney(r.charged)}`))) : '—') },
          { label: L('ФОТ план', 'Payroll plan'), cls: 'num', render: (r) => fmtMoney(r.staffing_fund) },
          { label: L('ФОТ факт', 'Payroll actual'), cls: 'num', render: (r) => (r.payroll_gross > 0 ? fmtMoney(r.payroll_gross) : '—') },
        ],
        foot: h('tr', null, h('td', null, L('Итого', 'Total')), h('td', { class: 'num' }, `${done}/${d.items.length}`), h('td', { class: 'num' }, fmtNum(sum('invoices'))),
          h('td', { class: 'num' }, fmtMoney(sum('charged_base'))), h('td', { class: 'num' }, `−${fmtMoney(sum('discounts'))}`), h('td', { class: 'num' }, fmtMoney(sum('collected'))),
          h('td', { class: 'num' }, fmtMoney(sum('staffing_fund'))), h('td', { class: 'num' }, fmtMoney(sum('payroll_gross')))) }));
    }

    const setMode = (m) => { mode = m; sessionStorageSet('planMode', m); load(); };
    const modeSwitch = admin ? h('div', { style: { display: 'flex', gap: '6px' } },
      btn(L('По месяцам', 'By month'), () => setMode('months'), { kind: mode === 'months' ? 'primary' : '' }),
      btn(L('Таблицей (правка)', 'Table (edit)'), () => setMode('table'), { kind: mode === 'table' ? 'primary' : '' })) : null;
    const toolbar = h('div', { class: 'toolbar' }, modeSwitch, ysel, csel, h('span', { class: 'grow' }),
      csvBtn('annual_plan', () => ({ year })),
      btn(L('Печать', 'Print'), () => window.print()),
      admin ? btn(L('Скопировать год…', 'Copy the year…'), () => copyYear(d)) : null,
      admin ? btn(L('Вставить из Excel…', 'Paste from Excel…'), () => pasteModal()) : null,
      admin && mode === 'months' ? btn(L('Добавить мероприятие', 'Add an event'), () => edit(null), { kind: 'primary' }) : null);
    if (admin && mode === 'table') { mount(body, toolbar, planTable(items)); return; }
    mount(body,
      toolbar,
      stats(stat(fmtNum(d.items.length), L('мероприятий в году', 'events this year')), stat(fmtNum(done), L('проведено', 'done'), { tone: 'ok' }),
        stat(fmtNum(d.items.length - done - cancelled), L('впереди', 'ahead')), cancelled ? stat(fmtNum(cancelled), L('отменено', 'cancelled')) : null),
      h('div', { style: { height: '18px' } }),
      d.items.length ? plan : panel(emptyState(L('План на этот год ещё не составлен', 'No plan for this year yet'), admin ? L('Добавьте мероприятия кнопкой выше.', 'Add events with the button above.') : null)),
      fin);
  }
  await load();
}
