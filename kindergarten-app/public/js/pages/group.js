import { boot, h, mount, L, GET, params, pageHead, btn, link, panel, emptyState, todayISO } from '../app.js';
import { groupReport, assignTeacherModal } from '../views.js';

boot('group', async ({ main, role }) => {
  const id = params().get('id');
  if (!id) { location.replace('groups.html'); return; }
  const crumb = h('div', { class: 'breadcrumb' }, h('a', { href: 'groups.html' }, '← ' + (role === 'teacher' ? L('Моя группа', 'My group') : L('Группы', 'Groups'))));
  async function render() {
    const data = await GET(`/api/groups/${id}`);
    if (!data.overview) { mount(main, crumb, panel(emptyState(L('Группа не найдена или недоступна', 'Group not found or not available')))); return; }
    const g = data.overview;
    document.title = `${g.group_name} · Sunny Kids`;
    const actions = [link(L('Посещаемость', 'Attendance'), `attendance.html?group=${g.group_id}&date=${todayISO()}`, { kind: 'primary' }), link(L('Расписание', 'Schedule'), `schedule.html?group=${g.group_id}`)];
    if (role === 'admin') actions.push(btn(L('Назначить воспитателя', 'Assign teacher'), async () => { if (await assignTeacherModal(g)) render(); }), btn(L('Печать', 'Print'), () => window.print()));
    mount(main, crumb, pageHead({ title: g.group_name, sub: role === 'admin' ? L('Отчёт по группе: состав и воспитатели (sp_report_group).', 'Group report: roster and teachers (sp_report_group).') : L('Состав вашей группы.', 'Roster of your group.'), actions }),
      groupReport(data, { teachers: role === 'admin' }));
  }
  await render();
});
