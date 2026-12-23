import {
  h, mount, L, GET, POST, qs, btn, chip, fmtMonth, todayISO, weekdayOf, toast, errorNotice, humanError, pickMenu, csvBtn,
} from './app.js';

const MARKS = [
  { value: 'present', code: '✓', label: L('Был', 'Present') },
  { value: 'sick', code: L('Б', 'S'), label: L('Болеет', 'Sick') },
  { value: 'excused', code: L('П', 'E'), label: L('Не был, есть причина', 'Absent, excused') },
  { value: 'unexcused', code: L('Н', 'U'), label: L('Не был без причины', 'Absent, no reason'), tone: 'bad' },
];
const CODE = Object.fromEntries(MARKS.map((m) => [m.value, m.code]));
const NAME = Object.fromEntries(MARKS.map((m) => [m.value, m.label]));

export async function attendanceMonth(body, { groupId, month, groupName }) {
  mount(body, h('div', { class: 'loading' }, L('Загрузка…', 'Loading…')));
  let data;
  try { data = await GET('/api/attendance/month' + qs({ group: groupId, month })); } catch (e) { mount(body, errorNotice(e)); return; }
  const [y, m] = month.split('-').map(Number);
  const nDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = Array.from({ length: nDays }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const today = todayISO();
  const marks = new Map(data.marks.map((x) => [`${x.child_id}|${x.d}`, x]));
  const kids = data.children.map((c) => ({ ...c, from: String(c.d_from).slice(0, 10), to: String(c.d_to).slice(0, 10) }));
  const inside = (k, d) => d >= k.from && d <= k.to;
  const editable = (k, d) => inside(k, d) && d <= today;

  const cellOf = new Map();
  const totalOf = new Map();
  const footOf = new Map();

  const paintCell = (k, d) => {
    const td = cellOf.get(`${k.child_id}|${d}`); if (!td) return;
    const mk = marks.get(`${k.child_id}|${d}`);
    td.className = 'ts-d has-cell' + (weekdayOf(d) >= 5 ? ' is-we' : '') + (d === today ? ' is-today' : '') + (mk ? ` ts-${mk.status === 'present' ? 'ok' : mk.status}` : '');
    const b = td.firstChild;
    b.textContent = mk ? CODE[mk.status] : '';
    b.title = `${k.child_name}, ${d.slice(8)}.${d.slice(5, 7)}: ` + (mk ? [NAME[mk.status], mk.arrival ? L('пришёл ', 'in ') + mk.arrival : '', mk.note].filter(Boolean).join(' · ') : L('нет отметки', 'no mark'));
    b.setAttribute('aria-label', b.title);
  };
  const paintTotals = (k) => {
    const t = { present: 0, sick: 0, absent: 0 };
    for (const d of days) { const mk = marks.get(`${k.child_id}|${d}`); if (mk) t[mk.status === 'present' ? 'present' : mk.status === 'sick' ? 'sick' : 'absent']++; }
    const [a, b, c] = totalOf.get(k.child_id);
    a.textContent = t.present; b.textContent = t.sick || '—'; mount(c, t.absent ? chip(String(t.absent), 'warn') : '—');
  };
  const paintFoot = (d) => {
    const td = footOf.get(d); if (!td) return;
    const n = kids.filter((k) => (marks.get(`${k.child_id}|${d}`) || {}).status === 'present').length;
    td.textContent = n || '';
  };

  async function put(list) {
    if (!list.length) return;
    const tds = list.map((it) => cellOf.get(`${it.k.child_id}|${it.d}`));
    tds.forEach((td) => td.classList.add('is-busy'));
    const items = list.map(({ k, d, status }) => {
      const old = marks.get(`${k.child_id}|${d}`) || {};
      return { child_id: k.child_id, date: d, status, arrival: old.arrival || null, departure: old.departure || null, note: old.note || null };
    });
    try {
      const res = await POST('/api/attendance/cells', { group_id: groupId, items });
      const bad = [];
      res.forEach((r, i) => {
        const { k, d, status } = list[i];
        if (r.ok) marks.set(`${k.child_id}|${d}`, { ...(marks.get(`${k.child_id}|${d}`) || {}), child_id: k.child_id, d, status });
        else bad.push(`${k.child_name}, ${d.slice(8)}: ${humanError({ info: { message: r.error } }).text}`);
      });
      new Set(list.map((x) => x.k)).forEach((k) => { list.filter((x) => x.k === k).forEach((x) => paintCell(k, x.d)); paintTotals(k); });
      new Set(list.map((x) => x.d)).forEach(paintFoot);
      if (bad.length) toast(L('Не всё сохранилось', 'Not everything was saved'), { tone: 'bad', detail: bad.slice(0, 4).join('\n'), ms: 9000 });
      else if (list.length > 1) toast(L(`Отмечено: ${list.length}`, `Marked: ${list.length}`));
    } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); }
    tds.forEach((td) => td.classList.remove('is-busy'));
  }

  const cellMenu = async (k, d, anchor) => {
    const v = await pickMenu(anchor, MARKS, `${k.child_name} · ${Number(d.slice(8))} ${fmtMonth(month + '-01').split(' ')[0].toLowerCase()}`);
    if (v && (marks.get(`${k.child_id}|${d}`) || {}).status !== v) put([{ k, d, status: v }]);
  };
  const dayMenu = async (d, anchor) => {
    const open = kids.filter((k) => editable(k, d));
    const unmarked = open.filter((k) => !marks.has(`${k.child_id}|${d}`));
    const v = await pickMenu(anchor, [
      { value: 'fill', code: '✓', label: L(`«Был» всем без отметки (${unmarked.length})`, `Present for unmarked (${unmarked.length})`) },
      { value: 'all', code: '✓', label: L(`«Был» всем (${open.length})`, `Present for everyone (${open.length})`) },
    ], L(`${Number(d.slice(8))}-е число`, `Day ${Number(d.slice(8))}`));
    if (v === 'fill') put(unmarked.map((k) => ({ k, d, status: 'present' })));
    if (v === 'all') put(open.filter((k) => (marks.get(`${k.child_id}|${d}`) || {}).status !== 'present').map((k) => ({ k, d, status: 'present' })));
  };

  const move = (td, dr, dc) => {
    const tr = td.parentElement;
    const col = [...tr.children].indexOf(td);
    let row = tr;
    let target = null;
    for (let i = 0; i < 60 && !target; i++) {
      if (dr) row = dr > 0 ? row.nextElementSibling : row.previousElementSibling;
      if (!row) return;
      let c = col + (dr ? 0 : dc * (i + 1));
      const cand = row.children[c];
      if (!cand) return;
      if (cand.firstChild && cand.firstChild.tagName === 'BUTTON' && !cand.firstChild.disabled) target = cand.firstChild;
      if (dr) break;
    }
    if (target) target.focus();
  };
  const onKey = (e, k, d) => {
    const td = e.currentTarget.parentElement;
    const keys = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    if (keys[e.key]) { e.preventDefault(); move(td, ...keys[e.key]); return; }
    const n = { 1: 'present', 2: 'sick', 3: 'excused', 4: 'unexcused' }[e.key];
    if (n) { e.preventDefault(); if ((marks.get(`${k.child_id}|${d}`) || {}).status !== n) put([{ k, d, status: n }]); move(td, 0, 1); }
  };

  const head = h('tr', null,
    h('th', { class: 'sticky' }, L('Ребёнок', 'Child')),
    h('th', { class: 'num' }, L('Был', 'Pres.')), h('th', { class: 'num' }, L('Болел', 'Sick')), h('th', { class: 'num' }, L('Пропуски', 'Absent')),
    days.map((d) => h('th', { class: 'ts-d' + (weekdayOf(d) >= 5 ? ' is-we' : '') + (d === today ? ' is-today' : '') },
      d <= today ? h('button', { type: 'button', title: L('Отметить всех за этот день', 'Mark the whole day'), onclick: (e) => dayMenu(d, e.currentTarget) }, String(Number(d.slice(8)))) : String(Number(d.slice(8))))));
  const rows = kids.map((k) => {
    const tot = [h('td', { class: 'num' }), h('td', { class: 'num' }), h('td', { class: 'num' })];
    totalOf.set(k.child_id, tot);
    return h('tr', null,
      h('td', { class: 'nowrap sticky' }, h('a', { href: `child.html?id=${k.child_id}` }, k.child_name)),
      tot,
      days.map((d) => {
        if (!inside(k, d)) return h('td', { class: 'ts-d is-off', title: L('Не был зачислен в группу', 'Not enrolled') }, '');
        if (d > today) return h('td', { class: 'ts-d ts-future' + (weekdayOf(d) >= 5 ? ' is-we' : '') }, '');
        const b = h('button', { type: 'button', class: 'ts-cell', onclick: (e) => cellMenu(k, d, e.currentTarget), onkeydown: (e) => onKey(e, k, d) });
        const td = h('td', { class: 'ts-d has-cell' }, b);
        cellOf.set(`${k.child_id}|${d}`, td);
        return td;
      }));
  });
  const foot = h('tr', null, h('td', { class: 'sticky', style: { textAlign: 'left' } }, L('Пришли', 'Present')), h('td', { colspan: 3 }),
    days.map((d) => { const td = h('td', { class: 'ts-d' + (weekdayOf(d) >= 5 ? ' is-we' : '') }); footOf.set(d, td); return td; }));

  mount(body,
    h('div', { class: 'print-only' }, h('h2', null, L(`Табель посещаемости · ${groupName} · ${fmtMonth(month + '-01')}`, `Attendance · ${groupName} · ${fmtMonth(month + '-01')}`))),
    h('div', { class: 'legend' }, MARKS.map((x) => h('span', null, h('b', { class: `ts-code ts-${x.value === 'present' ? 'ok' : x.value}` }, x.code), ' ', x.label)),
      h('span', { class: 'muted' }, L('Клик по клетке — выбрать отметку; клик по числу — отметить весь день. С клавиатуры: стрелки и цифры 1–4.', 'Click a cell to mark it; click a day number to mark the whole day. Keyboard: arrows and 1–4.'))),
    kids.length
      ? h('div', { class: 'panel scroll-x' }, h('table', { class: 'tbl ts' }, h('thead', null, head), h('tbody', null, rows), h('tfoot', null, foot)))
      : h('div', { class: 'notice notice--info' }, L('В этом месяце в группе не было детей.', 'No children in this group this month.')));
  kids.forEach((k) => { days.forEach((d) => paintCell(k, d)); paintTotals(k); });
  days.forEach(paintFoot);
}

export const attendanceMonthCsv = (groupId, month) => csvBtn('attendance_month', () => ({ group: groupId, month }));
export const printBtn = () => btn(L('Печать', 'Print'), () => window.print());
