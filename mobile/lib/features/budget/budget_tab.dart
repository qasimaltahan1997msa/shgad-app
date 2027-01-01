import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';
import '../../core/accounting/accounting_engine.dart';
import '../../core/accounting/money.dart';
import '../../core/l10n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/baqi_store.dart';

class BudgetTab extends StatelessWidget {
  final BaqiStore store;
  const BudgetTab({super.key, required this.store});

  void _editDiscretionaryCap(BuildContext context, AppStrings s) {
    final ctrl = TextEditingController(
      text: store.discretionaryCapMinor != null ? store.discretionaryCapMinor.toString() : '',
    );
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.t('السقف العام للإنفاق الاختياري', 'Overall Discretionary Cap')),
        content: TextField(
          controller: ctrl,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(
            hintText: s.t('اتركه فارغاً لإلغاء السقف', 'Leave blank to remove cap'),
            suffixText: store.activeCurrency,
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(s.t('إلغاء', 'Cancel'))),
          ElevatedButton(
            onPressed: () async {
              final raw = ctrl.text.trim();
              if (raw.isEmpty) {
                await store.setDiscretionaryCap(null);
              } else {
                final val = Money.parseToMinor(raw, store.activeCurrency);
                if (val != null && val >= 0) await store.setDiscretionaryCap(val);
              }
              if (ctx.mounted) Navigator.pop(ctx);
            },
            child: Text(s.t('حفظ', 'Save')),
          ),
        ],
      ),
    );
  }

  void _addObligationDialog(BuildContext context, AppStrings s) {
    final titleCtrl = TextEditingController();
    final amtCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.t('إضافة التزام / فاتورة', 'Add Bill / Obligation')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: titleCtrl, decoration: InputDecoration(labelText: s.t('العنوان (مثل: المولدة)', 'Title'))),
            const SizedBox(height: 8),
            TextField(
              controller: amtCtrl,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: s.t('المبلغ', 'Amount'), suffixText: store.activeCurrency),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(s.t('إلغاء', 'Cancel'))),
          ElevatedButton(
            onPressed: () async {
              final amt = Money.parseToMinor(amtCtrl.text, store.activeCurrency) ?? 0;
              if (titleCtrl.text.trim().isNotEmpty && amt > 0) {
                final now = DateTime.now();
                final cycle = AccountingEngine.resolveCycle(now, store.salaryDay);
                await store.addObligation(
                  ObligationModel(
                    id: const Uuid().v4(),
                    title: titleCtrl.text.trim(),
                    amountMinor: amt,
                    currencyCode: store.activeCurrency,
                    dueDateLocal: now.add(const Duration(days: 3)),
                    cycleKey: cycle.cycleKey,
                  ),
                );
              }
              if (ctx.mounted) Navigator.pop(ctx);
            },
            child: Text(s.t('إضافة', 'Add')),
          ),
        ],
      ),
    );
  }

  void _addGoalDialog(BuildContext context, AppStrings s) {
    final nameCtrl = TextEditingController();
    final targetCtrl = TextEditingController();
    final currentCtrl = TextEditingController(text: '0');
    bool reserveInLiquid = true;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: Text(s.t('هدف ادخار جديد', 'New Savings Goal')),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: InputDecoration(labelText: s.t('اسم الهدف', 'Goal Name'))),
              const SizedBox(height: 8),
              TextField(controller: targetCtrl, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: s.t('المبلغ المستهدف', 'Target'))),
              const SizedBox(height: 8),
              TextField(controller: currentCtrl, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: s.t('المحجوز حالياً', 'Current Saved'))),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(s.t('محجوز داخل الحساب السائل', 'Reserved inside liquid wallet')),
                value: reserveInLiquid,
                onChanged: (v) => setS(() => reserveInLiquid = v),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(s.t('إلغاء', 'Cancel'))),
            ElevatedButton(
              onPressed: () async {
                final t = Money.parseToMinor(targetCtrl.text, store.activeCurrency) ?? 0;
                final c = Money.parseToMinor(currentCtrl.text, store.activeCurrency) ?? 0;
                if (nameCtrl.text.trim().isNotEmpty && t > 0) {
                  await store.addSavingsGoal(
                    SavingsGoalModel(
                      id: const Uuid().v4(),
                      name: nameCtrl.text.trim(),
                      targetMinor: t,
                      currentMinor: c.clamp(0, t),
                      currencyCode: store.activeCurrency,
                      isReservedInLiquid: reserveInLiquid,
                    ),
                  );
                }
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: Text(s.t('حفظ', 'Save')),
            ),
          ],
        ),
      ),
    );
  }

  void _addDebtDialog(BuildContext context, AppStrings s) {
    final nameCtrl = TextEditingController();
    final amtCtrl = TextEditingController();
    bool owedToMe = true;
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: Text(s.t('تسجيل دين جديد', 'Add Debt')),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SegmentedButton<bool>(
                segments: [
                  ButtonSegment(value: true, label: Text(s.t('مستحق لي', 'Owed to me'))),
                  ButtonSegment(value: false, label: Text(s.t('مستحق عليّ', 'Owed by me'))),
                ],
                selected: {owedToMe},
                onSelectionChanged: (v) => setS(() => owedToMe = v.first),
              ),
              const SizedBox(height: 8),
              TextField(controller: nameCtrl, decoration: InputDecoration(labelText: s.t('الاسم / الجهة', 'Person / Party'))),
              const SizedBox(height: 8),
              TextField(controller: amtCtrl, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: s.t('أصل المبلغ', 'Principal'))),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(s.t('إلغاء', 'Cancel'))),
            ElevatedButton(
              onPressed: () async {
                final amt = Money.parseToMinor(amtCtrl.text, store.activeCurrency) ?? 0;
                if (nameCtrl.text.trim().isNotEmpty && amt > 0) {
                  await store.addDebt(
                    DebtModel(
                      id: const Uuid().v4(),
                      counterpartyName: nameCtrl.text.trim(),
                      owedToMe: owedToMe,
                      principalMinor: amt,
                      remainingMinor: amt,
                      currencyCode: store.activeCurrency,
                    ),
                  );
                }
                if (ctx.mounted) Navigator.pop(ctx);
              },
              child: Text(s.t('حفظ', 'Save')),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(store.isArabic);
    final b = store.currentDailyBreakdown;
    final hidden = store.hideAmounts;
    final spentByCat = AccountingEngine.computeNetExpensesByCategory(
      transactions: store.transactions,
      startLocal: b.cycle.startLocal,
      endLocalInclusive: b.cycle.endLocalInclusive,
      currencyCode: store.activeCurrency,
    );

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
      children: [
        // 1. Overall Discretionary Cap
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(s.t('السقف العام للإنفاق الاختياري', 'Discretionary Spending Cap'),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    TextButton(
                      onPressed: () => _editDiscretionaryCap(context, s),
                      child: Text(s.t('تعديل', 'Edit')),
                    ),
                  ],
                ),
                if (b.discretionaryCapMinor == null)
                  Text(s.t('غير محدد حالياً — يُحسب المتبقي من السيولة المتاحة فقط.', 'Not set — using available liquid cash.'))
                else ...[
                  Text(
                    '${s.t("المنفق", "Spent")}: ${Money.format(b.netDiscretionarySpentMinor, store.activeCurrency, hidden: hidden)} / ${Money.format(b.discretionaryCapMinor!, store.activeCurrency, hidden: hidden)}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  LinearProgressIndicator(
                    value: b.discretionaryCapMinor! > 0
                        ? (b.netDiscretionarySpentMinor / b.discretionaryCapMinor!).clamp(0.0, 1.0)
                        : 0,
                    color: b.remainingDiscretionaryCapMinor! <= 0 ? BaqiColors.danger : BaqiColors.petrol,
                  ),
                ],
                const SizedBox(height: 6),
                Text(
                  s.t('التنبيهات الاختيارية عند 80% و100% لا تعرض المبالغ على شاشة القفل افتراضياً.',
                      'Optional 80%/100% alerts hide exact amounts on lock screen by default.'),
                  style: const TextStyle(fontSize: 12, color: BaqiColors.textMutedLight),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),

        // 2. Category Budgets
        Text(s.t('حدود الفئات', 'Category Limits'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
        const SizedBox(height: 8),
        ...store.categoryBudgets.where((cb) => cb.currencyCode == store.activeCurrency).map((cb) {
          final cat = store.categoriesMap[cb.categoryId];
          final spent = spentByCat[cb.categoryId] ?? 0;
          final pct = cb.limitMinor > 0 ? (spent * 100) ~/ cb.limitMinor : 0;
          final statusText = pct >= 100
              ? s.t('تجاوز 100%', 'Reached 100%')
              : (pct >= 80 ? s.t('تنبيه 80%', '80% Alert') : '$pct%');
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(cat?.label(store.isArabic) ?? cb.categoryId,
                            style: const TextStyle(fontWeight: FontWeight.w700)),
                        Chip(
                          label: Text(statusText),
                          avatar: Icon(
                            pct >= 100 ? Icons.warning_amber : (pct >= 80 ? Icons.info_outline : Icons.check_circle_outline),
                            size: 16,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    LinearProgressIndicator(
                      value: (pct / 100).clamp(0.0, 1.0),
                      color: pct >= 100 ? BaqiColors.danger : (pct >= 80 ? BaqiColors.warning : BaqiColors.petrol),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${Money.format(spent, cb.currencyCode, hidden: hidden)} / ${Money.format(cb.limitMinor, cb.currencyCode, hidden: hidden)}',
                      style: const TextStyle(fontSize: 13),
                    ),
                  ],
                ),
              ),
            ),
          );
        }),

        // 3. Bills & Obligations
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(s.t('الفواتير والأقساط', 'Bills & Installments'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            TextButton.icon(
              onPressed: () => _addObligationDialog(context, s),
              icon: const Icon(Icons.add),
              label: Text(s.t('إضافة', 'Add')),
            ),
          ],
        ),
        ...store.obligations.where((o) => o.currencyCode == store.activeCurrency).map(
          (o) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Card(
              child: ListTile(
                title: Text(o.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(
                  '${s.t("المدفوع", "Paid")}: ${Money.format(o.paidMinor, o.currencyCode, hidden: hidden)} / ${Money.format(o.amountMinor, o.currencyCode, hidden: hidden)}',
                ),
                trailing: Text(
                  o.isFullyPaid ? s.t('مدفوع ✓', 'Paid ✓') : Money.format(o.remainingMinor, o.currencyCode, hidden: hidden),
                  style: TextStyle(fontWeight: FontWeight.w800, color: o.isFullyPaid ? BaqiColors.petrol : BaqiColors.warning),
                ),
              ),
            ),
          ),
        ),

        // 4. Savings Goals
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(s.t('أهداف الادخار', 'Savings Goals'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            TextButton.icon(
              onPressed: () => _addGoalDialog(context, s),
              icon: const Icon(Icons.add),
              label: Text(s.t('إضافة', 'Add')),
            ),
          ],
        ),
        ...store.savingsGoals.where((g) => g.currencyCode == store.activeCurrency).map(
          (g) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Card(
              child: ListTile(
                title: Text(g.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(g.isReservedInLiquid
                    ? s.t('محجوز داخل السيولة (يُخصم من المتاح)', 'Reserved in liquid cash')
                    : s.t('في حساب منفصل مستبعد', 'In separate excluded account')),
                trailing: Text(
                  '${Money.format(g.currentMinor, g.currencyCode, hidden: hidden)} / ${Money.format(g.targetMinor, g.currencyCode, hidden: hidden)}',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
            ),
          ),
        ),

        // 5. Debts (Owed to me / Owed by me)
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(s.t('الديون (لي وعليّ)', 'Debts (Owed to/by me)'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            TextButton.icon(
              onPressed: () => _addDebtDialog(context, s),
              icon: const Icon(Icons.add),
              label: Text(s.t('إضافة', 'Add')),
            ),
          ],
        ),
        ...store.debts.where((d) => d.currencyCode == store.activeCurrency).map(
          (d) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Card(
              child: ListTile(
                leading: Icon(d.owedToMe ? Icons.call_received : Icons.call_made,
                    color: d.owedToMe ? BaqiColors.petrol : BaqiColors.danger),
                title: Text(d.counterpartyName, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(d.owedToMe ? s.t('مستحق لي', 'Owed to me') : s.t('مستحق عليّ', 'Owed by me')),
                trailing: d.remainingMinor > 0
                    ? OutlinedButton(
                        onPressed: () => store.settleDebtPayment(
                          debtId: d.id,
                          accountId: store.accounts.first.id,
                          principalPayMinor: d.remainingMinor,
                        ),
                        child: Text(s.t('تسوية', 'Settle')),
                      )
                    : Text(s.t('مسدّد ✓', 'Settled ✓'), style: const TextStyle(color: BaqiColors.petrol, fontWeight: FontWeight.w700)),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
