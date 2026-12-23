import { boot, h, mount, L, params, pageHead, humanError } from '../app.js';
import { foodWeekly, productsView, normsView, purchaseView } from '../food.js';

boot('food', async ({ main, role }) => {
  const defs = [['purchase', L('Закупка по поставкам', 'Purchase plan')], ['weekly', L('Отчёт за неделю', 'Weekly report')], ['products', L('Продукты и цены', 'Products and prices')],
    ...(role === 'accountant' ? [] : [['norms', L('Нормы на порцию', 'Norms per portion')]])];
  let tab = params().get('tab') || 'purchase';
  if (!defs.some(([k]) => k === tab)) tab = 'purchase';
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const drawTabs = () => mount(tabs, defs.map(([k, label]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false',
    onclick: () => { tab = k; history.replaceState(null, '', `food.html?tab=${k}`); drawTabs(); show(); } }, label)));
  const show = () => ({ purchase: purchaseView, weekly: foodWeekly, products: productsView, norms: normsView }[tab])(body, { role }).catch((e) => mount(body, h('div', { class: 'notice notice--bad' }, humanError(e).text)));
  main.append(pageHead({ title: L('Продукты', 'Food products'), sub: L('Что и когда закупить: продукты по группам и поставкам (молочка — 2 раза в неделю, только свежее), расход за неделю и нормы на порцию.', 'What to buy and when: by product group and delivery, weekly use and norms per portion.') }), tabs, body);
  drawTabs(); show();
});
