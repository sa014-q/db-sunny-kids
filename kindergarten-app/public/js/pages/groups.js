import { boot, h, mount, L, GET, pageHead, section, table, panel, emptyState, btn, link, chip, groupChip, cubbies, lbl, fmtDate, groupStyle, plural, csvBtn, toast } from '../app.js';
import { assignTeacherModal } from '../views.js';
import { dictModal } from '../dicts.js';

boot('groups', async ({ main, role }) => {
  if (role === 'teacher') {
    const mine = await GET('/api/groups');
    main.append(pageHead({ title: L('Моя группа', 'My group'), sub: L('Группы, где вы назначены воспитателем.', 'Groups where you are assigned as a teacher.') }),
      mine.length ? table({
        rows: mine, cols: [
          { label: L('Группа', 'Group'), render: (r) => h('a', { href: `group.html?id=${r.group_id}` }, groupChip(r.group_name, r.group_id)) },
          { label: L('Кабинет', 'Room'), render: (r) => r.room || '—' }, { label: L('Роль', 'Role'), render: (r) => lbl('teacherRole', r.role) },
          { label: '', cls: 'actions', render: (r) => link(L('Состав', 'Roster'), `group.html?id=${r.group_id}`, { small: true }) }] })
        : panel(emptyState(L('Вы пока не назначены ни в одну группу', 'You are not assigned to any group yet'))));
    return;
  }
  async function render() {
    const [{ groups, roster }, transfers, raw] = await Promise.all([GET('/api/groups'), GET('/api/transfers'), GET('/api/dict/groups')]);
    const editGroup = async (id) => { const r = raw.find((x) => x.id === id); if (await dictModal('groups', r || null)) { toast(r ? L('Группа сохранена', 'Group saved') : L('Группа добавлена', 'Group added')); render(); } };
    const inactive = raw.filter((r) => !Number(r.is_active));
    const working = groups.filter((g) => !inactive.some((r) => r.id === g.group_id));
    const list = h('div', { class: 'panel' }, working.map((g) => h('div', { class: 'groupline stripe', style: groupStyle(g.group_name, g.group_id) },
      h('div', null,
        h('div', { class: 'groupline__name' }, h('a', { href: `group.html?id=${g.group_id}` }, g.group_name)),
        h('div', { class: 'groupline__meta' }, `${L('Кабинет', 'Room')} ${g.room || '—'} · ${g.age_range} ${L('лет', 'y.o.')}`, h('br'),
          `${L('Ведущий', 'Lead')}: ${g.lead_teacher || '—'}`, g.assistants ? h('br') : null, g.assistants ? `${L('Помощники', 'Assistants')}: ${g.assistants}` : null)),
      cubbies({ name: g.group_name, id: g.group_id, capacity: g.capacity, roster: roster.filter((r) => r.group_id === g.group_id) }),
      h('div', { class: 'groupline__side' },
        btn(L('Назначить воспитателя', 'Assign teacher'), async () => { if (await assignTeacherModal(g)) render(); }, { small: true }),
        btn(L('Изменить группу', 'Edit the group'), () => editGroup(g.group_id), { small: true }),
        link(L('Список детей', 'Children'), `group.html?id=${g.group_id}`, { small: true })))));
    mount(main,
      pageHead({ title: L('Группы', 'Groups'), sub: L('Каждая клеточка — место в группе, закрашенные заняты. Записать ребёнка сверх нормы нельзя: база данных не даст.', 'Each cell is a place in the group, filled ones are taken. The database does not allow enrolling beyond capacity.'),
        actions: [csvBtn('groups'), csvBtn('enrollments', {}, L('Зачисления CSV', 'Enrolments CSV')), btn(L('Добавить группу', 'Add a group'), () => editGroup(null), { kind: 'primary' })] }),
      list,
      inactive.length ? section(L('Не работают', 'Not running'), L('группы с историей не удаляются, их выключают', 'groups with history are switched off, not deleted'), table({
        rows: inactive, cols: [
          { label: L('Группа', 'Group'), render: (r) => r.name }, { label: L('Возраст', 'Age'), render: (r) => `${r.min_age_years}–${r.max_age_years}` },
          { label: L('Мест', 'Places'), cls: 'num', render: (r) => r.capacity }, { label: L('Кабинет', 'Room'), render: (r) => r.room || '—' },
          { label: '', cls: 'actions', render: (r) => btn(L('Изменить / включить', 'Edit / switch on'), () => editGroup(r.id), { small: true }) }] })) : null,
      section(L('Переводы между группами', 'Transfers between groups'), L('история не редактируется', 'the history cannot be edited'), table({
        rows: transfers, empty: L('Переводов пока не было', 'No transfers yet'),
        cols: [
          { label: L('Дата', 'Date'), render: (r) => fmtDate(r.transfer_date) }, { label: L('Ребёнок', 'Child'), render: (r) => r.child_name },
          { label: L('Из группы', 'From'), render: (r) => groupChip(r.from_group) }, { label: L('В группу', 'To'), render: (r) => groupChip(r.to_group) },
          { label: L('Причина', 'Reason'), render: (r) => r.reason || '' }, { label: L('Кто выполнил', 'Done by'), render: (r) => r.performed_by },
        ] })));
  }
  await render();
});
