import {
  boot, h, mount, L, GET, params, pageHead, section, table, panel, emptyState, btn, link, chip, groupChip, statusChip, lbl, fmtDate, plural, isAdmin, ApiError, errorNotice, loading,
} from '../app.js';
import { editChildModal, deleteChild, parentsEditor, benefitsSection, servicesSection, documentsSection } from '../childx.js';
import { childReport, parentsTable, enrollModal, transferModal, withdrawModal, addParentModal } from '../views.js';

boot('child', async ({ main, role }) => {
  const id = params().get('id');
  if (!id) { location.replace(role === 'teacher' ? 'children.html' : 'children.html'); return; }
  const crumb = h('div', { class: 'breadcrumb' }, h('a', { href: 'children.html' }, '← ' + (role === 'teacher' ? L('Мои дети', 'My children') : L('Дети', 'Children'))));

  async function render() {
    const data = await GET(`/api/children/${id}`);
    const c = data.card;
    if (!c) { mount(main, crumb, panel(emptyState(L('Ребёнок не найден или недоступен', 'Child not found or not available'), L('Возможно, он не из вашей группы.', 'Perhaps he or she is not in your group.')))); return; }
    document.title = `${c.child_name} · Sunny Kids`;

    if (role === 'teacher') {
      mount(main, crumb,
        pageHead({ title: c.child_name, sub: `${c.age_years} ${plural(c.age_years, L('год', 'year'), L('года', 'years'), L('лет', 'years'))} · ${lbl('gender', c.gender)}`, actions: [link(L('Отметить посещаемость', 'Mark attendance'), `attendance.html?group=${c.group_id}`, { kind: 'primary' })] }),
        h('div', { class: 'panel panel--pad' }, h('dl', { class: 'kv' }, h('dt', null, L('Группа', 'Group')), h('dd', null, groupChip(c.group_name, c.group_id)), h('dt', null, L('Дата рождения', 'Born')), h('dd', null, fmtDate(c.birth_date)))),
        section(L('Родители и телефоны', 'Parents and phones'), L('для связи и передачи ребёнка', 'for contact and pick-up'), parentsTable(data.parents)),
        section(L('Аллергии', 'Allergies'), null, table({
          rows: data.allergies, empty: L('Аллергий не отмечено', 'No allergies recorded'),
          cols: [{ label: L('Аллерген', 'Allergen'), render: (r) => r.allergen }, { label: L('Тяжесть', 'Severity'), render: (r) => statusChip('severity', r.severity) }, { label: L('Реакция', 'Reaction'), render: (r) => r.reaction || '' }] })));
      return;
    }

    const cur = { child_id: c.child_id, child_name: c.child_name, group_id: data.history.find((e) => !e.end_date)?.group_id, group_name: c.current_group };
    const enrolled = !!c.current_group;
    const after = (r) => { if (r) render(); };
    const actions = [btn(L('Редактировать', 'Edit'), async () => after(await editChildModal(id)))];
    if (c.status === 'active') {
      actions.push(enrolled ? btn(L('Перевести', 'Transfer'), async () => after(await transferModal(await withGroupId(cur))), { kind: 'primary' }) : btn(L('Зачислить в группу', 'Enrol in a group'), async () => after(await enrollModal(cur)), { kind: 'primary' }));
      actions.push(btn(L('Выбыл', 'Leaves'), async () => after(await withdrawModal(cur)), { kind: 'danger' }));
    }
    actions.push(link(L('Медкарта', 'Medical record'), `medical.html?id=${c.child_id}`), btn(L('Печать', 'Print'), () => window.print()));
    const reload = () => render();
    const [parentsBox, benefitsBox, servicesBox, docsBox, edit] = await Promise.all([
      parentsEditor(id, reload, btn(L('Добавить родителя', 'Add a parent'), async () => after(await addParentModal(cur)), { small: true, kind: 'primary' })),
      benefitsSection(id, reload), servicesSection(id, reload), documentsSection(id, reload), GET(`/api/children/${id}/edit`)]);
    if (edit.child && edit.child.can_delete) actions.push(btn(L('Удалить карточку', 'Delete'), async () => { if (await deleteChild(id, c.child_name)) location.href = 'children.html'; }, { kind: 'ghost' }));
    mount(main, crumb, pageHead({ title: c.child_name, sub: h('span', null, statusChip('childStatus', c.status), ' ', c.current_group ? groupChip(c.current_group) : ''), actions }),
      childReport(data, { parents: false }), parentsBox, benefitsBox, servicesBox, docsBox);
    if (params().get('enroll') === '1' && !enrolled && c.status === 'active') { history.replaceState(null, '', `child.html?id=${id}`); after(await enrollModal(cur)); }
  }
  async function withGroupId(cur2) {
    if (cur2.group_id || !cur2.group_name) return cur2;
    const g = await GET('/api/groups');
    const hit = g.groups.find((x) => x.group_name === cur2.group_name);
    return { ...cur2, group_id: hit && hit.group_id };
  }
  await render();
});
