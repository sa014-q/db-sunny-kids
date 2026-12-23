import {
  boot, h, mount, L, GET, POST, PUT, DEL, params, humanError, csvBtn, qs, pageHead, panel, emptyState, btn, field, input, select, openModal, confirmBox, toast, lbl, fmtTime, groupStyle, todayISO,
  weekdayOf, WEEKDAYS, optionsOf,
} from '../app.js';

import { dictDialog } from '../dicts.js';

const CATS = ['class', 'meal', 'rest', 'walk', 'play'];

boot('schedule', async ({ main, role }) => {
  const admin = role === 'admin' || role === 'methodist';
  const g = await GET('/api/groups');
  const groups = admin ? g.groups : g;
  if (!groups.length) { main.append(pageHead({ title: L('Расписание', 'Schedule') }), panel(emptyState(L('Нет доступных групп', 'No groups available')))); return; }
  let groupId = Number(params().get('group'));
  if (!groups.some((x) => x.group_id === groupId)) groupId = groups[0].group_id;
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const grid = h('div');
  const todayIdx = weekdayOf(todayISO());

  const drawTabs = () => mount(tabs, groups.map((x) => h('button', { class: 'tab tab--group', role: 'tab', type: 'button', 'aria-selected': x.group_id === groupId ? 'true' : 'false', style: groupStyle(x.group_name, x.group_id),
    onclick: () => { groupId = x.group_id; history.replaceState(null, '', `schedule.html?group=${groupId}`); drawTabs(); load(); } }, x.group_name)));

  async function load() {
    const rows = await GET('/api/schedule' + qs({ group: groupId }));
    const days = rows.some((r) => r.weekday > 5) ? 7 : 5;
    const gname = (groups.find((x) => x.group_id === groupId) || {}).group_name;
    const cols = Array.from({ length: days }, (_, i) => {
      const slots = rows.filter((r) => r.weekday === i + 1);
      return h('div', { class: 'day' + (i === todayIdx ? ' is-today' : '') },
        h('div', { class: 'day__head' }, h('span', null, WEEKDAYS[i]), i === todayIdx ? h('span', { class: 'small' }, L('сегодня', 'today')) : null),
        slots.length ? slots.map((r) => h('div', { class: 'slot cat-' + r.category },
          h('div', { class: 'slot__time' }, `${fmtTime(r.start_time)}–${fmtTime(r.end_time)}`), h('div', { class: 'slot__act' }, r.activity), r.teacher ? h('div', { class: 'slot__who' }, r.teacher) : null,
          admin ? h('button', { class: 'btn btn--small btn--ghost slot__del', type: 'button', title: L('Изменить занятие', 'Edit the activity'), 'aria-label': L('Изменить занятие', 'Edit the activity'), onclick: () => slotModal(r) }, '✎') : null))
          : h('div', { class: 'empty small' }, L('Нет занятий', 'Nothing planned')));
    });
    mount(grid,
      h('div', { class: 'legend' }, CATS.map((c) => h('span', { class: 'cat-' + c }, h('i'), lbl('category', c)))),
      rows.length ? h('div', { class: 'week' + (days === 7 ? ' week--7' : '') }, cols) : panel(emptyState(L('Для группы ' + gname + ' расписание ещё не составлено', 'No schedule for ' + gname + ' yet'))));
  }

  async function slotModal(slot) {
    const [acts, staff] = await Promise.all([GET('/api/activities'), GET('/api/teaching-staff')]);
    let removed = false;
    const r = await openModal({
      title: slot ? L('Изменить занятие', 'Edit the activity') : L('Добавить занятие', 'Add an activity'), sub: (groups.find((x) => x.group_id === groupId) || {}).group_name,
      submitLabel: slot ? L('Сохранить', 'Save') : L('Добавить', 'Add'),
      build: () => h('div', { class: 'formgrid' },
        field(L('День недели', 'Weekday'), select('weekday', WEEKDAYS.map((w, i) => ({ value: i + 1, label: w })), { required: true, value: slot ? slot.weekday : Math.min(todayIdx + 1, 5) })),
        field(L('Занятие', 'Activity'), select('activity', acts.map((a) => ({ value: a.activity_id, label: `${a.name} (${lbl('category', a.category)})` })), { required: true, value: slot ? slot.activity_id : undefined })),
        field(L('Начало', 'Start'), input('start', { type: 'time', required: true, value: slot ? fmtTime(slot.start_time) : '15:00' })),
        field(L('Конец', 'End'), input('end', { type: 'time', required: true, value: slot ? fmtTime(slot.end_time) : '15:30' })),
        field(L('Педагог', 'Teacher'), select('staff', staff.map((s) => ({ value: s.staff_id, label: s.name })), { blank: L('— не указан —', '— none —'), value: slot ? slot.staff_id : undefined }), { span2: true,
          hint: L('База не даст поставить два занятия в одно время ни группе, ни педагогу.', 'The database will not allow two activities at the same time for a group or a teacher.') }),
        slot ? h('div', { class: 'span2' }, btn(L('Удалить это занятие', 'Delete this activity'), async (e) => {
          try { await DEL(`/api/schedule/${slot.schedule_id}`); removed = true; e.currentTarget.closest('dialog').close(); } catch (err) { toast(humanError(err).text, { tone: 'bad' }); }
        }, { kind: 'ghost' })) : null),
      onSubmit: async (v) => {
        const body = { group_id: groupId, weekday: v.weekday, start_time: v.start, end_time: v.end, activity_id: v.activity, staff_id: v.staff };
        if (slot) await PUT(`/api/schedule/${slot.schedule_id}`, body); else await POST('/api/schedule', body);
        toast(slot ? L('Занятие сохранено', 'Activity saved') : L('Занятие добавлено', 'Activity added'));
      },
    });
    if (removed) toast(L('Занятие удалено', 'Activity deleted'));
    if (r || removed) load();
  }
  const addSlot = () => slotModal(null);

  async function copyModal() {
    const gOpts = groups.map((x) => ({ value: x.group_id, label: x.group_name }));
    const dOpts = WEEKDAYS.map((w, i) => ({ value: i + 1, label: w }));
    const r = await openModal({
      title: L('Скопировать расписание', 'Copy the timetable'), submitLabel: L('Скопировать', 'Copy'),
      build: (form) => {
        const what = select('what', [{ value: 'week', label: L('Всю неделю', 'The whole week') }, { value: 'day', label: L('Один день', 'One day') }], { value: 'week' });
        const fromDay = field(L('Какой день', 'Which day'), select('from_weekday', dOpts, { value: Math.min(todayIdx + 1, 5) }));
        const toDay = field(L('На какой день', 'To which day'), select('to_weekday', dOpts, { value: Math.min(todayIdx + 2, 5) }));
        const sync = () => { const day = what.value === 'day'; fromDay.hidden = !day; toDay.hidden = !day; };
        what.addEventListener('change', sync);
        setTimeout(sync);
        return h('div', null,
          h('div', { class: 'formgrid' },
            field(L('Что копировать', 'What'), what, { span2: true }),
            field(L('Из группы', 'From group'), select('from_group', gOpts, { value: groupId })), fromDay,
            field(L('В группу', 'To group'), select('to_group', gOpts, { value: groupId })), toDay),
          h('p', { class: 'muted small' }, L('Расписание той группы (или того дня) будет заменено. Педагоги не копируются — один человек не может вести занятия в двух группах одновременно; назначьте их после копирования.', 'The target is replaced. Teachers are not copied.')));
      },
      onSubmit: (v) => POST('/api/schedule/copy', { from_group: +v.from_group, to_group: +v.to_group, from_weekday: v.what === 'day' ? +v.from_weekday : null, to_weekday: v.what === 'day' ? +v.to_weekday : null }),
    });
    if (r) { toast(L(`Скопировано занятий: ${r.slots_copied}`, `Slots copied: ${r.slots_copied}`)); load(); }
  }

  main.append(pageHead({ title: L('Расписание', 'Schedule'), sub: L('Недельная сетка занятий группы.', 'Weekly timetable of the group.'),
    actions: admin
      ? [btn(L('Добавить занятие', 'Add an activity'), addSlot, { kind: 'primary' }), btn(L('Скопировать…', 'Copy…'), copyModal),
        btn(L('Виды занятий…', 'Activity kinds…'), async () => { if (await dictDialog('activities', { base: '/api/activities', idKey: 'activity_id', canDelete: role === 'admin' })) load(); }), csvBtn('schedule'), btn(L('Печать', 'Print'), () => window.print())]
      : [csvBtn('schedule'), btn(L('Печать', 'Print'), () => window.print())] }), tabs, grid);
  drawTabs();
  await load();
});
