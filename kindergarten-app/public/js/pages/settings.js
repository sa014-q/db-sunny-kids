import { boot, h, L, pageHead, params } from '../app.js';
import { DICT_DEFS, DICT_ORDER, dictEditor } from '../dicts.js';

boot('settings', async ({ main }) => {
  let cur = DICT_ORDER.includes(params().get('d')) ? params().get('d') : DICT_ORDER[0];
  const body = h('div');
  const list = h('div', { class: 'side-tabs__list', role: 'tablist', 'aria-label': L('Справочники', 'Reference data') });
  const draw = () => {
    list.replaceChildren(...DICT_ORDER.map((k) => h('button', { type: 'button', role: 'tab', 'aria-selected': k === cur ? 'true' : 'false',
      onclick: () => { cur = k; history.replaceState(null, '', `settings.html?d=${k}`); draw(); } }, DICT_DEFS[k].title)));
    dictEditor(body, cur);
  };
  main.append(
    pageHead({ title: L('Справочники', 'Reference data'), sub: L('Всё, из чего собираются остальные страницы: группы, тарифы, услуги, льготы, должности, смены, блюда, продукты, типы документов. Каждое изменение записывается в журнал.', 'Everything the other pages are built from. Every change is written to the change log.') }),
    h('div', { class: 'side-tabs' }, list, h('div', null, body)));
  draw();
});
