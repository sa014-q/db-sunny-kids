import {
  boot, h, mount, L, GET, POST, params, qs, pageHead, table, panel, emptyState, btn, field, input, select, openModal, toast, chip, groupChip, statusChip, lbl, fmtDate, fmtMoney, fmtMonth, fmtNum,
  optionsOf, humanError, stats, stat, todayISO, downloadCsv, humanResult,
  PUT, DEL, confirmBox, csvBtn,
} from '../app.js';
import { dictModal, dictEditor } from '../dicts.js';

boot('finance', async ({ main, role }) => {
  const admin = role === 'admin';
  let tab = params().get('tab') || 'charges';
  let term = params().get('q') || '';
  let statusPick = '';
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const body = h('div');
  const defs = [['charges', L('Счета', 'Charges')], ['payments', L('Платежи', 'Payments')], ['debtors', L('Должники', 'Debtors')], ['benefits', L('Льготы', 'Benefits')], ['services', L('Доп. услуги', 'Extra services')], ['fees', L('Тарифы', 'Fee plans')]];
  const drawTabs = () => mount(tabs, defs.map(([k, label]) => h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': k === tab ? 'true' : 'false', onclick: () => { tab = k; drawTabs(); show(); } }, label)));
  const months = (await GET('/api/charges/months')).map((m) => m.month);
  let month = params().get('q') ? '' : (months[0] || '');

  async function payModal(c) {
    const payers = await GET(`/api/charges/${c.charge_id}/payers`);
    const r = await openModal({
      title: L('Принять оплату', 'Take a payment'), sub: `${c.child_name} · ${fmtMonth(c.period_month)}`, submitLabel: L('Провести платёж', 'Record the payment'),
      build: () => h('div', null,
        h('div', { class: 'notice notice--info' }, `${L('Начислено', 'Charged')} ${fmtMoney(c.amount)} · ${L('оплачено', 'paid')} ${fmtMoney(c.paid_amount)} · `, h('strong', null, `${L('осталось', 'left')} ${fmtMoney(c.balance)}`)),
        h('div', { class: 'formgrid' },
          field(L('Сумма', 'Amount'), input('amount', { type: 'number', required: true, min: '0.01', step: '0.01', value: String(c.balance) }), { hint: L('Больше остатка внести нельзя: переплату отклонит база.', 'You cannot pay more than the balance: the database rejects overpayment.') }),
          field(L('Способ', 'Method'), select('method', optionsOf('method', ['cash', 'card', 'bank_transfer', 'mobile_app']), { required: true })),
          field(L('Плательщик', 'Payer'), select('payer', payers.map((p) => ({ value: p.parent_id, label: `${p.name} (${lbl('relationship', p.relationship)})` })), { required: true }), { hint: admin ? L('Платёж принимается только от родителя или опекуна этого ребёнка.', 'Only a parent or guardian of this child can pay.') : L('Бухгалтеру доступен основной контакт семьи.', 'The accountant can use the family’s main contact.') }),
          field(L('Номер квитанции', 'Receipt number'), input('receipt', { maxlength: 30, placeholder: L('создастся сам', 'generated automatically') })))),
      onSubmit: async (v) => { await POST('/api/payments', { charge_id: c.charge_id, parent_id: v.payer, amount: v.amount, method: v.method, receipt_no: v.receipt }); toast(L('Платёж проведён', 'Payment recorded')); },
    });
    if (r) show();
  }

  async function cancelModal(p) {
    const r = await openModal({
      title: L('Отменить платёж', 'Cancel the payment'), sub: `${p.child_name} · ${fmtMoney(p.amount)} · ${p.receipt_no}`, submitLabel: L('Отменить платёж', 'Cancel the payment'), kind: 'danger',
      build: () => h('div', null, h('div', { class: 'notice notice--info' }, L('Платёж не удаляется: он остаётся в журнале со статусом «отменён» и перестаёт учитываться в остатке.', 'The payment is not deleted: it stays in the ledger as “cancelled” and stops counting towards the balance.')),
        h('div', { class: 'formgrid', style: { marginTop: '14px' } }, field(L('Причина', 'Reason'), input('reason', { required: true, maxlength: 200 }), { span2: true }))),
      onSubmit: async (v) => { await POST(`/api/payments/${p.payment_id}/cancel`, { reason: v.reason }); toast(L('Платёж отменён', 'Payment cancelled')); },
    });
    if (r) show();
  }

  async function charges() {
        const msel = select('month', months.map((m) => ({ value: m, label: fmtMonth(m + '-01') })), { blank: L('Все месяцы', 'All months'), value: month });
    const ssel = select('status', [{ value: 'unpaid', label: L('Не оплачены', 'Unpaid') }, { value: 'partially paid', label: L('Частично', 'Partly paid') }, { value: 'paid', label: L('Оплачены', 'Paid') }, { value: 'overdue', label: L('Просрочены', 'Overdue') }], { blank: L('Любой статус', 'Any status'), value: statusPick });
    const q = h('input', { class: 'input input--search', type: 'search', placeholder: L('Поиск по имени', 'Search by name'), value: term, 'aria-label': L('Поиск по имени', 'Search by name') });
    const list = h('div');
    let all = [];
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      const rows = all.filter((r) => (!t || r.child_name.toLowerCase().includes(t)) && (!ssel.value || (ssel.value === 'overdue' ? r.is_overdue : r.payment_status === ssel.value)));
      const sum = (k) => rows.reduce((s, r) => s + Number(r[k]), 0);
      mount(list, table({
        rows, empty: L('Счетов по этим условиям нет', 'No charges match'),
        cols: [
          { label: L('Ребёнок', 'Child'), cls: 'nowrap', render: (r) => h('div', null, r.child_name, r.group_name ? h('div', null, groupChip(r.group_name)) : null) },
          ...(msel.value ? [] : [{ label: L('Месяц', 'Month'), cls: 'nowrap', render: (r) => fmtMonth(r.period_month) }]),
          { label: L('К оплате', 'To pay'), cls: 'num', render: (r) => h('span', null, fmtMoney(r.amount),
            r.discount_amount > 0 || r.services_amount > 0 ? h('div', { class: 'muted small', title: [r.benefit, r.services].filter(Boolean).join(' · ') },
              [L(`тариф ${fmtMoney(r.base_amount)}`, `fee ${fmtMoney(r.base_amount)}`),
                r.discount_amount > 0 ? L(`льгота −${fmtMoney(r.discount_amount)}`, `benefit −${fmtMoney(r.discount_amount)}`) : '',
                r.services_amount > 0 ? L(`услуги +${fmtMoney(r.services_amount)}`, `services +${fmtMoney(r.services_amount)}`) : ''].filter(Boolean).join(', ')) : null) },
          { label: L('Оплачено', 'Paid'), cls: 'num', render: (r) => fmtMoney(r.paid_amount) },
          { label: L('Осталось', 'Left to pay'), cls: 'num', render: (r) => (r.balance > 0 ? h('b', null, fmtMoney(r.balance)) : '—') },
          { label: L('Статус', 'Status'), render: (r) => h('div', null, r.is_overdue ? chip(L('просрочен', 'overdue'), 'bad') : statusChip('payStatus', r.payment_status), r.balance > 0 ? h('div', { class: 'muted small' }, L(`срок ${fmtDate(r.due_date)}`, `due ${fmtDate(r.due_date)}`)) : null) },
          { label: '', cls: 'actions', render: (r) => (r.balance > 0 ? btn(L('Принять оплату', 'Take payment'), () => payModal(r), { small: true, kind: 'primary' }) : null) },
        ],
        foot: h('tr', null, h('td', { colspan: msel.value ? 1 : 2 }, `${L('Итого', 'Total')}: ${rows.length}`), h('td', { class: 'num' }, fmtMoney(sum('amount'))), h('td', { class: 'num' }, fmtMoney(sum('paid_amount'))), h('td', { class: 'num' }, fmtMoney(sum('balance'))), h('td', { colspan: 2 })),
      }));
    };
    const reload = async () => { all = await GET('/api/charges' + qs({ month: msel.value })); draw(); };
    msel.addEventListener('change', () => { month = msel.value; reload(); });
    ssel.addEventListener('input', () => { statusPick = ssel.value; draw(); });
    q.addEventListener('input', () => { term = q.value; draw(); });
    const recalc = btn(L('Пересчитать счета месяца', 'Recalculate the month'), async () => {
      if (!msel.value) { toast(L('Выберите месяц', 'Choose a month'), { tone: 'bad' }); return; }
      await recalcCharges(msel.value);
      reload();
    }, { title: L('Тариф и льготы на сегодня; оплаченные счета не меняются', 'Current fee plans and benefits; paid charges stay') });
    mount(body, h('div', { class: 'toolbar' }, msel, ssel, q, h('span', { class: 'grow' }), csvBtn('charges', () => ({ month: msel.value || months[0] })), recalc), list);
    await reload();
  }

  async function recalcCharges(m) {
    const ok = await confirmBox({ title: L(`Пересчитать счета за ${fmtMonth(m + '-01')}?`, `Recalculate the charges for ${fmtMonth(m + '-01')}?`),
      text: L('Неоплаченные и частично оплаченные счета пересчитаются по текущему тарифу ребёнка, его льготам и подключённым доп. услугам. Полностью оплаченные не меняются; счёт не станет меньше уже внесённой суммы.',
        'Unpaid and partly paid charges are recalculated from the child’s current fee plan and benefits. Fully paid charges stay; a charge never drops below what was paid.'),
      confirmLabel: L('Пересчитать', 'Recalculate') });
    if (!ok) return;
    try {
      const r = await POST('/api/charges/recalculate', { month: m });
      const s = r.summary;
      toast(L(`Изменено счетов: ${s.updated}`, `Charges changed: ${s.updated}`), { detail: L(`без изменений ${s.unchanged}, оплачены (не трогали) ${s.kept_paid}, конфликтов ${s.conflicts}`, `unchanged ${s.unchanged}, paid (kept) ${s.kept_paid}, conflicts ${s.conflicts}`), ms: 8000 });
      if (r.rows.length) {
        await openModal({ title: L('Что изменилось', 'What changed'), submitLabel: L('Понятно', 'OK'), build: () => table({ rows: r.rows, cols: [
          { label: L('Ребёнок', 'Child'), render: (x) => x.child_name },
          { label: L('Было', 'Was'), cls: 'num', render: (x) => fmtMoney(x.old_amount) }, { label: L('Стало', 'Now'), cls: 'num', render: (x) => fmtMoney(x.new_amount) },
          { label: L('Льгота', 'Benefit'), render: (x) => x.benefit || '—' },
          { label: '', render: (x) => (x.action === 'conflict' ? chip(L(`уже оплачено ${fmtMoney(x.paid)} — не изменён`, `already paid ${fmtMoney(x.paid)} — kept`), 'warn') : chip(L('пересчитан', 'updated'), 'ok')) }] }) });
      }
    } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); }
  }

  async function benefits() {
    const [list, kids] = await Promise.all([GET('/api/benefits'), GET('/api/child-benefits')]);
    const kindText = (b) => (b.kind === 'percent' ? `${fmtNum(b.value)}%` : fmtMoney(b.value));
    const edit = async (b) => {
      const r = await openModal({
        title: b ? L('Льгота', 'Benefit') : L('Новая льгота', 'New benefit'), submitLabel: L('Сохранить', 'Save'),
        build: () => h('div', { class: 'formgrid' },
          field(L('Название', 'Name'), input('name', { required: true, maxlength: 80, value: b && b.name }), { span2: true }),
          field(L('Вид скидки', 'Kind'), select('kind', optionsOf('benefitKind', ['percent', 'fixed']), { value: b ? b.kind : 'percent' })),
          field(L('Размер (% или сом)', 'Value (% or KGS)'), input('value', { type: 'number', required: true, min: '0.01', step: '0.01', value: b && String(b.value) })),
          field(L('Описание', 'Description'), input('description', { maxlength: 255, value: b && b.description }), { span2: true })),
        onSubmit: (v) => (b ? PUT(`/api/benefits/${b.benefit_id}`, v) : POST('/api/benefits', v)),
      });
      if (r) show();
    };
    const del = async (b) => {
      if (!(await confirmBox({ title: L('Удалить льготу?', 'Delete the benefit?'), text: b.name, danger: true, confirmLabel: L('Удалить', 'Delete') }))) return;
      try { await DEL(`/api/benefits/${b.benefit_id}`); show(); } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); }
    };
    mount(body,
      h('div', { class: 'notice notice--info', style: { marginBottom: '16px' } }, L('Льгота назначается в карточке ребёнка. Каждый месяц применяется одна, самая выгодная льгота — они не суммируются. В счёте видно тариф, скидку и какая льгота сработала. Если льготу назначили задним числом, нажмите «Пересчитать счета месяца» на вкладке «Счета».',
        'A benefit is granted on the child’s page. Each month the single best benefit applies — they are not added up. If granted retroactively, recalculate the month on the Charges tab.')),
      h('div', { class: 'section__head' }, h('h2', { class: 'section__title' }, L('Виды льгот', 'Kinds of benefits')), h('span', { class: 'grow' }), admin ? btn(L('Добавить льготу', 'Add a benefit'), () => edit(null), { kind: 'primary' }) : null),
      table({ rows: list, cols: [
        { label: L('Льгота', 'Benefit'), render: (b) => h('div', null, h('b', null, b.name), b.description ? h('div', { class: 'muted small' }, b.description) : null) },
        { label: L('Скидка', 'Discount'), cls: 'num', render: kindText },
        { label: L('Детей сейчас', 'Children now'), cls: 'num', render: (b) => b.children_now },
        { label: '', cls: 'actions', render: (b) => (admin ? [btn(L('Изменить', 'Edit'), () => edit(b), { small: true }), btn(L('Удалить', 'Delete'), () => del(b), { small: true, kind: 'ghost' })] : null) }] }),
      h('div', { class: 'section__head', style: { marginTop: '28px' } }, h('h2', { class: 'section__title' }, L('Кому назначены', 'Granted to'))),
      table({ rows: kids, rowClass: (r) => (r.is_current ? '' : 'is-dim'), empty: L('Льгот пока никому не назначено', 'No benefits granted yet'), cols: [
        { label: L('Ребёнок', 'Child'), render: (r) => (admin ? h('a', { href: `child.html?id=${r.child_id}` }, r.child_name) : r.child_name) },
        { label: L('Льгота', 'Benefit'), render: (r) => `${r.benefit} · ${r.kind === 'percent' ? fmtNum(r.value) + '%' : fmtMoney(r.value)}` },
        { label: L('Период', 'Period'), cls: 'nowrap', render: (r) => `${fmtDate(r.valid_from)} — ${r.valid_to ? fmtDate(r.valid_to) : L('бессрочно', 'open-ended')}` },
        { label: L('Основание', 'Basis'), render: (r) => r.basis || '' },
        { label: '', render: (r) => (r.is_current ? chip(L('действует', 'active'), 'ok') : chip(L('не действует', 'inactive'))) }] }));
  }

  async function payments() {
    const msel = select('month', months.map((m) => ({ value: m, label: fmtMonth(m + '-01') })), { blank: L('Все месяцы', 'All months') });
    const list = h('div');
    const reload = async () => {
      const rows = await GET('/api/payments' + qs({ month: msel.value }));
      mount(list, table({
        rows, empty: L('Платежей нет', 'No payments'),
        rowClass: (r) => (r.status === 'cancelled' ? 'is-dim' : ''),
        cols: [
          { label: L('Дата', 'Date'), render: (r) => fmtDate(r.payment_date) }, { label: L('Ребёнок', 'Child'), render: (r) => r.child_name }, { label: L('За месяц', 'For'), cls: 'nowrap', render: (r) => fmtMonth(r.period_month) },
          { label: L('Сумма', 'Amount'), cls: 'num', render: (r) => fmtMoney(r.amount) }, { label: L('Способ', 'Method'), render: (r) => lbl('method', r.method) }, { label: L('Квитанция', 'Receipt'), cls: 'nowrap', render: (r) => r.receipt_no },
          ...(admin ? [{ label: L('Плательщик', 'Payer'), render: (r) => r.payer }, { label: L('Принял', 'Received by'), render: (r) => r.received_by_name }] : []),
          { label: L('Статус', 'Status'), render: (r) => h('span', { title: r.cancel_reason || '' }, statusChip('ledger', r.status)) },
          { label: '', cls: 'actions', render: (r) => (r.status === 'completed' ? btn(L('Отменить', 'Cancel'), () => cancelModal(r), { small: true, kind: 'danger' }) : (r.cancel_reason ? h('span', { class: 'small muted' }, r.cancel_reason) : null)) },
        ] }));
    };
    msel.addEventListener('change', reload);
    const monthEnd = (m) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)); return d.toISOString().slice(0, 10); };
    mount(body, h('div', { class: 'toolbar' }, msel, h('span', { class: 'muted small grow' }, L('Платёж нельзя изменить или удалить: только отменить с причиной.', 'A payment cannot be edited or deleted: only cancelled with a reason.')),
      csvBtn('payments', () => (msel.value ? { from: `${msel.value}-01`, to: monthEnd(msel.value) } : { from: '2000-01-01', to: todayISO() }))), list);
    await reload();
  }

  async function debtors() {
    const d = await GET('/api/debtors');
    const groups = [...new Set(d.rows.map((r) => r.group_name).filter(Boolean))];
    const gsel = select('group', groups.map((g) => ({ value: g, label: g })), { blank: L('Все группы', 'All groups') });
    const list = h('div'); const st = h('div');
    const draw = () => {
      const rows = d.rows.filter((r) => !gsel.value || r.group_name === gsel.value);
      const sum = (k) => rows.reduce((s, r) => s + Number(r[k]), 0);
      mount(st, stats(stat(fmtNum(rows.length), L('должников', 'debtors'), { tone: rows.length ? 'bad' : '' }), stat(fmtNum(sum('total_debt')), L('сом общий долг', 'KGS total debt')), stat(fmtNum(sum('overdue_debt')), L('сом просрочено', 'KGS overdue'), { tone: sum('overdue_debt') > 0 ? 'bad' : '' })));
      mount(list, table({ rows, empty: L('Должников нет', 'No debtors'),
        cols: [
          { label: L('Ребёнок', 'Child'), render: (r) => r.child_name }, { label: L('Группа', 'Group'), render: (r) => (r.group_name ? groupChip(r.group_name) : '') },
          { label: L('Счетов', 'Charges'), cls: 'num', render: (r) => r.unpaid_charges }, { label: L('Долг', 'Debt'), cls: 'num', render: (r) => fmtMoney(r.total_debt) },
          { label: L('Просрочено', 'Overdue'), cls: 'num', render: (r) => (r.overdue_debt > 0 ? chip(fmtMoney(r.overdue_debt), 'bad') : '—') }, { label: L('Долг с', 'Owed since'), render: (r) => fmtDate(r.oldest_due_date) },
          { label: L('Контакт', 'Contact'), render: (r) => h('span', null, r.contact_parent || '', h('br'), h('span', { class: 'muted small' }, r.contact_phone || '')) },
          { label: '', cls: 'actions', render: (r) => h('a', { class: 'btn btn--small', href: `finance.html?tab=charges&q=${encodeURIComponent(r.child_name)}` }, L('Счета', 'Charges')) },
        ] }));
    };
    gsel.addEventListener('input', draw);
    mount(body, h('div', { class: 'toolbar' }, gsel, h('span', { class: 'grow' }), csvBtn('debtors')), st, h('div', { style: { height: '16px' } }), list);
    draw();
  }

  async function services() {
    const [list, kids] = await Promise.all([GET('/api/services'), GET('/api/child-services')]);
    const cur = kids.filter((r) => r.is_current);
    const monthly = cur.filter((r) => r.billing === 'monthly').reduce((s, r) => s + Number(r.price), 0);
    const ssel = select('svc', list.map((x) => ({ value: x.service_id, label: x.name })), { blank: L('Все услуги', 'All services') });
    const only = h('input', { type: 'checkbox', checked: true });
    const box = h('div');
    const drawKids = () => {
      const rows = kids.filter((r) => (!ssel.value || String(r.service_id) === ssel.value) && (!only.checked || r.is_current || r.start_date > todayISO()));
      mount(box, table({ rows, empty: L('Никому не подключено', 'Nobody uses it'), rowClass: (r) => (r.is_current || r.start_date > todayISO() ? '' : 'is-dim'), cols: [
        { label: L('Ребёнок', 'Child'), render: (r) => (admin ? h('a', { href: `child.html?id=${r.child_id}` }, r.child_name) : r.child_name) },
        { label: L('Услуга', 'Service'), render: (r) => r.service },
        { label: L('Цена', 'Price'), cls: 'num', render: (r) => fmtMoney(r.price) },
        { label: L('Период', 'Period'), cls: 'nowrap', render: (r) => (r.billing === 'one_time' ? fmtDate(r.start_date) : `${fmtDate(r.start_date)} — ${r.end_date ? fmtDate(r.end_date) : L('пока не отключат', 'until stopped')}`) },
        { label: L('Заметка', 'Note'), render: (r) => r.note || '' }] }));
    };
    ssel.addEventListener('change', drawKids); only.addEventListener('change', drawKids);
    const edit = async (x) => { if (await dictModal('services', x ? { ...x, id: x.service_id } : null)) { toast(L('Сохранено', 'Saved')); show(); } };
    mount(body,
      stats(stat(fmtNum(list.filter((x) => x.is_active).length), L('услуг оказывается', 'services offered')), stat(fmtNum(new Set(cur.map((r) => r.child_id)).size), L('детей пользуются', 'children use them')),
        stat(fmtNum(monthly), L('сом в месяц по ежемесячным', 'KGS per month (monthly ones)'))),
      h('div', { class: 'notice notice--info', style: { margin: '16px 0' } }, L('Услуга подключается в карточке ребёнка. Ежемесячные попадают в каждый счёт, пока подключены; разовые — в счёт месяца своей даты. Льгота уменьшает только тариф, не услуги. В счёте сохраняется цена на момент выставления.',
        'A service is connected on the child’s page. Monthly ones go into every invoice while connected; one-time ones into the month of their date. Benefits reduce the fee only.')),
      h('div', { class: 'section__head' }, h('h2', { class: 'section__title' }, L('Что предлагаем', 'Catalogue')), h('span', { class: 'grow' }), csvBtn('services'),
        admin ? btn(L('Добавить услугу', 'Add a service'), () => edit(null), { kind: 'primary' }) : null),
      table({ rows: list, rowClass: (x) => (x.is_active ? '' : 'is-dim'), cols: [
        { label: L('Услуга', 'Service'), render: (x) => h('div', null, h('b', null, x.name), x.description ? h('div', { class: 'muted small' }, x.description) : null) },
        { label: L('Раздел', 'Category'), render: (x) => lbl('serviceCategory', x.category) },
        { label: L('Цена', 'Price'), cls: 'num nowrap', render: (x) => h('span', null, fmtMoney(x.price), h('div', { class: 'muted small' }, lbl('billing', x.billing))) },
        { label: L('Детей сейчас', 'Children now'), cls: 'num', render: (x) => x.children_now || '—' },
        { label: '', render: (x) => (x.is_active ? null : chip(L('не оказывается', 'switched off'))) },
        { label: '', cls: 'actions', render: (x) => (admin ? btn(L('Изменить', 'Edit'), () => edit(x), { small: true }) : null) }] }),
      h('div', { class: 'section__head', style: { marginTop: '28px' } }, h('h2', { class: 'section__title' }, L('Кому подключено', 'Who uses what')), h('span', { class: 'grow' }), ssel,
        h('label', { class: 'check' }, only, L('Только действующие', 'Current only'))),
      box);
    drawKids();
  }

  async function fees() {
    const note = h('div', { class: 'notice notice--info', style: { marginBottom: '16px' } }, L('Новая цена тарифа попадает в счета, выставленные после изменения. Чтобы пересчитать уже выставленный неоплаченный месяц, нажмите «Пересчитать счета месяца» на вкладке «Счета».',
      'A new fee applies to invoices issued after the change. Recalculate an invoiced month on the Charges tab.'));
    const box = h('div');
    mount(body, note, box);
    if (admin) { await dictEditor(box, 'fee_plans', { noTitle: true }); return; }
    const rows = await GET('/api/fee-plans');
    mount(box, table({ rows, cols: [
      { label: L('Тариф', 'Plan'), render: (r) => h('div', null, h('b', null, r.name), r.description ? h('div', { class: 'muted small' }, r.description) : null) },
      { label: L('В месяц', 'Per month'), cls: 'num', render: (r) => fmtMoney(r.monthly_fee) },
      { label: L('Забирают до', 'Picked up by'), render: (r) => String(r.day_end).slice(0, 5) },
      { label: L('Полдник / ужин', 'Snack / dinner'), render: (r) => `${r.includes_snack ? L('да', 'yes') : L('нет', 'no')} / ${r.includes_dinner ? L('да', 'yes') : L('нет', 'no')}` }] }));
  }

  function show() { ({ charges, payments, debtors, benefits, services, fees }[tab] || charges)().catch((e) => mount(body, h('div', { class: 'notice notice--bad' }, humanError(e).text))); }

  async function generate() {
    const d = new Date(); const cur = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const r = await openModal({
      title: L('Выставить счета за месяц', 'Generate the monthly charges'), submitLabel: L('Выставить счета', 'Generate'),
      build: () => h('div', null, h('div', { class: 'notice notice--info' }, L('Каждому ребёнку, зачисленному в этом месяце, выставляется счёт по его тарифу (сумма фиксируется). Повторный запуск за тот же месяц ничего не задвоит.', 'Every child enrolled during the month is charged at his or her fee plan (the amount is fixed). Running it again for the same month creates no duplicates.')),
        h('div', { class: 'notice notice--info', style: { marginTop: '10px' } }, L('Льготы применяются сами: из тарифа вычитается самая выгодная льгота ребёнка в этом месяце. Подключённые доп. услуги добавляются строками счёта.', 'Benefits apply automatically; connected extra services are added as invoice lines.')),
        h('div', { class: 'formgrid', style: { marginTop: '14px' } }, field(L('Месяц', 'Month'), input('month', { type: 'month', required: true, value: cur })))),
      onSubmit: async (v) => POST('/api/charges/generate', { month: v.month }),
    });
    if (r && r.charges_created !== undefined) { toast(L(`Выставлено счетов: ${r.charges_created}`, `Charges created: ${r.charges_created}`)); setTimeout(() => location.reload(), 600); }
  }

  main.append(pageHead({ title: L('Оплата', 'Fees and payments'), sub: L('Счёт и платёж хранятся отдельно. Остаток всегда считается как счёт минус проведённые платежи, поэтому разойтись им негде.', 'A charge and a payment are stored separately. The balance is always the charge minus completed payments, so they cannot drift apart.'),
    actions: [btn(L('Выставить счета за месяц', 'Generate monthly charges'), generate, { kind: 'primary' })] }), tabs, body);
  drawTabs(); show();
});
