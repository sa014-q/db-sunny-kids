import { boot, h, L, params, pageHead, link } from '../app.js';
import { timesheetTab } from '../timesheet.js';

boot('timesheet', async ({ main }) => {
  const body = h('div');
  main.append(pageHead({
    title: L('Явка сотрудников', 'Staff attendance'),
    sub: L('Каждый день: кто вышел, кто опоздал, кто не пришёл. Отпуска и больничные подставляются сами, выходные по графику смен тоже. Табель идёт в расчёт зарплаты.',
      'Every day: who came, who was late, who did not come. Leaves and roster days off are filled in automatically. The timesheet feeds the payroll.'),
    actions: [link(L('Графики смен', 'Shift rosters'), 'roster.html'), link(L('Зарплата', 'Payroll'), 'payroll.html')],
  }), body);
  await timesheetTab(body, params(), { base: 'timesheet.html?' });
});
