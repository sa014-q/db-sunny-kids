import { h, mount, L, lang, setLang, GET, POST, ROLE_LABEL, field, input, ApiError, groupStyle, NAV } from '../app.js';

document.title = L('Вход', 'Sign in') + ' · Sunny Kids';

const MESSAGES = {
  BAD_LOGIN: () => L('Неверный логин или пароль. Проверьте раскладку клавиатуры и Caps Lock.', 'Wrong login or password. Check the keyboard layout and Caps Lock.'),
  DB_DOWN: (m) => L('Не удаётся подключиться к MySQL. Запущен ли сервер базы данных? ', '') + m,
  NO_DB: (m) => L('База kindergarten_db не найдена. Сначала выполните kindergarten_db.sql в Workbench.', '') + (lang === 'en' ? m : ''),
  NO_ROLE: () => L('У этой учётной записи нет роли в системе детского сада.', 'This account has no role in the kindergarten system.'),
  THROTTLE: () => L('Слишком много попыток. Подождите несколько минут.', 'Too many attempts. Wait a few minutes.'),
  LOCKED: () => L('Учётная запись заблокирована на сутки после 5 неверных паролей подряд. Попросите администратора базы разблокировать её (ALTER USER … ACCOUNT UNLOCK).', 'The account is locked for a day after 5 wrong passwords in a row. Ask the database administrator to unlock it.'),
  BAD_INPUT: () => L('Введите логин и пароль.', 'Enter the login and password.'),
};

const STAGE = [
  { name: 'Зайчики', total: 15, taken: 15 }, { name: 'Солнышко', total: 15, taken: 13 },
  { name: 'Звёздочки', total: 15, taken: 14 }, { name: 'Радуга', total: 15, taken: 13 },
];
function stage() {
  let i = 0;
  return h('div', { class: 'login__rows', 'aria-hidden': 'true' }, STAGE.map((g) =>
    h('div', { class: 'login__row', style: groupStyle(g.name) },
      Array.from({ length: g.total }, (_, k) => h('div', { class: 'cubby ' + (k < g.taken ? 'cubby--filled' : 'cubby--free'), style: { '--i': String(i++) } })))));
}

async function main() {
  try { const me = await GET('/api/session'); if (me) { location.replace('index.html'); return; } } catch (_) {}

  const err = h('div');
  const user = input('username', { required: true, maxlength: 32, placeholder: 'teacher_nurgul' });
  user.setAttribute('autocomplete', 'username');
  const pass = input('password', { type: 'password', required: true, placeholder: '••••••••' });
  pass.setAttribute('autocomplete', 'current-password');
  const go = h('button', { class: 'btn btn--primary', type: 'submit' }, L('Войти', 'Sign in'));

  async function signIn(username, password) {
    mount(err);
    go.disabled = true;
    try {
      const me = await POST('/api/login', { username, password });
      const next = new URLSearchParams(location.search).get('next');
      const target = next && /^[a-z]+\.html(\?[\w=&%.-]*)?$/.test(next) ? next : 'index.html';
      const page = { child: 'children', group: 'groups' }[target.split('.')[0]] || target.split('.')[0];
      location.href = (NAV[me.role] || []).includes(page) ? target : 'index.html';
    } catch (e) {
      const code = e instanceof ApiError ? e.info.code : '';
      const msg = (MESSAGES[code] ? MESSAGES[code](e.message) : e.message);
      mount(err, h('div', { class: 'notice notice--bad', role: 'alert' }, msg));
      go.disabled = false;
    }
  }
  const form = h('form', { class: 'login__form', onsubmit: (e) => { e.preventDefault(); signIn(user.value.trim(), pass.value); } },
    err, field(L('Логин', 'Login'), user), field(L('Пароль', 'Password'), pass), go);

  const demoBox = h('div', { class: 'demo', hidden: true });
  GET('/api/demo-accounts').then((list) => {
    if (!list.length) return;
    demoBox.hidden = false;
    mount(demoBox,
      h('strong', null, L('Демо-аккаунты', 'Demo accounts')),
      h('p', { class: 'muted small' }, L('Нажмите, чтобы войти. Каждый сотрудник видит только свой раздел.', 'Click to sign in. Each person sees only his or her own section.')),
      h('div', { class: 'demo__list' }, list.map((a) =>
        h('button', { class: 'demo__btn', type: 'button', onclick: () => { user.value = a.login; pass.value = a.password; signIn(a.login, a.password); } },
          h('b', null, ROLE_LABEL[a.role]), h('span', null, lang === 'ru' && a.who ? a.who : a.login)))));
  }).catch(() => {});

  mount(document.getElementById('app'),
    h('div', { class: 'login' },
      h('div', { class: 'login__stage' },
        h('div', { class: 'brand' }, h('span', { class: 'brand__mark', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
          h('span', { class: 'brand__name' }, 'Sunny Kids', h('span', { class: 'brand__sub' }, L('Детский сад', 'Kindergarten')))),
        h('div', null,
          h('h1', { class: 'login__headline' }, L('Каждому ребёнку своё место', 'A place for every child')),
          h('p', { class: 'login__lede' }, L('Группы, отметка детей, питание, медкарты, оплата и зарплата — в одном месте. Каждый сотрудник видит только то, что нужно ему.', 'Groups, attendance, meals, medical records, fees and payroll in one place. Each person sees only what he or she needs.'))),
        stage()),
      h('div', { class: 'login__panel' },
        h('button', { class: 'btn btn--small login__lang', type: 'button', onclick: () => setLang(lang === 'ru' ? 'en' : 'ru') }, lang === 'ru' ? 'EN' : 'RU'),
        h('div', null, h('h2', { class: 'login__title' }, L('Вход в систему', 'Sign in')),
          h('p', { class: 'muted', style: { marginTop: '6px' } }, L('Введите логин и пароль, которые вам выдал администратор.', 'Enter the login and password you got from the administrator.'))),
        form, demoBox)));
  user.focus();
}
main();
