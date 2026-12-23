import {
  boot, h, mount, L, GET, POST, pageHead, section, chip, ROLE_LABEL, btn, field, input, table, toast, humanError, errorNotice, confirmBox, lbl, csvBtn, todayISO, addDays,
} from '../app.js';

const WHY = {
  admin: L('Администратор: читает и меняет все данные kindergarten_db, но только через запросы и процедуры — удалить или изменить сами таблицы (DROP, ALTER) и раздавать права он не может. Журнал изменений — только для чтения. Отметки посещаемости записываются от имени воспитателя группы.', 'Administrator: reads and changes all data, but cannot drop or alter tables or grant rights. The change log is read-only.'),
  teacher: L('Воспитатель: видит детей и расписание только своих групп через представления v_my_*. Сами таблицы детей, медицинские данные и платежи ему закрыты.', 'Teacher: sees children and the schedule of his or her own groups only, through the v_my_* views. The base tables, medical data and payments are closed.'),
  nurse: L('Медсестра: полный доступ к медицинским данным, список детей без адресов и финансов.', 'Nurse: full access to medical data, a children list without addresses and finances.'),
  cook: L('Повар: меню, блюда и аллергены. Знает, кому что нельзя, но не видит ни медкарт, ни финансов.', 'Cook: menus, dishes and allergens. Knows who must not get what, but sees no medical records or finances.'),
  accountant: L('Бухгалтер: счета, платежи, должники и зарплатная ведомость (только просмотр и отметка выплаты). Оклады, личные карточки, медицина и посещаемость закрыты.', 'Accountant: charges, payments, debtors and the payroll (read and mark as paid). Salaries, personal cards, medical data and attendance are closed.'),
  methodist: L('Методист: ведёт годовой план, расписание занятий и виды занятий. Видит группы и сколько детей сегодня пришло, списки детей без адресов и удостоверения о повышении квалификации педагогов. Деньги, медицина, адреса и телефоны закрыты.', 'Methodist: keeps the annual plan, the timetable and kinds of activities. Sees groups, today’s attendance figures and the teachers’ qualification. Money, medical data, addresses and phones are closed.'),
};
const EVENT = {
  login_ok: L('Вход', 'Sign-in'), login_failed: L('Неверный пароль', 'Wrong password'), login_locked: L('Вход в заблокированную запись', 'Locked account'),
  login_throttled: L('Слишком много попыток', 'Throttled'), login_no_role: L('Нет роли', 'No role'), logout_all: L('Выход на всех устройствах', 'Signed out everywhere'),
  password_changed: L('Пароль изменён', 'Password changed'), password_change_failed: L('Пароль не изменён', 'Password not changed'),
  csrf_blocked: L('Чужой запрос заблокирован', 'Cross-site request blocked'), access_denied: L('Отказ базы в доступе', 'Access denied by the database'),
};
const BAD = ['login_failed', 'login_locked', 'login_throttled', 'csrf_blocked', 'access_denied', 'password_change_failed', 'login_no_role'];
const dt = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

const RULES = [
  [L('не короче 10 символов', 'at least 10 characters'), (p) => p.length >= 10],
  [L('буквы', 'letters'), (p) => /[A-Za-zА-Яа-яЁё]/.test(p)],
  [L('цифры', 'digits'), (p) => /\d/.test(p)],
  [L('спецсимвол (!, #, _ …)', 'a symbol'), (p) => /[^A-Za-z0-9]/.test(p)],
];

function passwordForm(me) {
  const cur = input('current', { type: 'password', required: true }); cur.setAttribute('autocomplete', 'current-password');
  const next = input('next', { type: 'password', required: true, maxlength: 64 }); next.setAttribute('autocomplete', 'new-password');
  const again = input('again', { type: 'password', required: true, maxlength: 64 }); again.setAttribute('autocomplete', 'new-password');
  const list = h('ul', { class: 'small', style: { margin: '6px 0 0', paddingLeft: '18px' } });
  const msg = h('div');
  const check = () => list.replaceChildren(...RULES.map(([t, f]) => h('li', { style: { color: f(next.value) ? 'var(--green)' : 'var(--muted)' } }, (f(next.value) ? '✓ ' : '') + t)),
    h('li', { style: { color: next.value && !next.value.toLowerCase().includes(me.login.toLowerCase()) ? 'var(--green)' : 'var(--muted)' } }, L('без логина внутри', 'no login inside')));
  next.addEventListener('input', check); check();
  const go = h('button', { class: 'btn btn--primary', type: 'submit' }, L('Сменить пароль', 'Change the password'));
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); mount(msg);
    if (next.value !== again.value) { mount(msg, h('div', { class: 'notice notice--bad' }, L('Новый пароль и повтор не совпадают.', 'The passwords do not match.'))); return; }
    go.disabled = true;
    try {
      await POST('/api/me/password', { current: cur.value, next: next.value });
      form.reset(); check();
      mount(msg, h('div', { class: 'notice notice--ok' }, L('Пароль изменён в MySQL. Другие ваши сеансы закрыты, этот продолжает работать.', 'Password changed in MySQL. Your other sessions were closed.')));
    } catch (err) {
      const raw = err.info && err.info.errno;
      const text = raw === 3638 || raw === 3891 || raw === 3892 || /current password/i.test(err.message || '') ? L('Текущий пароль указан неверно.', 'The current password is wrong.') : humanError(err).text;
      mount(msg, h('div', { class: 'notice notice--bad' }, text));
    }
    go.disabled = false;
  } },
  h('div', { class: 'formgrid' },
    field(L('Текущий пароль', 'Current password'), cur, { span2: true }),
    field(L('Новый пароль', 'New password'), next), field(L('Ещё раз', 'Repeat'), again)),
  list, h('div', { style: { marginTop: '14px', display: 'flex', gap: '10px', flexWrap: 'wrap' } }, go), msg);
  return form;
}

async function adminSecurity(box) {
  const [log, audit] = await Promise.all([GET('/api/security-log'), GET('/api/audit')]);
  const s = log.settings;
  const auditBox = h('div');
  const from = h('input', { class: 'input', type: 'date', value: addDays(todayISO(), -30), 'aria-label': L('С', 'From') });
  const to = h('input', { class: 'input', type: 'date', value: todayISO(), 'aria-label': L('По', 'To') });
  const tableSel = h('select', { class: 'select', 'aria-label': L('Таблица', 'Table') }, h('option', { value: '' }, L('Все таблицы', 'All tables')),
    [...new Set(audit.map((r) => r.table_name))].sort().map((t) => h('option', { value: t }, t)));
  const drawAudit = (rows) => mount(auditBox, table({
    rows, empty: L('Изменений за период нет', 'No changes in this period'),
    cols: [
      { label: L('Когда', 'When'), cls: 'nowrap', render: (r) => r.happened_at.slice(8, 10) + '.' + r.happened_at.slice(5, 7) + ' ' + r.happened_at.slice(11, 16) },
      { label: L('Кто', 'Who'), cls: 'nowrap', render: (r) => r.db_user.split('@')[0] },
      { label: L('Что', 'What'), render: (r) => chip(lbl('auditAction', r.action), r.action === 'delete' ? 'bad' : r.action === 'insert' ? 'ok' : 'info') },
      { label: L('Таблица', 'Table'), render: (r) => h('code', null, r.table_name) },
      { label: L('Запись', 'Row'), cls: 'num', render: (r) => r.row_id },
      { label: L('Подробности', 'Details'), render: (r) => h('span', { title: r.details || '' }, r.summary || '') },
    ] }));
  const reloadAudit = async () => { try { drawAudit(await GET(`/api/audit?from=${from.value}&to=${to.value}&table=${encodeURIComponent(tableSel.value)}`)); } catch (e) { mount(auditBox, errorNotice(e)); } };
  [from, to, tableSel].forEach((x) => x.addEventListener('change', reloadAudit));
  drawAudit(audit);

  mount(box,
    section(L('Защита сервиса', 'Service protection'), L('настройки сервера сейчас', 'current server settings'), h('div', { class: 'panel panel--pad' }, h('dl', { class: 'kv' },
      h('dt', null, L('Пароли', 'Passwords')), h('dd', null, L('хранит только MySQL; 5 неверных подряд — блокировка учётной записи на сутки; нельзя повторить 3 последних пароля', 'kept by MySQL only; 5 wrong in a row lock the account for a day; the last 3 cannot be reused')),
      h('dt', null, L('Перебор паролей', 'Brute force')), h('dd', null, L('не больше 10 попыток входа с одного адреса за 5 минут и 5 на один логин за 15 минут', 'max 10 attempts per address in 5 min, 5 per login in 15 min')),
      h('dt', null, L('Сеанс', 'Session')), h('dd', null, L(`закрывается после ${s.sessionMinutes} мин без действий и в любом случае через ${s.sessionMaxHours} ч; не больше ${s.maxSessionsPerLogin} сеансов на логин`, `idle ${s.sessionMinutes} min, max ${s.sessionMaxHours} h, ${s.maxSessionsPerLogin} per login`)),
      h('dt', null, 'Cookie'), h('dd', null, s.cookieSecure ? chip('HttpOnly · SameSite=Strict · Secure', 'ok') : h('span', null, chip('HttpOnly · SameSite=Strict', 'info'), ' ', h('span', { class: 'muted small' }, L('Secure включится на HTTPS (COOKIE_SECURE=1)', 'Secure turns on with HTTPS (COOKIE_SECURE=1)')))),
      h('dt', null, L('Чужие запросы', 'Cross-site requests')), h('dd', null, L('изменения принимаются только со своего сайта (заголовок и Origin), строгая CSP', 'changes accepted only from this site; strict CSP')),
      h('dt', null, L('Лимит запросов', 'Rate limit')), h('dd', null, L(`${s.requestsPerMinute} в минуту на сеанс`, `${s.requestsPerMinute} per minute per session`)),
      h('dt', null, L('Демо-логины на входе', 'Demo logins')), h('dd', null, s.demo ? chip(L('показываются — выключите DEMO_MODE=0 для реальной работы', 'shown — set DEMO_MODE=0 for real use'), 'warn') : chip(L('скрыты', 'hidden'), 'ok'))))),
    section(L('Кто сейчас в системе', 'Active sessions'), String(log.sessions.length), table({
      rows: log.sessions, cols: [
        { label: L('Логин', 'Login'), render: (r) => h('b', null, r.login) }, { label: L('Роль', 'Role'), render: (r) => ROLE_LABEL[r.role] || r.role },
        { label: L('Вошёл', 'Since'), cls: 'nowrap', render: (r) => dt(r.since) }, { label: L('Последнее действие', 'Last action'), cls: 'nowrap', render: (r) => dt(r.lastUsed) }] })),
    section(L('События безопасности', 'Security events'), L('с последнего запуска сервера', 'since the server started'), table({
      rows: log.events, empty: L('Событий нет', 'No events'), rowClass: (r) => (BAD.includes(r.type) ? 'is-changed' : ''),
      cols: [
        { label: L('Когда', 'When'), cls: 'nowrap', render: (r) => dt(r.at) },
        { label: L('Событие', 'Event'), render: (r) => (BAD.includes(r.type) ? chip(EVENT[r.type] || r.type, 'bad') : chip(EVENT[r.type] || r.type, 'ok')) },
        { label: L('Логин', 'Login'), render: (r) => r.login || '—' }, { label: 'IP', render: (r) => h('code', null, r.ip || '') },
        { label: L('Подробности', 'Details'), render: (r) => h('span', { class: 'small' }, r.detail || '') }] })),
    section(L('Журнал изменений данных', 'Change log'), L('пишет сама база (триггеры) в отдельную схему kindergarten_audit; стереть или исправить его нельзя даже администратору', 'written by the database into a separate schema; even the administrator cannot edit it'),
      h('div', null, h('div', { class: 'toolbar' }, from, to, tableSel, h('span', { class: 'grow' }), csvBtn('audit', () => ({ from: from.value, to: to.value }))), auditBox)));
}

boot('access', async ({ main, me }) => {
  const data = await GET('/api/access-check');
  const probes = (kind) => data.probes.filter((p) => p.kind === kind);
  const grid = (items) => h('div', { class: 'probe' }, items.map((p) => h('div', { class: 'probe__item', title: p.error || '' }, h('code', null, p.name), p.allowed ? chip(L('доступно', 'allowed'), 'ok') : chip(L('отказ', 'denied'), 'bad'))));
  const admin = me.role === 'admin';
  const secBox = h('div');
  main.append(
    pageHead({ title: L('Мои права и безопасность', 'My access and security'), sub: L('Какие данные открыты вашей учётной записи, смена пароля и выход со всех устройств. Права — настоящий ответ базы данных: для каждой таблицы выполняется запрос от вашего имени.', 'Your access, password and sessions.') }),
    h('div', { class: 'panel panel--pad' }, h('dl', { class: 'kv' },
      h('dt', null, L('Учётная запись', 'Account')), h('dd', null, h('strong', null, me.login)),
      h('dt', null, L('Роль в базе', 'Database role')), h('dd', null, `${ROLE_LABEL[me.role]}${me.dbRole ? ` (${me.dbRole})` : ''}`),
      h('dt', null, L('Что это значит', 'What it means')), h('dd', null, WHY[me.role]))),
    h('div', { class: 'cols' },
      section(L('Сменить пароль', 'Change the password'), L('меняется сам пароль MySQL', 'the MySQL password itself'), h('div', { class: 'panel panel--pad' }, passwordForm(me))),
      section(L('Выйти на всех устройствах', 'Sign out everywhere'), null, h('div', { class: 'panel panel--pad' },
        h('p', { style: { marginTop: 0 } }, L('Если вы вошли на чужом компьютере и забыли выйти, или кажется, что кто-то знает ваш пароль: закройте все сеансы, потом смените пароль.', 'If you forgot to sign out somewhere, close every session, then change the password.')),
        btn(L('Выйти везде', 'Sign out everywhere'), async () => {
          if (!(await confirmBox({ title: L('Выйти на всех устройствах?', 'Sign out everywhere?'), text: L('Все ваши сеансы, включая этот, будут закрыты.', 'All your sessions, this one too, are closed.'), confirmLabel: L('Выйти везде', 'Sign out everywhere'), danger: true }))) return;
          try { await POST('/api/logout-all', {}); location.href = 'login.html'; } catch (e) { toast(humanError(e).text, { tone: 'bad' }); }
        }, { kind: 'danger' })))),
    admin ? secBox : null,
    section(L('Таблицы', 'Tables'), L('отказ показывает защита на уровне базы: приложение здесь ничего не решает', 'a denial is the database protecting the data: the app decides nothing here'), grid(probes('table'))),
    section(L('Представления (views)', 'Views'), L('представления отдают только разрешённую часть данных', 'views expose only the permitted part of the data'), grid(probes('view'))),
    section('GRANT', L('привилегии, выданные этой учётной записи (SHOW GRANTS)', 'privileges granted to this account (SHOW GRANTS)'), h('pre', { class: 'codeblock' }, data.grants.length ? data.grants.join('\n') : '—')));
  if (admin) { mount(secBox, h('div', { class: 'loading' }, L('Загрузка…', 'Loading…'))); adminSecurity(secBox).catch((e) => mount(secBox, errorNotice(e))); }
});
