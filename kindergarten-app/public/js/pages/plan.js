import { boot, h, L, pageHead } from '../app.js';
import { annualPlanView } from '../plan.js';

boot('plan', async ({ main, role }) => {
  const body = h('div');
  main.append(pageHead({ title: L('Годовой план', 'Annual plan'), sub: L('Мероприятия учебного года по месяцам: праздники, педсоветы, работа с родителями, здоровье.', 'Events of the academic year by month.') }), body);
  await annualPlanView(body, { role });
});
