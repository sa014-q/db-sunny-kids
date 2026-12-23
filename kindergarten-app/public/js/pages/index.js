import {
  boot, h, L, GET, mount, btn, section, stat, stats, table, panel, emptyState, groupChip, statusChip, cubbies, link, chip, lbl, icon,
  todayISO, fmtLongDate, fmtMoney, fmtDate, fmtTime, fmtNum, fmtMonth, groupStyle, plural, weekdayOf, MEALS,
} from '../app.js';

const today = todayISO();
const weekend = weekdayOf(today) >= 5;

function greeting(me) {
  const hour = new Date().getHours();
  const hello = hour < 12 ? L('Доброе утро', 'Good morning') : hour < 18 ? L('Добрый день', 'Good afternoon') : L('Добрый вечер', 'Good evening');
  const day = fmtLongDate(today);
  return h('div', { class: 'page-head' }, h('div', { class: 'page-head__text' },
    h('h1', { class: 'page-title' }, me.name ? `${hello}, ${me.name}` : hello),
    h('p', { class: 'page-sub' }, day.charAt(0).toUpperCase() + day.slice(1), weekend ? L(' — выходной день', ' — a day off') : '')));
}

function task({ href, title, text, tone, ic }) {
  return h(href ? 'a' : 'div', { class: 'task' + (tone ? ' task--' + tone : ''), href },
    ic ? h('span', { class: 'task__icon' }, icon(ic)) : null,
    h('span', { class: 'task__title' }, title), text ? h('span', { class: 'task__text' }, text) : null);
}

function rowsList(items, empty) {
  if (!items.length) return panel(emptyState(empty));
  return h('div', { class: 'rows' }, items);
}
const row = (title, meta, side) => h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('div', { class: 'row__title' }, title), meta ? h('div', { class: 'row__meta' }, meta) : null), side || null);

function menuToday(menu) {
  if (!menu || !menu.length) return panel(emptyState(L('На сегодня меню не составлено', 'No menu for today'), weekend ? L('В выходные дети дома.', 'Children stay home at weekends.') : null));
  return rowsList(MEALS.filter((m) => menu.some((d) => d.meal_type === m)).map((m) =>
    row(lbl('meal', m), menu.filter((d) => d.meal_type === m).map((d) => d.dish).join(', '))));
}

function myShifts(d) {
  const list = d.myShifts || [];
  return section(L('Мои смены на неделю', 'My shifts this week'), L('по графику смен', 'from the shift roster'), rowsList(list.map((s) =>
    row(fmtLongDate(s.work_date), `${s.shift_name} ${fmtTime(s.start_time)}–${fmtTime(s.end_time)}${s.group_name ? ' · ' + s.group_name : ''}`,
      s.work_date === today ? chip(L('сегодня', 'today'), 'info') : null)), L('Смен на этой неделе нет (или график не составлен)', 'No shifts this week')));
}

function allergyRows(alerts) {
  return alerts.map((a) => row(a.child_name, `${a.allergen}${a.group_name ? ' · ' + a.group_name : ''}`, statusChip('severity', a.severity)));
}

function teacherHome(d) {
  const groups = d.myGroups || [];
  if (!groups.length) return panel(emptyState(L('Вы пока не назначены в группу', 'You are not assigned to a group yet'), L('Обратитесь к администратору.', 'Please ask the administrator.')));
  const kids = d.myChildren || [];
  const att = d.attendanceToday || [];
  const cards = groups.map((g) => {
    const n = kids.filter((k) => k.group_id === g.group_id).length;
    const marks = att.filter((a) => a.group_name === g.group_name);
    const marked = marks.reduce((s, a) => s + a.n, 0);
    const present = (marks.find((a) => a.status === 'present') || { n: 0 }).n;
    const href = `attendance.html?group=${g.group_id}&date=${today}`;
    if (weekend) return task({ href, ic: 'attendance', title: L(`«${g.group_name}»: сегодня выходной`, `${g.group_name}: day off today`), text: L('Отмечать детей не нужно.', 'No attendance needed.') });
    if (!marked) return task({ href, ic: 'attendance', tone: 'main', title: L(`Отметить детей в группе «${g.group_name}»`, `Take attendance in ${g.group_name}`), text: L(`В группе ${n} ${plural(n, 'ребёнок', 'ребёнка', 'детей')}. Нажмите, чтобы отметить, кто пришёл.`, `${n} children in the group. Tap to mark who came.`) });
    return task({ href, ic: 'attendance', tone: 'done', title: L(`«${g.group_name}»: дети отмечены`, `${g.group_name}: attendance taken`), text: L(`Пришли ${present} из ${marked}. Нажмите, чтобы поправить.`, `${present} of ${marked} came. Tap to change.`) });
  });
  const alerts = d.alerts || [];
  if (alerts.length) cards.push(task({ href: 'meals.html?tab=allergy', ic: 'medical', tone: 'warn', title: L(`Аллергии: ${alerts.length} ${plural(alerts.length, 'ребёнок', 'ребёнка', 'детей')}`, `Allergies: ${alerts.length} children`), text: alerts.slice(0, 3).map((a) => `${a.child_name.split(' ')[1] || a.child_name} — ${a.allergen}`).join(', ') + (alerts.length > 3 ? '…' : '') }));
  cards.push(task({ href: 'children.html', ic: 'children', title: L('Мои дети и родители', 'My children and parents'), text: L('Телефоны родителей и кто может забирать ребёнка.', 'Parents’ phones and who may pick a child up.') }));

  return h('div', null, h('div', { class: 'tasks' }, cards),
    h('div', { class: 'cols section' },
      section(L('Сегодня по расписанию', 'Today’s timetable'), null, (d.scheduleToday || []).length
        ? rowsList(d.scheduleToday.map((s) => row(s.activity, `${fmtTime(s.start_time)}–${fmtTime(s.end_time)}${groups.length > 1 ? ' · ' + s.group_name : ''}${s.teacher ? ' · ' + s.teacher : ''}`)))
        : panel(emptyState(L('Сегодня занятий нет', 'No activities today')))),
      section(L('Меню на сегодня', 'Today’s menu'), null, menuToday(d.menuToday))),
    myShifts(d),
    alerts.length ? section(L('Аллергии в вашей группе', 'Allergies in your group'), L('Не давайте этим детям продукты из списка', 'Do not give these children the listed food'), rowsList(allergyRows(alerts))) : null);
}

function adminHome(d) {
  const groups = d.groups || [];
  const roster = d.roster || [];
  const enrolled = groups.reduce((s, g) => s + g.enrolled, 0);
  const free = groups.reduce((s, g) => s + Math.max(g.free_places, 0), 0);
  const marked = groups.reduce((s, g) => s + g.marked_today, 0);
  const present = groups.reduce((s, g) => s + g.present_today, 0);
  const debt = d.debt ? d.debt.totals : null;

  const attention = [];
  for (const m of d.medBooks || []) {
    const expired = m.medical_book_until && m.medical_book_until < today;
    attention.push(row(h('a', { href: `employee.html?id=${m.staff_id}` }, m.full_name),
      m.medical_book_until ? (expired ? L(`Медкнижка просрочена с ${fmtDate(m.medical_book_until)}`, `Health book expired on ${fmtDate(m.medical_book_until)}`) : L(`Медкнижка действует до ${fmtDate(m.medical_book_until)}`, `Health book valid until ${fmtDate(m.medical_book_until)}`)) : L('Нет медкнижки', 'No health book'),
      chip(expired ? L('просрочена', 'expired') : L('скоро', 'soon'), expired ? 'bad' : 'warn')));
  }
  for (const a of d.staffAway || []) {
    attention.push(row(h('a', { href: `employee.html?id=${a.staff_id}` }, a.staff_name), `${a.position} · ${L('до', 'until')} ${fmtDate(a.end_date)}`, statusChip('leaveType', a.leave_type)));
  }
  if (d.payroll && d.payroll.draft_rows > 0) {
    attention.push(row(h('a', { href: 'payroll.html' }, L(`Зарплата за ${fmtMonth(d.payroll.period_month)}`, `Payroll for ${fmtMonth(d.payroll.period_month)}`)),
      L(`${d.payroll.draft_rows} ${plural(d.payroll.draft_rows, 'строка', 'строки', 'строк')} в черновике, к выплате ${fmtMoney(d.payroll.net_pay)}`, `${d.payroll.draft_rows} draft rows, net ${fmtMoney(d.payroll.net_pay)}`), chip(L('не утверждена', 'not approved'), 'warn')));
  }
  if (d.timesheetToday && d.timesheetToday.absent > 0) {
    attention.push(row(h('a', { href: 'timesheet.html' }, L(`Сегодня прогул: ${d.timesheetToday.absent}`, `Absent today: ${d.timesheetToday.absent}`)), L('Не вышли без причины', 'Did not come without a reason'), chip(L('прогул', 'absent'), 'bad')));
  }
  for (const g of (d.coverage || []).filter((x) => x.on_duty && x.covered_slots < x.total_slots)) {
    attention.push(row(h('a', { href: 'roster.html' }, L(`«${g.group_name}»: смены закрывают не весь день`, `${g.group_name}: shifts do not cover the whole day`)),
      L(`никого нет ${fmtTime(g.gap_from)}–${fmtTime(g.gap_to)}`, `nobody ${fmtTime(g.gap_from)}–${fmtTime(g.gap_to)}`), chip(L('график', 'roster'), 'bad')));
  }
  if (d.staffDocs && (d.staffDocs.incomplete > 0 || d.staffDocs.expiring > 0)) {
    attention.push(row(h('a', { href: 'documents.html?tab=staff' }, L(`Документы сотрудников: неполных папок ${d.staffDocs.incomplete}`, `Staff documents: ${d.staffDocs.incomplete} incomplete`)),
      [d.staffDocs.expired ? L(`просрочено ${d.staffDocs.expired}`, `expired ${d.staffDocs.expired}`) : '', d.staffDocs.expiring ? L(`истекает в течение 30 дней ${d.staffDocs.expiring}`, `expiring ${d.staffDocs.expiring}`) : ''].filter(Boolean).join(', ') || L('не хватает обязательных документов', 'required documents missing'),
      chip(L('документы', 'documents'), d.staffDocs.expired ? 'bad' : 'warn')));
  }
  if (d.docs && d.docs.incomplete > 0) {
    attention.push(row(h('a', { href: 'documents.html?tab=children' }, L(`Неполные папки документов детей: ${d.docs.incomplete}`, `Incomplete children's folders: ${d.docs.incomplete}`)),
      d.docs.expired ? L(`просроченных справок: ${d.docs.expired}`, `expired: ${d.docs.expired}`) : L('не хватает обязательных документов', 'required documents missing'), chip(L('документы', 'documents'), 'warn')));
  }
  if (!weekend) {
    for (const g of groups.filter((x) => x.enrolled > 0 && x.marked_today === 0)) {
      attention.push(row(h('a', { href: `attendance.html?group=${g.group_id}&date=${today}` }, L(`«${g.group_name}»: дети не отмечены`, `${g.group_name}: attendance not taken`)), g.lead_teacher || '', chip(L('сегодня', 'today'), 'warn')));
    }
  }

  return h('div', null,
    stats(
      stat(fmtNum(enrolled), L(`детей в саду, свободно ${free} ${plural(free, 'место', 'места', 'мест')}`, `children, ${free} places free`)),
      stat(weekend ? '—' : `${present}/${marked || 0}`, weekend ? L('выходной, отметок нет', 'day off') : L('пришли сегодня / отмечено', 'came today / marked')),
      stat(debt ? fmtNum(debt.total_debt) : '0', L(`сом долг родителей, ${debt ? debt.debtors : 0} ${plural(debt ? debt.debtors : 0, 'семья', 'семьи', 'семей')}`, `KGS owed by ${debt ? debt.debtors : 0} families`), { tone: debt && debt.total_debt > 0 ? 'bad' : '' }),
      stat(fmtNum(d.collected ? d.collected.amount : 0), L('сом оплачено в этом месяце', 'KGS paid this month'))),
    (() => {
      const t = d.timesheetToday || { expected: 0, marked: 0 };
      const href = 'timesheet.html';
      if (weekend && !t.expected) return null;
      return h('div', { class: 'tasks section' },
        !t.marked ? task({ href, ic: 'timesheet', tone: 'main', title: L('Отметить явку сотрудников', 'Mark staff attendance'), text: L(`По графику сегодня работают ${t.expected}. Нажмите, чтобы отметить, кто вышел.`, `${t.expected} on duty today. Tap to mark who came.`) })
          : task({ href, ic: 'timesheet', tone: t.marked >= t.expected ? 'done' : 'warn', title: L(`Явка сотрудников: отмечено ${t.marked} из ${t.expected}`, `Staff attendance: ${t.marked} of ${t.expected} marked`), text: L(`Опоздали ${t.late}, прогул ${t.absent}. Нажмите, чтобы поправить.`, `Late ${t.late}, absent ${t.absent}. Tap to change.`) }),
        task({ href: 'roster.html', ic: 'roster', title: L('Графики смен', 'Shift rosters'), text: L('Кто в какую смену и с какой группой.', 'Who works which shift with which group.') }));
    })(),
    section(L('Требует внимания', 'Needs attention'), null, rowsList(attention, L('Всё в порядке', 'All good'))),
    section(L('Группы', 'Groups'), null, h('div', { class: 'panel' }, groups.map((g) => h('div', { class: 'groupline stripe', style: groupStyle(g.group_name, g.group_id) },
      h('div', null, h('div', { class: 'groupline__name' }, h('a', { href: `group.html?id=${g.group_id}` }, g.group_name)),
        h('div', { class: 'groupline__meta' }, `${g.lead_teacher || L('нет воспитателя', 'no teacher')} · ${L('кабинет', 'room')} ${g.room || '—'}`)),
      cubbies({ name: g.group_name, id: g.group_id, capacity: g.capacity, roster: roster.filter((r) => r.group_id === g.group_id) }),
      h('div', { class: 'groupline__side' }, link(L('Посещаемость', 'Attendance'), `attendance.html?group=${g.group_id}&date=${today}`, { small: true })))))),
    h('div', { class: 'cols section' },
      section(L('Меню на сегодня', 'Today’s menu'), null, menuToday(d.menuToday)),
      section(L('Аллергии', 'Allergies'), L('тяжёлые сверху', 'severe first'), rowsList(allergyRows((d.alerts || []).slice(0, 6)), L('Нет', 'None')))),
    section(L('Ближайшее по годовому плану', 'Coming up in the annual plan'), null, rowsList((d.events || []).map((e) =>
      row(e.title, `${fmtDate(e.start_date)}${e.end_date !== e.start_date ? '–' + fmtDate(e.end_date) : ''} · ${lbl('planCategory', e.category)}${e.responsible ? ' · ' + e.responsible : ''}`)), L('Ничего не запланировано', 'Nothing planned')),
      link(L('Весь план', 'Whole plan'), 'reports.html?tab=annual', { small: true })));
}

function nurseHome(d) {
  const alerts = d.alerts || [];
  const vacc = d.vaccinesDue || [];
  const checks = d.checkups || [];
  return h('div', null,
    h('div', { class: 'tasks' },
      task({ href: 'medical.html', ic: 'medical', tone: 'main', title: L('Открыть медкарты', 'Open medical records'), text: L(`${d.children ? d.children.n : 0} детей в саду. Найдите ребёнка по фамилии.`, `${d.children ? d.children.n : 0} children. Find a child by surname.`) }),
      task({ ic: 'medical', tone: alerts.some((a) => a.severity === 'severe') ? 'warn' : '', title: L(`Аллергии: ${alerts.length}`, `Allergies: ${alerts.length}`), text: L(`Тяжёлых: ${alerts.filter((a) => a.severity === 'severe').length}`, `Severe: ${alerts.filter((a) => a.severity === 'severe').length}`) }),
      task({ ic: 'schedule', tone: vacc.length ? 'warn' : '', title: L(`Прививки скоро: ${vacc.length}`, `Vaccinations due: ${vacc.length}`), text: L('В ближайшие 45 дней.', 'In the next 45 days.') })),
    section(L('Аллергии', 'Allergies'), L('тяжёлые сверху', 'severe first'), rowsList(alerts.map((a) => row(a.child_name, `${a.allergen} · ${a.group_name}${a.reaction ? ' · ' + a.reaction : ''}`, statusChip('severity', a.severity))), L('Аллергий нет', 'No allergies'))),
    h('div', { class: 'cols section' },
      section(L('Скоро прививка', 'Vaccinations due'), null, rowsList(vacc.map((v) => row(v.child_name, `${v.vaccine_name} · ${v.group_name || ''}`, h('span', { class: 'num' }, fmtDate(v.next_due_date)))), L('В ближайшие 45 дней прививок нет', 'None in the next 45 days'))),
      section(L('Давно не было осмотра', 'Check-up overdue'), null, rowsList(checks.map((c) => row(c.child_name, c.group_name || '', h('span', { class: 'num' }, c.last_checkup_date ? fmtDate(c.last_checkup_date) : L('не было', 'never')))), L('Все осмотрены в этом году', 'Everyone was checked this year')))),
    myShifts(d));
}

function kitchenBlock(rows0, { title, kitchen = true } = {}) {
  const box = h('div');
  const draw = (rows) => {
    const sum = (k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
    const marked = rows.filter((r) => Number(r.not_marked) === 0 && Number(r.enrolled) > 0).length;
    const working = rows.filter((r) => Number(r.enrolled) > 0).length;
    const notMarked = sum('not_marked');
    mount(box,
      kitchen ? stats(
        stat(fmtNum(sum('expected')), L('детей — готовим завтрак и обед', 'children — breakfast and lunch'), { tone: 'ok' }),
        stat(fmtNum(sum('snack')), L('порций полдника', 'snack portions')),
        stat(fmtNum(sum('dinner')), L('порций ужина', 'dinner portions')),
        stat(fmtNum(rows.length), L(`${plural(rows.length, 'группа', 'группы', 'групп')}, в них ${sum('enrolled')} ${plural(sum('enrolled'), 'ребёнок', 'ребёнка', 'детей')}`, `groups, ${sum('enrolled')} children`)))
        : stats(
          stat(fmtNum(sum('present')), L('детей пришли', 'children present'), { tone: 'ok' }),
          stat(fmtNum(sum('absent')), L('нет (болеют, по причине)', 'absent')),
          stat(fmtNum(sum('not_marked')), L('ещё не отмечены', 'not marked yet')),
          stat(fmtNum(rows.length), L(`${plural(rows.length, 'группа', 'группы', 'групп')}, в них ${sum('enrolled')} ${plural(sum('enrolled'), 'ребёнок', 'ребёнка', 'детей')}`, `groups, ${sum('enrolled')} children`))),
      h('p', { class: 'muted', style: { margin: '10px 0 12px' } },
        weekend ? L('Сегодня выходной: детей в саду нет. Цифры — по спискам групп.', 'A day off today: figures are by group lists.')
          : notMarked
            ? L(`Отмечено групп: ${marked} из ${working}. Пока группа не отмечена, считаем, что придут все (${notMarked} ${plural(notMarked, 'ребёнок', 'ребёнка', 'детей')} ещё без отметки) — цифра уточнится, когда воспитатели отметят детей.`,
              `Groups marked: ${marked} of ${working}. Unmarked children are counted as coming.`)
            : L('Все группы отмечены: цифры точные.', 'All groups are marked: the figures are exact.')),
      table({ rows, cols: [
        { label: L('Группа', 'Group'), render: (r) => h('b', null, r.group_name) },
        { label: L('В группе', 'In group'), cls: 'num', render: (r) => r.enrolled },
        { label: L('Пришли', 'Present'), cls: 'num', render: (r) => r.present },
        { label: L('Нет', 'Absent'), cls: 'num', render: (r) => (Number(r.absent) ? chip(String(r.absent), 'warn') : '0') },
        { label: L('Не отмечены', 'Not marked'), cls: 'num', render: (r) => (Number(r.not_marked) ? chip(String(r.not_marked), 'info') : '—') },
        { label: L('Готовить', 'To cook'), cls: 'num', render: (r) => h('b', null, r.expected) },
        { label: L('Полдник / ужин', 'Snack / dinner'), cls: 'num', render: (r) => `${r.snack} / ${r.dinner}` },
        { label: L('В прошлый день были', 'Last day'), cls: 'num', render: (r) => (r.last_day_present === null ? '—' : r.last_day_present) },
      ], foot: h('tr', null, [L('Всего', 'Total'), sum('enrolled'), sum('present'), sum('absent'), sum('not_marked') || '—', h('b', null, String(sum('expected'))), `${sum('snack')} / ${sum('dinner')}`, '']
        .map((x, i) => h('td', { class: i ? 'num' : '' }, typeof x === 'number' ? String(x) : x))) }));
  };
  draw(rows0 || []);
  return section(title || L('Сколько детей сегодня', 'How many children today'), L('без имён, только количество', 'counts only, no names'), box,
    btn(L('Обновить', 'Refresh'), async (e) => { e.currentTarget.disabled = true; try { draw(await GET('/api/kitchen/today')); } finally { e.currentTarget.disabled = false; } }, { small: true }));
}

function cookHome(d) {
  const conflicts = d.conflicts || [];
  return h('div', null,
    kitchenBlock(d.kitchen),
    h('div', { class: 'tasks section' },
      conflicts.length
        ? task({ ic: 'medical', tone: 'warn', title: L(`Сегодня нельзя: ${conflicts.length} ${plural(conflicts.length, 'случай', 'случая', 'случаев')}`, `Not allowed today: ${conflicts.length}`), text: L('Список ниже: кому какое блюдо заменить.', 'See below which dish to replace for whom.') })
        : task({ ic: 'medical', tone: 'done', title: L('Сегодня конфликтов с аллергиями нет', 'No allergy conflicts today') }),
      task({ href: 'meals.html', ic: 'meals', tone: 'main', title: L('Меню на неделю', 'Weekly menu'), text: L('Посмотреть и составить меню.', 'View and plan the menu.') }),
      task({ href: 'food.html', ic: 'food', title: L('Закупка на неделю', 'This week’s purchase'), text: L('По группам продуктов; молочка — 2 поставки в неделю.', 'By product groups; dairy twice a week.') })),
    h('div', { class: 'cols section' },
      section(L('Меню на сегодня', 'Today’s menu'), null, menuToday(d.menuToday)),
      section(L('Кому какое блюдо нельзя', 'Who must not get which dish'), null, conflicts.length
        ? rowsList(conflicts.map((c) => row(c.child_name, `${lbl('meal', c.meal_type)}: ${c.dish} · ${c.allergen} · ${c.group_name}`, statusChip('severity', c.severity))))
        : panel(emptyState(L('Всем детям можно всё из сегодняшнего меню', 'Every child may eat everything on today’s menu'))))),
    section(L('Аллергии детей в саду', 'Children’s allergies'), null, table({
      rows: d.allergenCounts || [], cols: [
        { label: L('Аллерген', 'Allergen'), render: (r) => r.allergen }, { label: L('Детей', 'Children'), cls: 'num', render: (r) => r.n },
        { label: L('Из них тяжёлых', 'Severe'), cls: 'num', render: (r) => (r.severe ? chip(String(r.severe), 'bad') : '0') }] })),
    myShifts(d));
}

function methodistHome(d) {
  const events = d.events || [];
  const overdue = d.overdue || [];
  const qual = d.qualification || [];
  const QS = { expired: [L('просрочено', 'expired'), 'bad'], missing: [L('нет', 'missing'), 'bad'], expiring: [L('скоро истекает', 'expiring'), 'warn'] };
  return h('div', null,
    h('div', { class: 'tasks' },
      task({ href: 'plan.html', ic: 'plan', tone: 'main', title: L('Годовой план', 'Annual plan'), text: L('Правка таблицей, вставка из Excel, копия на следующий год.', 'Edit as a table, paste from Excel, copy to next year.') }),
      task({ href: 'schedule.html', ic: 'schedule', title: L('Расписание занятий', 'Timetable'), text: L('Занятия групп, виды занятий, копирование недели.', 'Group activities, kinds, copying a week.') }),
      overdue.length
        ? task({ href: 'plan.html', ic: 'plan', tone: 'warn', title: L(`Не отмечено проведённым: ${overdue.length}`, `Not marked as done: ${overdue.length}`), text: L('Прошедшие мероприятия со статусом «запланировано».', 'Past events still “planned”.') })
        : task({ ic: 'plan', tone: 'done', title: L('Все прошедшие мероприятия отмечены', 'All past events are marked') })),
    kitchenBlock(d.kitchen, { title: L('Посещаемость сегодня', 'Attendance today'), kitchen: false }),
    h('div', { class: 'cols section' },
      section(L('Ближайшие мероприятия', 'Coming up'), L('30 дней', '30 days'), rowsList(events.map((e) =>
        row(e.title, `${fmtDate(e.start_date)}${e.end_date !== e.start_date ? '–' + fmtDate(e.end_date) : ''} · ${lbl('planCategory', e.category)}${e.group_name ? ' · ' + e.group_name : ''}${e.responsible ? ' · ' + e.responsible : ''}`,
          statusChip('planStatus', e.status))), L('Ничего не запланировано', 'Nothing planned'))),
      section(L('Повышение квалификации педагогов', 'Teachers’ qualification'), L('раз в 3 года', 'every 3 years'), rowsList(qual.map((q) =>
        row(q.staff_name, `${q.position}${q.valid_until ? ' · ' + L('до ', 'until ') + fmtDate(q.valid_until) : ''}`, chip(...QS[q.doc_status]))), L('У всех педагогов удостоверения в порядке', 'Everyone is fine')))),
    overdue.length ? section(L('Прошли, но не отмечены', 'Past, not marked'), null, rowsList(overdue.map((e) => row(e.title, `${fmtDate(e.end_date)}${e.responsible ? ' · ' + e.responsible : ''}`)))) : null,
    myShifts(d));
}

function accountantHome(d) {
  const t = d.debt ? d.debt.totals : { debtors: 0, total_debt: 0, overdue_debt: 0 };
  const pay = (d.payroll || [])[0];
  return h('div', null,
    stats(
      stat(fmtNum(d.collected ? d.collected.amount : 0), L('сом оплачено в этом месяце', 'KGS paid this month'), { tone: 'ok' }),
      stat(fmtNum(t.total_debt), L(`сом долг, ${t.debtors} ${plural(t.debtors, 'семья', 'семьи', 'семей')}`, `KGS owed by ${t.debtors} families`), { tone: t.total_debt > 0 ? 'bad' : '' }),
      pay ? stat(fmtNum(pay.net_pay), L(`сом зарплата к выплате за ${fmtMonth(pay.period_month)}`, `KGS net payroll for ${fmtMonth(pay.period_month)}`)) : null),
    h('div', { class: 'tasks section' },
      task({ href: 'finance.html', ic: 'finance', tone: 'main', title: L('Принять оплату от родителей', 'Take a payment from parents'), text: L('Найдите ребёнка и внесите сумму.', 'Find the child and enter the amount.') }),
      task({ href: 'finance.html?tab=debtors', ic: 'reports', title: L('Должники', 'Debtors'), text: L(`${t.debtors} ${plural(t.debtors, 'семья', 'семьи', 'семей')}, просрочено ${fmtMoney(t.overdue_debt)}`, `${t.debtors} families, ${fmtMoney(t.overdue_debt)} overdue`) }),
      pay ? task({ href: 'payroll.html', ic: 'payroll', tone: pay.approved_rows > 0 ? 'warn' : '', title: L('Зарплата сотрудникам', 'Staff payroll'),
        text: pay.approved_rows > 0 ? L(`Утверждено к выплате: ${pay.approved_rows}`, `Approved, waiting for payment: ${pay.approved_rows}`) : pay.draft_rows > 0 ? L('Ведомость ещё не утверждена администратором.', 'Not approved by the administrator yet.') : L('Всё выплачено.', 'Everything is paid.') }) : null),
    h('div', { class: 'cols section' },
      section(L('Самые большие долги', 'Largest debts'), null, rowsList(((d.debt && d.debt.rows) || []).map((r) => row(r.child_name, `${r.group_name || ''} · ${r.contact_phone || ''}`, h('b', { class: 'num' }, fmtMoney(r.total_debt)))), L('Долгов нет', 'No debts'))),
      section(L('Последние платежи', 'Latest payments'), null, rowsList((d.recent || []).map((p) => row(p.child_name, `${fmtDate(p.payment_date)} · ${lbl('method', p.method)}`, p.status === 'cancelled' ? chip(L('отменён', 'cancelled')) : h('b', { class: 'num' }, fmtMoney(p.amount)))), L('Платежей пока нет', 'No payments yet')))),
    myShifts(d));
}

boot('index', async ({ me, main }) => {
  const d = await GET('/api/dashboard');
  const build = { admin: adminHome, teacher: teacherHome, nurse: nurseHome, cook: cookHome, accountant: accountantHome, methodist: methodistHome }[me.role];
  const errs = Object.values(d.errors || {});
  main.append(...[greeting(me), errs.length ? h('div', { class: 'notice notice--bad', style: { marginBottom: '16px' } }, errs.join('; ')) : null, build(d)].filter(Boolean));
});
