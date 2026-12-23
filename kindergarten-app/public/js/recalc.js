import { h, L, POST, confirmBox, toast, humanError, fmtMonth } from './app.js';

export async function recalcPayroll(month) {
  const ok = await confirmBox({
    title: L(`Пересчитать зарплату за ${fmtMonth(month + '-01')}?`, `Recalculate the payroll for ${fmtMonth(month + '-01')}?`),
    text: h('span', null,
      L('База заново возьмёт оклады, табель явки, отпуска и больничные. ', 'The database takes salaries, the timesheet and leaves again. '),
      L('Утверждённые строки вернутся в черновик, премии и удержания сохранятся. Выплаченные строки не меняются. Новые сотрудники добавятся.',
        'Approved rows go back to draft, bonuses and deductions are kept. Paid rows do not change. New employees are added.')),
    confirmLabel: L('Пересчитать всё', 'Recalculate everything'),
  });
  if (!ok) return null;
  try {
    const r = await POST('/api/payroll/recalculate', { month });
    toast(L('Зарплата пересчитана', 'Payroll recalculated'), {
      detail: L(`Пересчитано строк: ${r.rows_recalculated}, добавлено: ${r.rows_created}, возвращено в черновик: ${r.reverted_to_draft}, выплаченных не тронуто: ${r.kept_paid}`,
        `Recalculated: ${r.rows_recalculated}, added: ${r.rows_created}, back to draft: ${r.reverted_to_draft}, paid untouched: ${r.kept_paid}`),
      ms: 8000,
    });
    return r;
  } catch (e) { toast(humanError(e).text, { tone: 'bad', ms: 8000 }); return null; }
}
