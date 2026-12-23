export const lang = (() => { try { return localStorage.getItem('kg_lang') || 'ru'; } catch (_) { return 'ru'; } })();
export const L = (ru, en) => (lang === 'en' ? en : ru);
export function setLang(l) { try { localStorage.setItem('kg_lang', l); } catch (_) {} location.reload(); }
document.documentElement.lang = lang;
const LOCALE = lang === 'en' ? 'en-GB' : 'ru-RU';

function appendKids(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) appendKids(el, k);
    else if (k instanceof Node) el.appendChild(k);
    else el.appendChild(document.createTextNode(String(k)));
  }
}
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('aria-')) { if (v !== null && v !== undefined) el.setAttribute(k, String(v)); continue; }
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'readOnly' || k === 'selected' || k === 'textContent') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  appendKids(el, kids);
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function mount(el, ...kids) { clear(el); appendKids(el, kids); return el; }

const LOGKEY = 'kg_sqllog';
const loadLog = () => { try { return JSON.parse(sessionStorage.getItem(LOGKEY) || '[]'); } catch (_) { return []; } };
export const sqlLog = {
  entries: loadLog(),
  push(list, via) {
    const t = Date.now();
    for (const e of list) this.entries.push({ t, via, sql: e.sql, ms: e.ms, ok: e.ok, err: e.err || null });
    if (this.entries.length > 120) this.entries.splice(0, this.entries.length - 120);
    try { sessionStorage.setItem(LOGKEY, JSON.stringify(this.entries)); } catch (_) {}
    window.dispatchEvent(new CustomEvent('kg:sql'));
  },
  clear() { this.entries = []; try { sessionStorage.removeItem(LOGKEY); } catch (_) {} window.dispatchEvent(new CustomEvent('kg:sql')); },
};

export class ApiError extends Error {
  constructor(info, status) { super((info && info.message) || 'Error'); this.info = info || {}; this.status = status; }
}
export async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method, credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json', 'X-Requested-With': 'sunnykids' } : { 'X-Requested-With': 'sunnykids' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (_) {
    throw new ApiError({ message: L('Нет связи с сервером приложения. Он запущен?', 'Cannot reach the app server. Is it running?') }, 0);
  }
  let j = null;
  try { j = await res.json(); } catch (_) {}
  if (!j) throw new ApiError({ message: 'Bad response (' + res.status + ')' }, res.status);
  if (j.sql && j.sql.length) sqlLog.push(j.sql, `${method} ${url.split('?')[0]}`);
  if (res.status === 401 && j.error && j.error.code === 'SESSION' && !location.pathname.endsWith('login.html')) {
    location.href = 'login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search);
    throw new ApiError(j.error, 401);
  }
  if (!j.ok) throw new ApiError(j.error, res.status);
  return j.data;
}
export const GET = (u) => api('GET', u);
export const POST = (u, b) => api('POST', u, b || {});
export const PUT = (u, b) => api('PUT', u, b || {});
export const DEL = (u) => api('DELETE', u);
export const qs = (o) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? '?' + s : '';
};

const RU_ERRORS = [
  [/^Group capacity exceeded: group "(.+)" has (\d+) of (\d+) places taken/, (m) => `Группа «${m[1]}» заполнена: занято ${m[2]} из ${m[3]} мест. База данных отклонила зачисление.`],
  [/^Child age must be between 1 and 8 years/, () => 'Возраст ребёнка должен быть от 1 до 8 лет.'],
  [/^Only active children can be enrolled/, () => 'Зачислить можно только действующего ребёнка.'],
  [/^Child already has an enrollment that overlaps this period/, () => 'У ребёнка уже есть зачисление, которое пересекается по датам.'],
  [/^Group is not active/, () => 'Группа закрыта и не принимает детей.'],
  [/^Enrollment start date cannot be in the future/, () => 'Дата начала зачисления не может быть в будущем.'],
  [/^Transfer date cannot be in the future/, () => 'Дата перевода не может быть в будущем.'],
  [/^Child has no current enrollment/, () => 'У ребёнка нет текущего зачисления.'],
  [/^Child is already in this group/, () => 'Ребёнок уже в этой группе.'],
  [/^Transfer date must be later than the start/, () => 'Дата перевода должна быть позже начала текущего зачисления.'],
  [/^Reason must be graduated or withdrawn/, () => 'Причина выбытия: «выпуск» или «отчисление».'],
  [/^Attendance is already recorded after the requested end date/, () => 'После этой даты уже есть отметки посещаемости.'],
  [/^A closed enrollment cannot be reopened/, () => 'Закрытое зачисление нельзя открыть заново.'],
  [/^Child, group and start date of an enrollment are immutable/, () => 'Ребёнка, группу и дату начала зачисления менять нельзя. Используйте перевод.'],
  [/^Enrollment history cannot be deleted/, () => 'История зачислений не удаляется.'],
  [/^Transfer history is read-only/, () => 'История переводов доступна только для чтения.'],
  [/^New capacity is smaller than the number of children/, () => 'Новая вместимость меньше числа детей, которые сейчас в группе.'],
  [/^Only teaching staff can be assigned to a group/, () => 'В группу можно назначить только педагогического сотрудника.'],
  [/^This staff member is already assigned to the group/, () => 'Этот сотрудник уже работает в группе.'],
  [/^This teacher is already the lead teacher of another group/, () => 'Этот воспитатель уже ведущий в другой группе.'],
  [/^Specify the staff member who records attendance/, () => 'Некому записать отметку: в группе нет назначенного воспитателя.'],
  [/^Access denied: you are not assigned to this group/, () => 'Доступ запрещён: вы не назначены в эту группу.'],
  [/^Access denied: this child is not in your group/, () => 'Доступ запрещён: этот ребёнок не из вашей группы.'],
  [/^Child was not enrolled in (any|this) group on that date/, () => 'В эту дату ребёнок не был зачислен в группу.'],
  [/^Attendance cannot be recorded for a future date/, () => 'Посещаемость нельзя отметить на будущую дату.'],
  [/^Attendance record cannot be moved/, () => 'Отметку нельзя перенести на другого ребёнка или другую дату.'],
  [/^Schedule conflict: the group already has an activity/, () => 'Конфликт расписания: у группы уже есть занятие в это время.'],
  [/^Schedule conflict: the teacher is busy/, () => 'Конфликт расписания: педагог в это время занят.'],
  [/^Staff member is not active/, () => 'Сотрудник не работает в саду.'],
  [/^Overpayment rejected: only ([\d.]+) remains/, (m) => `Переплата отклонена: по счёту осталось оплатить только ${m[1]}.`],
  [/^Payer is not a registered parent/, () => 'Плательщик не является родителем или опекуном этого ребёнка.'],
  [/^Payment date cannot be in the future/, () => 'Дата платежа не может быть в будущем.'],
  [/^Payment not found or already cancelled/, () => 'Платёж не найден или уже отменён.'],
  [/^Payments cannot be deleted/, () => 'Платежи не удаляются, их можно только отменить.'],
  [/^Payments are immutable/, () => 'Платёж нельзя изменить. Разрешена только отмена.'],
  [/^A new payment must be completed/, () => 'Новый платёж должен быть в статусе «проведён».'],
  [/^Charge cannot be lower than the amount already paid/, () => 'Сумма счёта не может быть меньше уже оплаченной.'],
  [/^Child and month of a charge cannot be changed/, () => 'Ребёнка и месяц счёта менять нельзя.'],
  [/^Specify the staff member who received the payment/, () => 'Не указан сотрудник, принявший платёж.'],
  [/^Timesheet cannot be filled for a future date/, () => 'Табель нельзя заполнить на будущую дату.'],
  [/^The employee did not work here on this date/, () => 'В этот день сотрудник ещё не работал (или уже уволен).'],
  [/^The employee is on leave on this date/, () => 'В этот день у сотрудника отпуск или больничный.'],
  [/^Payroll for this month is already approved: the timesheet is closed/, () => 'Зарплата за этот месяц уже утверждена — табель закрыт. Сначала верните ведомость в черновик.'],
  [/^A timesheet mark cannot be moved/, () => 'Отметку нельзя перенести на другого сотрудника или дату.'],
  [/^Check constraint 'ck_staff_att_time'/, () => 'Время прихода указывается только если сотрудник пришёл.'],
  [/^Specify the salary/, () => 'Укажите оклад: у этой должности нет рекомендуемого оклада.'],
  [/^Salary cannot take effect before the hire date/, () => 'Оклад не может действовать раньше даты приёма на работу.'],
  [/^Salary history is read-only/, () => 'Историю окладов нельзя исправить задним числом. Добавьте новое изменение оклада.'],
  [/^Only a salary change that has not taken effect yet can be deleted/, () => 'Удалить можно только изменение оклада, которое ещё не вступило в силу.'],
  [/^A salary change cannot take effect in a past month/, () => 'Новый оклад не может начать действовать в прошедшем месяце.'],
  [/^Last working day cannot be in the future/, () => 'Последний рабочий день не может быть в будущем.'],
  [/^Termination date cannot be earlier than the hire date/, () => 'Дата увольнения раньше даты приёма.'],
  [/^Leave must be within the period of employment/, () => 'Отпуск или больничный должен быть в период работы сотрудника.'],
  [/^Leave overlaps another leave of this employee/, () => 'Даты пересекаются с другим отпуском или больничным этого сотрудника.'],
  [/^A new payroll row must be a draft/, () => 'Новая строка ведомости должна быть черновиком.'],
  [/^Employee and month of a payroll row cannot be changed/, () => 'Сотрудника и месяц в ведомости менять нельзя.'],
  [/^Payroll row is already paid/, () => 'Зарплата уже выплачена, строку менять нельзя.'],
  [/^Payroll must be approved before it is paid/, () => 'Сначала утвердите зарплату, потом отмечайте выплату.'],
  [/^Only a draft payroll row can be edited/, () => 'Менять можно только черновик. Верните строку в черновик.'],
  [/^Only a draft payroll row can be deleted/, () => 'Удалить можно только черновик ведомости.'],
  [/^Payroll cannot be calculated for a future month/, () => 'Зарплату нельзя рассчитать за будущий месяц.'],
  [/^Check constraint 'ck_payroll_net'/, () => 'Удержание больше начисленной суммы: к выплате не может быть меньше нуля.'],
  [/^Duplicate entry .* for key 'positions\.uq_positions_title'/, () => 'Такая должность уже есть.'],
  [/^Duplicate entry .* for key 'staff\.uq_staff_phone'/, () => 'Сотрудник с таким телефоном уже есть.'],
  [/^Duplicate entry .* for key 'staff\.uq_staff_db_login'/, () => 'Эта учётная запись уже привязана к другому сотруднику.'],
  [/^Duplicate entry .* for key 'salary_history\.uq_salary_staff_date'/, () => 'С этой даты оклад уже изменён. Выберите другую дату.'],
  [/^Check constraint 'ck_staff_phone'|^Check constraint 'ck_parents_phone'|^Check constraint 'ck_sp_emergency_phone'/, () => 'Телефон в формате +996555123456 (только цифры, 9–15 знаков).'],
  [/^Cannot delete or update a parent row.*fk_staff_position/, () => 'Эту должность нельзя удалить: на ней числятся сотрудники.'],
  [/^Check constraint 'ck_att_hours'/, () => 'Детский сад работает с 07:30 до 18:00: приход не раньше 07:30, уход не позже 18:00.'],
  [/^The kindergarten works from 07:30 to 18:00/, () => 'Детский сад работает с 07:30 до 18:00: занятие должно уложиться в это время.'],
  [/^Check constraint 'ck_fee_plans_(day_end|dinner)'/, () => 'Тариф: день заканчивается не позже 18:00, а ужин возможен, только если ребёнок остаётся до 17:30.'],
  [/^This benefit is already granted to the child for an overlapping period/, () => 'Эта льгота уже назначена ребёнку на пересекающийся период.'],
  [/^Check constraint 'ck_benefit_percent'/, () => 'Скидка в процентах не может быть больше 100%.'],
  [/^Check constraint 'ck_benefit_value'/, () => 'Размер льготы должен быть больше нуля.'],
  [/^Check constraint 'ck_child_benefit_dates'/, () => 'Льгота не может закончиться раньше, чем началась.'],
  [/^Duplicate entry .* for key 'benefits\.uq_benefits_name'/, () => 'Льгота с таким названием уже есть.'],
  [/^Cannot delete or update a parent row.*(fk_cb_benefit|fk_charge_benefit)/, () => 'Эту льготу нельзя удалить: она назначена детям или уже применена в счетах.'],
  [/^A document cannot be moved/, () => 'Документ нельзя перенести к другому ребёнку или другому типу.'],
  [/^Check constraint 'ck_cd_dates'/, () => 'Срок действия документа раньше даты выдачи.'],
  [/^Check constraint 'ck_cd_size'/, () => 'Файл больше 20 МБ.'],
  [/^Duplicate entry .* for key 'document_types\.uq_document_types_name'/, () => 'Такой тип документа уже есть.'],
  [/^Cannot delete or update a parent row.*fk_cd_type/, () => 'Этот тип нельзя удалить: такие документы уже загружены.'],
  [/^Child not found/, () => 'Ребёнок не найден.'],
  [/^This parent is not linked to the child/, () => 'Этот родитель не привязан к ребёнку.'],
  [/^A child must keep at least one parent or guardian/, () => 'У ребёнка должен остаться хотя бы один родитель или опекун.'],
  [/^Child has history/, () => 'У ребёнка есть история (группы или счета) — удалить нельзя. Поставьте статус «Выбыл».'],
  [/^Duplicate entry .* for key 'parents\.uq_parents_phone'/, () => 'Родитель с таким телефоном уже есть.'],
  [/^Duplicate entry .* for key 'parents\.uq_parents_email'/, () => 'Родитель с таким e-mail уже есть.'],
  [/^The end of the period is before its start/, () => 'Конец периода раньше начала.'],
  [/^A roster can be set for at most three months/, () => 'График можно задать максимум на три месяца за раз.'],
  [/^Unknown roster pattern/, () => 'Неизвестный режим графика.'],
  [/^Choose another week to copy to/, () => 'Выберите другую неделю, куда копировать.'],
  [/^A roster row cannot be moved/, () => 'Смену нельзя перенести на другого сотрудника или дату.'],
  [/^Duplicate entry .* for key 'work_shifts\.uq_work_shifts_(code|name)'/, () => 'Смена с таким кодом или названием уже есть.'],
  [/^Check constraint 'ck_shift_(order|hours)'/, () => 'Смена: конец позже начала, в пределах 05:00–20:00.'],
  [/^Cannot delete or update a parent row.*fk_roster_shift/, () => 'Эту смену нельзя удалить: она стоит в графиках.'],
  [/^Check constraint 'ck_staffing_(units|salary)'/, () => 'Штатное расписание: ставки не меньше нуля, оклад больше нуля.'],
  [/^Check constraint 'ck_annual_dates'/, () => 'Мероприятие не может закончиться раньше, чем началось.'],
  [/^Duplicate entry .* for key 'products\.uq_products_name'/, () => 'Такой продукт уже есть.'],
  [/^Duplicate entry .* for key 'dishes\.uq_dishes_name'/, () => 'Блюдо с таким названием уже есть.'],
  [/^Duplicate entry .* for key 'allergens\.uq_allergens_name'/, () => 'Такой аллерген уже есть.'],
  [/^Duplicate entry .* for key 'kg_groups\.uq_kg_groups_name'/, () => 'Группа с таким названием уже есть.'],
  [/^Duplicate entry .* for key 'fee_plans\.uq_fee_plans_name'/, () => 'Тариф с таким названием уже есть.'],
  [/^Duplicate entry .* for key 'activities\.uq_activities_name'/, () => 'Такой вид занятия уже есть.'],
  [/^Check constraint 'ck_kg_groups_capacity'/, () => 'В группе может быть от 1 до 40 мест.'],
  [/^Check constraint 'ck_kg_groups_ages'/, () => 'Возраст «до» не может быть меньше возраста «от».'],
  [/^Check constraint 'ck_fee_plans_fee'/, () => 'Плата за месяц должна быть больше нуля.'],
  [/^Out of range value for column '(calories_kcal|portion_g)'/, () => 'Калории и вес порции — целое число от 0 до 65 000.'],
  [/^Cannot delete or update a parent row.*fk_di_product/, () => 'Продукт нельзя удалить: он входит в состав блюд.'],
  [/^Check constraint 'ck_di_qty'/, () => 'Норма на порцию должна быть больше нуля.'],
  [/^This service is already connected to the child for an overlapping period/, () => 'Эта услуга уже подключена ребёнку на пересекающийся период.'],
  [/^This service is no longer offered/, () => 'Эта услуга больше не оказывается (выключена в справочнике).'],
  [/^A service row cannot be moved/, () => 'Услугу нельзя перенести к другому ребёнку.'],
  [/^Check constraint 'ck_service_price'/, () => 'Цена услуги должна быть больше нуля.'],
  [/^Check constraint 'ck_child_service_dates'/, () => 'Услуга не может закончиться раньше, чем началась.'],
  [/^Duplicate entry .* for key 'extra_services\.uq_extra_services_name'/, () => 'Услуга с таким названием уже есть.'],
  [/^Cannot delete or update a parent row.*(fk_cs_service|fk_chs_service)/, () => 'Услугу нельзя удалить: она подключена детям или уже есть в счетах. Выключите её («не оказывается»).'],
  [/^This document type is not meant for this person/, () => 'Этот тип документа предназначен для другой стороны (дети / сотрудники).'],
  [/^Documents of this type already exist: it cannot change/, () => 'Документы этого типа уже загружены — нельзя перевести тип между детьми и сотрудниками.'],
  [/^A document cannot be moved to another employee/, () => 'Документ нельзя перенести к другому сотруднику или типу.'],
  [/^Check constraint 'ck_sd_dates'/, () => 'Срок действия документа раньше даты выдачи.'],
  [/^Check constraint 'ck_sd_size'/, () => 'Файл больше 20 МБ.'],
  [/^Choose another year to copy to/, () => 'Выберите другой год, куда копировать.'],
  [/^Choose another group or another day to copy to/, () => 'Выберите другую группу или другой день, куда копировать.'],
  [/^Cannot delete or update a parent row.*fk_cb_benefit/, () => 'Эту льготу нельзя удалить: она назначена детям.'],
  [/^Cannot delete or update a parent row.*(fk_enroll_group|fk_gt_group|fk_schedule_group|fk_annual_group|fk_roster_group)/, () => 'Группу нельзя удалить: в ней есть история (дети, воспитатели, расписание). Сделайте её неактивной.'],
  [/^Cannot delete or update a parent row.*fk_child_fee_plan|^Cannot delete or update a parent row.*fee_plan/, () => 'Тариф нельзя удалить: на нём есть дети.'],
  [/^Cannot delete or update a parent row.*(fk_menu_dish|fk_dish)/, () => 'Блюдо нельзя удалить: оно есть в меню.'],
  [/^Cannot delete or update a parent row.*activity/, () => 'Вид занятия нельзя удалить: он стоит в расписании.'],
  [/^Cannot delete or update a parent row.*allergen/, () => 'Аллерген нельзя удалить: он указан у детей или блюд.'],
  [/^Only the administrator can do this/, () => 'Это может только администратор.'],
  [/^Weak password/, () => 'Пароль слишком простой: нужно не меньше 10 символов, буквы, цифры и спецсимвол, без логина внутри.'],
  [/^Incorrect current password/, () => 'Текущий пароль указан неверно.'],
  [/contradict the password history policy/, () => 'Этот пароль уже использовался недавно — придумайте новый.'],
  [/^Account is locked/, () => 'Учётная запись заблокирована после 5 неверных паролей. Разблокирует администратор MySQL (ALTER USER … ACCOUNT UNLOCK).'],
  [/^Request blocked: it did not come from this site/, () => 'Запрос отклонён: он пришёл не с этого сайта (защита от подделки запросов).'],
  [/^Too many requests/, () => 'Слишком много запросов подряд. Подождите минуту.'],
  [/^Session expired/, () => 'Сессия истекла, войдите снова.'],
  [/^Archive: attendance is kept/, () => 'Посещаемость хранится в архиве 5 лет и не удаляется. Отметку можно только изменить.'],
  [/^Archive: invoices are kept/, () => 'Счета хранятся в архиве 5 лет и не удаляются. Пересчитайте счёт вместо удаления.'],
  [/^Archive: the menu of past days/, () => 'Меню прошедших дней хранится в архиве 5 лет и не удаляется.'],
  [/^Archive: past events of the annual plan/, () => 'Прошедшие мероприятия годового плана хранятся 5 лет и не удаляются. Можно поставить статус «отменено».'],
  [/^Archive: past leaves/, () => 'Прошедшие отпуска и больничные хранятся 5 лет и не удаляются.'],
  [/^Duplicate entry .* for key 'product_categories\.uq_product_categories_name'/, () => 'Группа продуктов с таким названием уже есть.'],
  [/^Check constraint 'ck_pc_deliveries'/, () => 'Поставок в неделю — от 1 до 5.'],
  [/^In use: (\w+)/, (m) => ({
    groups: 'Группу нельзя удалить: в ней есть история (дети, воспитатели, расписание). Снимите галочку «Работает».',
    fee_plans: 'Тариф нельзя удалить: на нём есть дети или по нему выставлены счета.',
    services: 'Услугу нельзя удалить: она подключена детям или уже есть в счетах. Снимите галочку «Оказывается».',
    benefits: 'Льготу нельзя удалить: она назначена детям или уже применена в счетах.',
    positions: 'Должность нельзя удалить: на ней числятся сотрудники.',
    shifts: 'Смену нельзя удалить: она стоит в графиках.',
    activities: 'Вид занятия нельзя удалить: он стоит в расписании.',
    dishes: 'Блюдо нельзя удалить: оно есть в меню.',
    allergens: 'Аллерген нельзя удалить: он указан у детей или в блюдах.',
    products: 'Продукт нельзя удалить: он входит в состав блюд.',
    document_types: 'Тип документа нельзя удалить: такие документы уже загружены.',
    product_categories: 'Группу нельзя удалить: в ней есть продукты. Сначала перенесите их в другую группу.',
  }[m[1]] || 'Запись нельзя удалить: она используется в других данных.')],
  [/^Cannot delete or update a parent row: a foreign key constraint fails$/, () => 'Нельзя удалить: на эту запись ссылаются другие данные (история, счета, расписание). Вместо удаления сделайте её неактивной или исправьте.'],
];
export function humanError(err) {
  const info = (err && err.info) || { message: err && err.message };
  const raw = info.message || String(err);
  const errno = info.errno || 0;
  let text = raw;
  if (lang === 'ru') {
    for (const [re, fn] of RU_ERRORS) { const m = raw.match(re); if (m) { text = fn(m); break; } }
    if (text === raw) {
      if (errno === 1142 || errno === 1370 || errno === 1143 || errno === 1044) text = 'Нет прав: учётная запись MySQL не может выполнить это действие. Так база защищает данные.';
      else if (errno === 1062) text = 'Такая запись уже есть: значение должно быть уникальным.';
      else if (errno === 3819) text = 'Значение не проходит проверку (CHECK) в базе данных.';
      else if (errno === 1452) text = 'Связанная запись не найдена (нарушен внешний ключ).';
      else if (errno === 1451) text = 'Нельзя удалить: на запись ссылаются другие данные.';
      else if (errno === 1048) text = 'Не заполнено обязательное поле.';
      else if (errno === 1292 || errno === 1366 || errno === 1265) text = 'Неверный формат значения (дата, время или число).';
      else if (errno === 1406) text = 'Значение слишком длинное для поля.';
    }
  } else if (errno === 1142 || errno === 1370 || errno === 1143 || errno === 1044) {
    text = 'Permission denied: this MySQL account is not allowed to do this. That is how the database protects the data.';
  }
  return { text, raw, errno, denied: !!info.denied };
}
export function errorNotice(err, tone = 'bad') {
  const he = humanError(err);
  return h('div', { class: 'notice notice--' + tone, role: 'alert' },
    h('strong', null, he.text),
    he.text !== he.raw ? h('span', { class: 'notice__raw' }, L('Ответ базы данных: ', 'Database says: '), he.raw) : null);
}

export function humanResult(r) {
  const s = r && (r.result || r);
  if (typeof s !== 'string' || lang === 'en') return typeof s === 'string' ? s : '';
  let m;
  if ((m = s.match(/^Enrolled\. Group "(.+)": (\d+) of (\d+) places taken/))) return `Зачислен. Группа «${m[1]}»: занято ${m[2]} из ${m[3]} мест`;
  if ((m = s.match(/^Child marked as (\w+)/))) return m[1] === 'graduated' ? 'Ребёнок выпущен из сада' : 'Ребёнок отчислен';
  const map = { 'Child and parent registered': 'Ребёнок и родитель зарегистрированы', 'Parent linked to child': 'Родитель добавлен к ребёнку', 'Child transferred': 'Ребёнок переведён в другую группу',
    'Attendance saved': 'Отметка сохранена', 'Payment cancelled': 'Платёж отменён', 'Employee hired': 'Сотрудник принят на работу',
    'Salary changed': 'Оклад изменён', 'Timesheet saved': 'Табель сохранён', 'Employee dismissed': 'Сотрудник уволен',
    'Child saved': 'Данные ребёнка сохранены', 'Link saved': 'Сохранено', 'Parent unlinked': 'Родитель отвязан от ребёнка', 'Child deleted': 'Карточка ребёнка удалена' };
  return map[s] || s;
}

const T = (ru, en) => ({ ru, en });
const pick = (o) => (o ? (lang === 'en' ? o.en : o.ru) : '');
export const ROLE_LABEL = {
  admin: L('Администратор', 'Administrator'), teacher: L('Воспитатель', 'Teacher'), nurse: L('Медсестра', 'Nurse'),
  cook: L('Повар', 'Cook'), accountant: L('Бухгалтер', 'Accountant'), methodist: L('Методист', 'Methodist'),
};
const LABELS = {
  attendance: { present: T('Присутствует', 'Present'), sick: T('Болеет', 'Sick'), excused: T('Уважительная причина', 'Excused'), unexcused: T('Без причины', 'Unexcused') },
  attendanceShort: { present: T('Пришёл', 'Present'), sick: T('Болеет', 'Sick'), excused: T('Уважит.', 'Excused'), unexcused: T('Без причины', 'Unexcused') },
  childStatus: { active: T('Посещает', 'Active'), graduated: T('Выпущен', 'Graduated'), withdrawn: T('Выбыл', 'Withdrawn') },
  relationship: { mother: T('мать', 'mother'), father: T('отец', 'father'), guardian: T('опекун', 'guardian'), grandmother: T('бабушка', 'grandmother'), grandfather: T('дедушка', 'grandfather'), other: T('другое', 'other'), 'primary contact': T('основной контакт', 'primary contact') },
  meal: { breakfast: T('Завтрак', 'Breakfast'), lunch: T('Обед', 'Lunch'), snack: T('Полдник', 'Snack'), dinner: T('Ужин', 'Dinner') },
  severity: { mild: T('лёгкая', 'mild'), moderate: T('средняя', 'moderate'), severe: T('тяжёлая', 'severe') },
  method: { cash: T('Наличные', 'Cash'), card: T('Карта', 'Card'), bank_transfer: T('Банковский перевод', 'Bank transfer'), mobile_app: T('Мобильное приложение', 'Mobile app') },
  payStatus: { paid: T('Оплачен', 'Paid'), 'partially paid': T('Частично', 'Partly paid'), unpaid: T('Не оплачен', 'Unpaid') },
  ledger: { completed: T('Проведён', 'Completed'), cancelled: T('Отменён', 'Cancelled') },
  category: { class: T('Занятие', 'Class'), meal: T('Питание', 'Meal'), rest: T('Отдых и сон', 'Rest'), walk: T('Прогулка', 'Walk'), play: T('Игры', 'Play') },
  gender: { M: T('М', 'M'), F: T('Ж', 'F') },
  teacherRole: { lead: T('ведущий', 'lead'), assistant: T('помощник', 'assistant'), cover: T('замещает сегодня', 'covering today') },
  benefitKind: { percent: T('процент от оплаты', 'percent of the fee'), fixed: T('фиксированная сумма', 'fixed amount') },
  docStatus: { ok: T('Есть', 'Received'), expiring: T('Скоро истекает', 'Expires soon'), expired: T('Просрочен', 'Expired'), missing: T('Нет', 'Missing'), none: T('Не требуется', 'Optional') },
  planCategory: { education: T('Воспитательная работа', 'Education'), holiday: T('Праздники', 'Holidays'), methodical: T('Методическая работа', 'Methodical'),
    parents: T('Работа с родителями', 'Parents'), health: T('Здоровье', 'Health'), admin: T('Хозяйственная работа', 'Administration') },
  planStatus: { planned: T('Запланировано', 'Planned'), done: T('Проведено', 'Done'), cancelled: T('Отменено', 'Cancelled') },
  rosterPattern: { weekdays: T('Пн–Пт', 'Mon–Fri'), daily: T('Каждый день', 'Every day'), '2x2': T('2 через 2', '2 on / 2 off') },
  unit: { kg: T('кг', 'kg'), l: T('л', 'l'), pcs: T('шт', 'pcs') },
  endReason: { transfer: T('перевод', 'transfer'), graduated: T('выпуск', 'graduation'), withdrawn: T('отчисление', 'withdrawal') },
  leaveType: { vacation: T('Отпуск', 'Vacation'), sick: T('Больничный', 'Sick leave'), unpaid: T('За свой счёт', 'Unpaid leave'), study: T('Учебный отпуск', 'Study leave') },
  education: { secondary: T('Среднее', 'Secondary'), vocational: T('Среднее специальное', 'Vocational'), higher: T('Высшее', 'Higher'), master: T('Магистратура', 'Master’s') },
  payroll: { draft: T('Черновик', 'Draft'), approved: T('Утверждено', 'Approved'), paid: T('Выплачено', 'Paid') },
  serviceCategory: { safety: T('Безопасность', 'Safety'), education: T('Развитие и обучение', 'Education'), sport: T('Спорт и танцы', 'Sport'),
    health: T('Здоровье', 'Health'), care: T('Уход', 'Care'), events: T('Праздники и поездки', 'Events') },
  billing: { monthly: T('каждый месяц', 'monthly'), one_time: T('разово', 'one-time') },
  appliesTo: { child: T('Дети', 'Children'), staff: T('Сотрудники', 'Staff') },
  auditAction: { insert: T('добавлено', 'added'), update: T('изменено', 'changed'), delete: T('удалено', 'deleted') },
  staffMark: { present: T('Явка', 'Present'), late: T('Опоздание', 'Late'), absent: T('Прогул', 'Absent') },
};
export const lbl = (kind, value) => pick(LABELS[kind] && LABELS[kind][value]) || (value === null || value === undefined ? '' : String(value));
export const optionsOf = (kind, values) => (values || Object.keys(LABELS[kind] || {})).map((v) => ({ value: v, label: lbl(kind, v) }));
export const WEEKDAYS = [L('Понедельник', 'Monday'), L('Вторник', 'Tuesday'), L('Среда', 'Wednesday'), L('Четверг', 'Thursday'), L('Пятница', 'Friday'), L('Суббота', 'Saturday'), L('Воскресенье', 'Sunday')];
export const WEEKDAYS_SHORT = [L('Пн', 'Mon'), L('Вт', 'Tue'), L('Ср', 'Wed'), L('Чт', 'Thu'), L('Пт', 'Fri'), L('Сб', 'Sat'), L('Вс', 'Sun')];
export const MEALS = ['breakfast', 'lunch', 'snack', 'dinner'];
export const OPEN_TIME = '07:30';
export const CLOSE_TIME = '18:00';

export const pad = (n) => String(n).padStart(2, '0');
export const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
export function weekdayOf(iso) { const [y, m, d] = iso.split('-').map(Number); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; }
export function mondayOf(iso) { return addDays(iso, -weekdayOf(iso)); }
export function fmtDate(s) {
  if (!s) return '';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(s);
  return lang === 'en' ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : `${m[3]}.${m[2]}.${m[1]}`;
}
export function fmtLongDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}
export function fmtMonth(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})/);
  if (!m) return String(s || '');
  return new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export const fmtTime = (t) => (t ? String(t).slice(0, 5) : '');
export const fmtMoney = (n) => (n === null || n === undefined || n === '' ? '' : `${Number(n).toLocaleString(LOCALE, { maximumFractionDigits: 2 })} ${L('сом', 'KGS')}`);
export const fmtNum = (n) => Number(n || 0).toLocaleString(LOCALE);
export const fmtPct = (n) => (n === null || n === undefined ? '' : `${Number(n).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}%`);
export const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join('').toUpperCase();
export function plural(n, one, few, many) {
  if (lang === 'en') return n === 1 ? one : many;
  const a = Math.abs(n) % 100; const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  return b === 1 ? one : many;
}

const GROUP_COLORS = { 'зайчики': ['#d6457e', '#fff'], 'солнышко': ['#e09a00', '#2b2100'], 'звёздочки': ['#6d55f0', '#fff'], 'радуга': ['#14957a', '#fff'] };
const FALLBACK = [['#2446e0', '#fff'], ['#c0561b', '#fff'], ['#0e8aa8', '#fff'], ['#8a4fd1', '#fff'], ['#5a7d1e', '#fff']];
export function groupStyle(name, id) {
  const c = GROUP_COLORS[String(name || '').toLowerCase()] || FALLBACK[(Number(id) || 0) % FALLBACK.length];
  return { '--g': c[0], '--g-ink': c[1] };
}

export function chip(text, tone) { return h('span', { class: 'chip' + (tone ? ' chip--' + tone : '') }, text); }
export const groupChip = (name, id) => h('span', { class: 'chip chip--group', style: groupStyle(name, id) }, name || '');
const TONES = {
  childStatus: { active: 'ok', graduated: 'info', withdrawn: '' },
  attendance: { present: 'ok', sick: 'warn', excused: 'info', unexcused: 'bad' },
  payStatus: { paid: 'ok', 'partially paid': 'warn', unpaid: 'bad' },
  ledger: { completed: 'ok', cancelled: '' },
  severity: { mild: 'info', moderate: 'warn', severe: 'bad' },
  payroll: { draft: '', approved: 'info', paid: 'ok' },
  leaveType: { vacation: 'info', sick: 'warn', unpaid: '', study: 'info' },
  docStatus: { ok: 'ok', expiring: 'warn', expired: 'bad', missing: 'bad', none: '' },
  planStatus: { planned: 'info', done: 'ok', cancelled: '' },
};
export const statusChip = (kind, value) => chip(lbl(kind === 'attendance' ? 'attendance' : kind, value), (TONES[kind] || {})[value] || '');

export function cubbies({ name, id, capacity, roster = [], taken }) {
  const used = taken !== undefined ? taken : roster.length;
  const n = Math.max(capacity || 0, used);
  const free = n - used;
  return h('div', { class: 'capbar', style: groupStyle(name, id) },
    h('div', { class: 'capbar__cells', role: 'img', 'aria-label': `${name}: ${used} / ${n}` },
      Array.from({ length: n }, (_, i) => h('i', { class: i < used ? 'is-on' : '' }))),
    h('div', { class: 'capbar__text' }, h('b', null, `${used} ${L('из', 'of')} ${n}`), ' ',
      free > 0 ? h('span', { class: 'muted' }, L(`· свободно ${free}`, `· ${free} free`)) : h('span', { class: 'capbar__full' }, L('· мест нет', '· full'))));
}

export function panel(...kids) { return h('div', { class: 'panel' }, kids); }
export function emptyState(title, text) { return h('div', { class: 'empty' }, h('strong', null, title), text ? h('div', null, text) : null); }
export function loading(text) { return h('div', { class: 'loading' }, text || L('Загрузка…', 'Loading…')); }

export function table({ cols, rows, empty, onRow, rowClass, foot }) {
  if (!rows || !rows.length) return panel(emptyState(empty || L('Нет данных', 'No data')));
  const thead = h('thead', null, h('tr', null, cols.map((c) => h('th', { class: c.cls || '' }, c.label))));
  const tbody = h('tbody', null, rows.map((r) => {
    const tr = h('tr', { class: [onRow ? 'is-clickable' : '', rowClass ? rowClass(r) : ''].join(' ').trim(), tabindex: onRow ? 0 : null },
      cols.map((c) => h('td', { class: c.cls || '' }, c.render ? c.render(r) : (r[c.key] === null || r[c.key] === undefined ? '' : r[c.key]))));
    if (onRow) {
      tr.addEventListener('click', (e) => { if (!e.target.closest('a, button, input, select')) onRow(r); });
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.target.closest('a, button, input, select')) onRow(r); });
    }
    return tr;
  }));
  const tf = foot ? h('tfoot', null, foot) : null;
  return h('div', { class: 'panel scroll-x' }, h('table', { class: 'tbl' }, thead, tbody, tf));
}

export function pageHead({ title, sub, actions, crumb }) {
  return h('div', null,
    crumb || null,
    h('div', { class: 'page-head' },
      h('div', { class: 'page-head__text' }, h('h1', { class: 'page-title' }, title), sub ? h('p', { class: 'page-sub' }, sub) : null),
      actions && actions.length ? h('div', { class: 'page-actions' }, actions) : null));
}
export function section(title, note, body, actions) {
  return h('section', { class: 'section' },
    h('div', { class: 'section__head' }, h('h2', { class: 'section__title' }, title), note ? h('span', { class: 'section__note' }, note) : null, actions ? h('span', { class: 'grow' }) : null, actions || null),
    body);
}
export function stat(n, label, { tone, unit } = {}) {
  return h('div', { class: 'stat' + (tone ? ' stat--' + tone : '') },
    h('div', { class: 'stat__n' }, n, unit ? h('small', null, unit) : null), h('div', { class: 'stat__l' }, label));
}
export const stats = (...items) => h('div', { class: 'stats' }, items);
export function btn(label, onclick, { kind = '', small = false, type = 'button', disabled = false, title } = {}) {
  return h('button', { class: ['btn', kind ? 'btn--' + kind : '', small ? 'btn--small' : ''].join(' ').trim(), type, onclick, disabled, title }, label);
}
export function link(label, href, { kind = '', small = false } = {}) {
  return h('a', { class: ['btn', kind ? 'btn--' + kind : '', small ? 'btn--small' : ''].join(' ').trim(), href }, label);
}

export function field(label, control, { hint, span2 = false } = {}) {
  return h('label', { class: 'field' + (span2 ? ' span2' : '') }, h('span', { class: 'field__label' }, label), control, hint ? h('span', { class: 'field__hint' }, hint) : null);
}
export function input(name, props = {}) {
  return h('input', { class: 'input', name, type: props.type || 'text', value: props.value, required: !!props.required, placeholder: props.placeholder,
    min: props.min, max: props.max, step: props.step, maxlength: props.maxlength, autocomplete: 'off', readOnly: props.readOnly, pattern: props.pattern, title: props.title });
}
export function textarea(name, props = {}) { return h('textarea', { class: 'textarea', name, rows: props.rows || 3, maxlength: props.maxlength }, props.value || ''); }
export function select(name, options, props = {}) {
  const el = h('select', { class: 'select', name, required: !!props.required },
    props.blank !== undefined ? h('option', { value: '' }, props.blank) : null,
    options.map((o) => h('option', { value: o.value, disabled: !!o.disabled }, o.label)));
  if (props.value !== undefined && props.value !== null) el.value = String(props.value);
  return el;
}
export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}

let toastBox = null;
export function toast(msg, { tone = 'ok', detail, ms = 4200 } = {}) {
  if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
  const t = h('div', { class: 'toast' + (tone === 'bad' ? ' toast--bad' : '') }, msg, detail ? h('small', null, detail) : null);
  toastBox.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function openModal({ title, sub, build, submitLabel, kind = 'primary', onSubmit, cancelLabel }) {
  return new Promise((resolve) => {
    const errBox = h('div');
    const form = h('form', { class: 'modal__form', novalidate: false });
    const body = h('div', { class: 'modal__body' }, errBox, build ? build(form) : null);
    const submit = h('button', { class: 'btn btn--' + kind, type: 'submit' }, submitLabel || L('Сохранить', 'Save'));
    const cancel = h('button', { class: 'btn', type: 'button' }, cancelLabel || L('Отмена', 'Cancel'));
    const dlg = h('dialog', { class: 'modal' }, form);
    form.append(h('div', { class: 'modal__head' }, h('h2', { class: 'modal__title' }, title), sub ? h('p', { class: 'modal__sub' }, sub) : null), body,
      h('div', { class: 'modal__foot' }, onSubmit ? cancel : null, submit));
    let result = null;
    const close = () => { dlg.close(); };
    cancel.addEventListener('click', close);
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit) { close(); return; }
      clear(errBox);
      submit.disabled = true;
      try {
        result = await onSubmit(formValues(form), form);
        if (result === undefined) result = true;
        close();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        mount(errBox, errorNotice(err));
        body.scrollTop = 0;
        submit.disabled = false;
      }
    });
    document.body.appendChild(dlg);
    dlg.showModal();
    const first = form.querySelector('input:not([readonly]):not([type=hidden]), select, textarea');
    if (first) first.focus();
  });
}
export function confirmBox({ title, text, confirmLabel, danger = false }) {
  return openModal({
    title, build: () => h('p', null, text), submitLabel: confirmLabel || L('Подтвердить', 'Confirm'), kind: danger ? 'danger' : 'primary',
    onSubmit: async () => true,
  }).then((r) => r === true);
}

export function downloadCsv(filename, columns, rows) {
  const esc = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
    return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(';')];
  for (const r of rows) lines.push(columns.map((c) => esc(c.csv ? c.csv(r) : r[c.key])).join(';'));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export async function downloadExport(name, params = {}) {
  let res;
  try { res = await fetch('/api/export/' + name + qs(params), { credentials: 'same-origin' }); } catch (_) { toast(L('Нет связи с сервером', 'No connection'), { tone: 'bad' }); return; }
  if (!res.ok) {
    let msg = L('Не удалось скачать', 'Download failed');
    try { const j = await res.json(); msg = humanError(new ApiError(j.error, res.status)).text; } catch (_) {}
    toast(msg, { tone: 'bad', ms: 8000 });
    return;
  }
  const blob = await res.blob();
  const fn = ((res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || name + '.csv';
  const a = h('a', { href: URL.createObjectURL(blob), download: fn });
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export const csvBtn = (name, params, label) => btn(label || L('Скачать CSV', 'Download CSV'),
  () => downloadExport(name, typeof params === 'function' ? params() : params || {}), { title: L('Файл для Excel / Google Таблиц', 'File for Excel / Google Sheets') });

export function pickMenu(anchor, options, title) {
  document.querySelectorAll('.cellmenu').forEach((x) => x.remove());
  return new Promise((resolve) => {
    let closed = false;
    const done = (v) => {
      if (closed) return; closed = true;
      box.remove();
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('keydown', keys, true);
      resolve(v);
      anchor.focus();
    };
    const buttons = options.map((o) => h('button', { type: 'button', class: 'cellmenu__opt' + (o.tone ? ' cellmenu--' + o.tone : ''), role: 'menuitem', onclick: () => done(o.value) },
      o.code ? h('b', { class: 'cellmenu__code' }, o.code) : null, h('span', null, o.label)));
    const box = h('div', { class: 'cellmenu', role: 'menu', 'aria-label': title || '' }, title ? h('div', { class: 'cellmenu__title' }, title) : null, buttons);
    const outside = (e) => { if (!box.contains(e.target)) done(undefined); };
    const keys = (e) => {
      const i = buttons.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); done(undefined); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
      else if (e.key === 'Tab') { done(undefined); }
    };
    document.body.appendChild(box);
    const r = anchor.getBoundingClientRect();
    const top = r.bottom + 4 + box.offsetHeight > innerHeight ? r.top - box.offsetHeight - 4 : r.bottom + 4;
    box.style.top = `${Math.max(8, top) + scrollY}px`;
    box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + scrollX}px`;
    buttons[0].focus();
    setTimeout(() => { document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', keys, true); });
  });
}

export const NAV = {
  admin: ['index', 'children', 'groups', 'attendance', 'timesheet', 'roster', 'schedule', 'meals', 'medical', 'finance', 'staff', 'payroll', 'documents', 'reports', 'archive', 'exports', 'settings'],
  methodist: ['index', 'schedule', 'plan', 'exports'],
  teacher: ['index', 'attendance', 'children', 'groups', 'schedule', 'meals', 'plan', 'exports'],
  nurse: ['index', 'medical', 'plan', 'exports'],
  cook: ['index', 'meals', 'food', 'plan', 'exports'],
  accountant: ['index', 'finance', 'payroll', 'reports', 'food', 'exports'],
};
const EXTRA = { admin: ['food', 'plan'] };
const ALIAS = { child: 'children', group: 'groups', employee: 'staff' };
const OPEN_PAGES = ['access'];
function navLabel(page, role) {
  const m = {
    index: L('Главная', 'Home'), children: role === 'teacher' ? L('Мои дети', 'My children') : L('Дети', 'Children'),
    groups: role === 'teacher' ? L('Моя группа', 'My group') : L('Группы', 'Groups'), staff: L('Сотрудники', 'Staff'),
    attendance: role === 'teacher' ? L('Отметить детей', 'Take attendance') : L('Посещаемость', 'Attendance'),
    schedule: L('Расписание', 'Timetable'), meals: L('Питание', 'Meals'), medical: L('Медицина', 'Medical'),
    finance: L('Оплата за сад', 'Fees'), payroll: L('Зарплата', 'Payroll'), reports: L('Отчёты', 'Reports'), access: L('Права и пароль', 'Access and password'),
    timesheet: L('Явка сотрудников', 'Staff attendance'), roster: L('Графики смен', 'Shift rosters'), food: L('Продукты', 'Food products'), plan: L('Годовой план', 'Annual plan'),
    documents: L('Документы', 'Documents'), exports: L('Выгрузки CSV', 'CSV exports'), settings: L('Справочники', 'Reference data'),
    archive: L('Архив', 'Archive'),
  };
  return m[page];
}
const ICONS = {
  index: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  children: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
  groups: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  attendance: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  schedule: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  meals: 'M3 11h18a9 9 0 0 1-18 0zM8 3c0 2 2 2 2 4M14 3c0 2 2 2 2 4',
  medical: 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z',
  finance: 'M3 7h15a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 7l12-4v4M17 14h.01',
  staff: 'M4 4h16v16H4zM9 10a3 3 0 1 0 6 0 3 3 0 0 0-6 0M7.5 17.5a5 5 0 0 1 9 0',
  payroll: 'M2 7h20v10H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 7v10M18 7v10',
  reports: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  timesheet: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2M16 19l2 2 4-4',
  roster: 'M3 5h18v15H3zM3 10h18M8 5v15M13 5v15M17 3v4M7 3v4',
  food: 'M5 8h14l-1.5 12h-11zM9 8V6a3 3 0 0 1 6 0v2',
  plan: 'M5 21V4M5 4h11l-2 4 2 4H5',
  documents: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  exports: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  archive: 'M3 5h18v4H3zM5 9v10h14V9M10 13h4',
  settings: 'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4',
  access: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  lang: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z',
  code: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'ico');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[name] || ''); svg.appendChild(path);
  return svg;
}
export const state = { me: null };

const SQLKEY = 'kg_show_sql';
const sqlVisible = () => { try { return localStorage.getItem(SQLKEY) === '1'; } catch (_) { return false; } };

function buildSqlBar() {
  const count = h('span', { class: 'sqlbar__count' }, '0');
  const last = h('span', { class: 'sqlbar__last' });
  const list = h('div');
  const panelEl = h('div', { class: 'sqlbar__panel', hidden: true },
    h('div', { class: 'sqlbar__tools' },
      h('span', null, L('Каждое действие в приложении превращается в SQL к базе kindergarten_db. Запросы идут от имени учётной записи ', 'Every action in the app becomes SQL against kindergarten_db. Queries run as the account '), h('b', null, state.me.login)),
      h('button', { type: 'button', onclick: () => sqlLog.clear() }, L('Очистить', 'Clear'))),
    list);
  const bar = h('button', { class: 'sqlbar__bar', type: 'button', 'aria-expanded': 'false' }, h('span', { class: 'sqlbar__tag' }, L('SQL-журнал', 'SQL log')), count, last);
  const root = h('div', { class: 'sqlbar' }, bar, panelEl);
  bar.addEventListener('click', () => {
    const open = panelEl.hidden;
    panelEl.hidden = !open;
    bar.setAttribute('aria-expanded', String(open));
    document.body.style.paddingBottom = open ? '40vh' : '';
  });
  const fmtT = (t) => new Date(t).toLocaleTimeString(LOCALE, { hour12: false });
  const render = () => {
    const es = sqlLog.entries;
    count.textContent = String(es.length);
    const lastE = es[es.length - 1];
    count.classList.toggle('is-bad', !!lastE && !lastE.ok);
    last.textContent = lastE ? lastE.sql.replace(/\s+/g, ' ') : L('Пока нет запросов', 'No queries yet');
    mount(list, es.slice().reverse().map((e) => h('div', { class: 'sqlbar__item' },
      h('div', null, h('span', { class: 'sqlbar__meta' }, fmtT(e.t)), h('span', { class: e.ok ? 'sqlbar__ok' : 'sqlbar__err' }, e.ok ? 'OK' : 'ERROR'),
        h('span', { class: 'sqlbar__meta' }, ` ${e.ms} ms  ${e.via || ''}`)),
      h('div', { class: 'sqlbar__sql' }, e.sql), e.err ? h('div', { class: 'sqlbar__msg' }, e.err) : null)));
  };
  window.addEventListener('kg:sql', render);
  render();
  return root;
}

export function buildShell(me, page) {
  const cur = ALIAS[page] || page;
  const nav = h('nav', { class: 'nav', 'aria-label': L('Разделы', 'Sections') },
    (NAV[me.role] || []).map((p) => h('a', { href: p === 'index' ? 'index.html' : p + '.html', 'aria-current': p === cur ? 'page' : null }, icon(p), h('span', null, navLabel(p, me.role)))));
  const isAdminUser = me.role === 'admin';
  const showSql = isAdminUser && sqlVisible();
  const footBtn = (ic, label, onclick, extra = {}) => h('button', { class: 'rail__btn', type: 'button', onclick, ...extra }, icon(ic), h('span', null, label));
  const rail = h('aside', { class: 'rail' },
    h('a', { class: 'brand', href: 'index.html' }, h('span', { class: 'brand__mark', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
      h('span', { class: 'brand__name' }, 'Sunny Kids', h('span', { class: 'brand__sub' }, L('Детский сад', 'Kindergarten')))),
    nav,
    h('div', { class: 'rail__foot' },
      h('div', { class: 'who' }, h('span', { class: 'who__name' }, me.name || ROLE_LABEL[me.role]), h('span', { class: 'who__role' }, me.position || ROLE_LABEL[me.role])),
      h('div', { class: 'rail__row' },
        h('a', { class: 'rail__btn' + (cur === 'access' ? ' is-on' : ''), href: 'access.html' }, icon('access'), h('span', null, navLabel('access'))),
        footBtn('lang', lang === 'ru' ? 'English' : 'Русский', () => setLang(lang === 'ru' ? 'en' : 'ru')),
        isAdminUser ? footBtn('code', showSql ? L('Скрыть SQL', 'Hide SQL') : L('Показать SQL', 'Show SQL'), () => {
          try { localStorage.setItem(SQLKEY, showSql ? '0' : '1'); } catch (_) {}
          location.reload();
        }, { 'aria-pressed': showSql ? 'true' : 'false' }) : null,
        footBtn('logout', L('Выйти', 'Sign out'), async () => { try { await POST('/api/logout'); } catch (_) {} sqlLog.clear(); location.href = 'login.html'; }))));
  const main = h('main', { class: 'main', id: 'main' });
  const app = document.getElementById('app');
  mount(app, h('div', { class: 'shell' + (showSql ? ' has-sql' : '') }, rail, h('div', { class: 'main-wrap' }, main), showSql ? buildSqlBar() : null));
  return main;
}

function noAccess(me) {
  return h('div', null, pageHead({ title: L('Этот раздел вам недоступен', 'This section is not available to you'), sub: L('Для роли «' + ROLE_LABEL[me.role] + '» эти данные закрыты. Так настроена сама база данных.', 'These data are closed for the role "' + ROLE_LABEL[me.role] + '". The database itself is set up this way.') }),
    h('a', { class: 'btn btn--primary', href: 'index.html' }, L('На главную', 'Back to home')));
}

export async function boot(page, run) {
  let me;
  try { me = await GET('/api/me'); } catch (e) { if (e.status === 401) return; mount(document.getElementById('app'), h('div', { class: 'main' }, errorNotice(e))); return; }
  state.me = me;
  const main = buildShell(me, page);
  const gate = ALIAS[page] || page;
  document.title = `${navLabel(gate, me.role) || ''} · Sunny Kids`;
  if (!OPEN_PAGES.includes(gate) && !(NAV[me.role] || []).includes(gate) && !(EXTRA[me.role] || []).includes(gate)) { main.appendChild(noAccess(me)); return; }
  main.appendChild(loading());
  try {
    clear(main);
    await run({ me, main, role: me.role });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return;
    console.error(e);
    mount(main, pageHead({ title: L('Не удалось загрузить страницу', 'Could not load the page') }), errorNotice(e));
  }
}
export const isAdmin = () => state.me && state.me.role === 'admin';
export const params = () => new URLSearchParams(location.search);
