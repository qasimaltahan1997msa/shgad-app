import 'package:flutter/material.dart';
import '../../core/accounting/accounting_engine.dart';
import '../../core/accounting/money.dart';
import '../../core/l10n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/baqi_store.dart';

class HomeTab extends StatelessWidget {
  final BaqiStore store;
  final VoidCallback onOpenAllTransactions;
  const HomeTab({
    super.key,
    required this.store,
    required this.onOpenAllTransactions,
  });

  void _showFormulaModal(BuildContext context, DailyBudgetBreakdown b, AppStrings s) {
    final hidden = store.hideAmounts;
    final c = b.currencyCode;
    final ar = store.useArabicIndicDigits;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              s.t('كيف حسبنا المبلغ اليومي؟', 'How is the daily amount calculated?'),
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 12),
            _formulaRow(s.t('أرصدة الحسابات السائلة المختارة', 'Selected liquid accounts'),
                Money.format(b.liquidCashMinor, c, useArabicIndic: ar, hidden: hidden)),
            _formulaRow(s.t('ناقص: الالتزامات المتبقية قبل الراتب', 'Minus: Remaining obligations'),
                '- ${Money.format(b.remainingObligationsMinor, c, useArabicIndic: ar, hidden: hidden)}'),
            _formulaRow(s.t('ناقص: الادخار المحجوز داخل السائل', 'Minus: Reserved savings in liquid'),
                '- ${Money.format(b.reservedSavingsMinor, c, useArabicIndic: ar, hidden: hidden)}'),
            const Divider(),
            _formulaRow(s.t('= المتاح نقداً', '= Available cash'),
                Money.format(b.availableCashMinor, c, useArabicIndic: ar, hidden: hidden),
                bold: true),
            if (b.remainingDiscretionaryCapMinor != null)
              _formulaRow(
                s.t('المتبقي من سقف الإنفاق الاختياري', 'Remaining discretionary cap'),
                Money.format(b.remainingDiscretionaryCapMinor!, c, useArabicIndic: ar, hidden: hidden),
              ),
            _formulaRow(
              s.t('أساس الاقتراح اليومي', 'Daily basis'),
              Money.format(b.dailyBasisMinor, c, useArabicIndic: ar, hidden: hidden),
              bold: true,
            ),
            _formulaRow(s.t('عدد الأيام المتبقية (شاملة اليوم)', 'Remaining days (incl. today)'), '${b.remainingDays}'),
            const Divider(),
            _formulaRow(
              s.t('المقترح لليوم (مقرّب لأسفل)', 'Suggested per day (floored)'),
              Money.format(b.suggestedDailyMinor, c, useArabicIndic: ar, hidden: hidden),
              bold: true,
              highlight: true,
            ),
            const SizedBox(height: 10),
            Text(
              s.estimateDisclaimer,
              style: const TextStyle(fontSize: 12.5, color: BaqiColors.textMutedLight),
            ),
            const SizedBox(height: 12),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx),
              child: Text(s.t('فهمت', 'Got it')),
            ),
          ],
        ),
      ),
    );
  }

  Widget _formulaRow(String label, String value, {bool bold = false, bool highlight = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              label,
              style: TextStyle(fontWeight: bold ? FontWeight.w700 : FontWeight.w400),
            ),
          ),
          Text(
            value,
            style: TextStyle(
              fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
              color: highlight ? BaqiColors.petrol : null,
            ),
          ),
        ],
      ),
    );
  }

  void _confirmPayObligation(BuildContext context, ObligationModel ob, AppStrings s) {
    final amountCtrl = TextEditingController(text: ob.remainingMinor.toString());
    String selectedAccId = ob.accountId ??
        store.accounts.where((a) => a.currencyCode == ob.currencyCode).firstOrNull?.id ??
        store.accounts.first.id;
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.t('تأكيد دفع التزام: ${ob.title}', 'Confirm Payment: ${ob.title}')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: amountCtrl,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: s.t('المبلغ المدفوع (كلي أو جزئي)', 'Paid amount (full or partial)'),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(s.t('إلغاء', 'Cancel'))),
          ElevatedButton(
            onPressed: () async {
              final amt = Money.parseToMinor(amountCtrl.text, ob.currencyCode) ?? 0;
              if (amt > 0) {
                await store.payObligation(
                  obligationId: ob.id,
                  accountId: selectedAccId,
                  payAmountMinor: amt,
                );
              }
              if (ctx.mounted) Navigator.pop(ctx);
            },
            child: Text(s.t('تأكيد الخصم', 'Confirm Pay')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(store.isArabic);
    final b = store.currentDailyBreakdown;
    final hidden = store.hideAmounts;
    final arDigits = store.useArabicIndicDigits;
    final lastFive = store.activeTransactions.take(5).toList();
    final upcomingObligations = store.obligations
        .where((o) => o.currencyCode == store.activeCurrency && !o.isFullyPaid && !o.isSkipped)
        .toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
      children: [
        // Hero "شكد باقي لحد الراتب؟" Card
        Semantics(
          button: true,
          label: s.t('اضغط لعرض تفاصيل معادلة المتبقي اليومي', 'Tap to inspect daily budget formula'),
          child: InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: () => _showFormulaModal(context, b, s),
            child: Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [BaqiColors.navy, Color(0xFF163A57)],
                  begin: Alignment.topRight,
                  end: Alignment.bottomLeft,
                ),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        s.remainingQuestion,
                        style: const TextStyle(color: Color(0xFFB7D0E4), fontSize: 15, fontWeight: FontWeight.w600),
                      ),
                      IconButton(
                        tooltip: s.t('إخفاء أو إظهار الأرقام', 'Toggle privacy hide amounts'),
                        icon: Icon(hidden ? Icons.visibility_off : Icons.visibility, color: Colors.white),
                        onPressed: store.toggleHideAmounts,
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    Money.format(b.availableCashMinor, b.currencyCode, useArabicIndic: arDigits, hidden: hidden),
                    key: const Key('home_available_cash'),
                    style: const TextStyle(color: Colors.white, fontSize: 32, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: b.deficitMinor > 0
                          ? BaqiColors.danger.withValues(alpha: 0.25)
                          : BaqiColors.petrol.withValues(alpha: 0.35),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: b.deficitMinor > 0 ? BaqiColors.danger : BaqiColors.petrolBright,
                      ),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              s.dailySuggested,
                              style: const TextStyle(color: Color(0xFFD9F5EF), fontSize: 13),
                            ),
                            Text(
                              Money.format(b.suggestedDailyMinor, b.currencyCode, useArabicIndic: arDigits, hidden: hidden),
                              key: const Key('home_suggested_daily'),
                              style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800),
                            ),
                          ],
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(20),
                              ),
                              child: Text(
                                '${b.remainingDays} ${s.daysRemaining}',
                                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              s.t('اضغط لعرض المعادلة ⓘ', 'Tap for formula ⓘ'),
                              style: const TextStyle(color: Color(0xFFB7D0E4), fontSize: 11.5),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (b.deficitMinor > 0) ...[
                    const SizedBox(height: 10),
                    Text(
                      s.t(
                        'تنبيه عجز بمقدار ${Money.format(b.deficitMinor, b.currencyCode, hidden: hidden)} — الاقتراح اليومي صفر حتى تعديل الالتزامات.',
                        'Deficit of ${Money.format(b.deficitMinor, b.currencyCode, hidden: hidden)} — daily suggestion set to 0.',
                      ),
                      style: const TextStyle(color: Color(0xFFFFC5C5), fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                  ],
                  if (b.cycle.isCalendarFallback) ...[
                    const SizedBox(height: 8),
                    Text(
                      s.calendarMonthNote,
                      style: const TextStyle(color: Color(0xFF9AC2DF), fontSize: 12),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 16),

        // Wallets summary strip (strictly separated by currency!)
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(s.t('محافظي (${store.activeCurrency})', 'My Wallets (${store.activeCurrency})'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'IQD', label: Text('د.ع')),
                ButtonSegment(value: 'USD', label: Text('USD')),
              ],
              selected: {store.activeCurrency},
              onSelectionChanged: (v) => store.setActiveCurrency(v.first),
            ),
          ],
        ),
        const SizedBox(height: 8),
        ...store.accounts
            .where((a) => a.deletedAt == null && a.isActive && a.currencyCode == store.activeCurrency)
            .map((a) {
          final bal = store.accountBalance(a);
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Card(
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: BaqiColors.petrol.withValues(alpha: 0.12),
                  child: const Icon(Icons.account_balance_wallet, color: BaqiColors.petrol),
                ),
                title: Text(a.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(a.includeInDailyCalc
                    ? s.t('داخل في حساب المتبقي اليومي', 'Included in daily calc')
                    : s.t('مستبعد من السائل اليومي', 'Excluded from daily liquid')),
                trailing: Text(
                  Money.format(bal, a.currencyCode, useArabicIndic: arDigits, hidden: hidden),
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                ),
              ),
            ),
          );
        }),

        // Upcoming Obligations
        const SizedBox(height: 12),
        Text(s.t('الالتزامات القادمة قبل الراتب', 'Upcoming Obligations'),
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
        const SizedBox(height: 8),
        if (upcomingObligations.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(s.t('لا توجد التزامات غير مدفوعة حالياً.', 'No unpaid obligations right now.')),
            ),
          )
        else
          ...upcomingObligations.map(
            (ob) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                child: ListTile(
                  leading: const Icon(Icons.event_note, color: BaqiColors.warning),
                  title: Text(ob.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(
                    s.t(
                      'متبقي: ${Money.format(ob.remainingMinor, ob.currencyCode, hidden: hidden)}',
                      'Remaining: ${Money.format(ob.remainingMinor, ob.currencyCode, hidden: hidden)}',
                    ),
                  ),
                  trailing: OutlinedButton(
                    onPressed: () => _confirmPayObligation(context, ob, s),
                    child: Text(s.t('تأكيد الدفع', 'Confirm Pay')),
                  ),
                ),
              ),
            ),
          ),

        // Last 5 Transactions
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(s.t('آخر 5 حركات', 'Last 5 Transactions'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            TextButton(
              onPressed: onOpenAllTransactions,
              child: Text(s.t('عرض الكل', 'See all')),
            ),
          ],
        ),
        if (lastFive.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(s.t('اضغط زر + بالأسفل لتسجيل أول حركة خلال 10 ثوانٍ.', 'Tap + below to add your first entry.')),
            ),
          )
        else
          ...lastFive.map((tx) {
            final cat = tx.categoryId != null ? store.categoriesMap[tx.categoryId!] : null;
            final isIn = tx.kind == TransactionKind.income || tx.kind == TransactionKind.refund;
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: (isIn ? BaqiColors.petrol : BaqiColors.navy).withValues(alpha: 0.12),
                    child: Icon(
                      tx.kind == TransactionKind.transfer
                          ? Icons.swap_horiz
                          : (isIn ? Icons.arrow_downward : Icons.arrow_upward),
                      color: isIn ? BaqiColors.petrol : BaqiColors.navy,
                    ),
                  ),
                  title: Text(cat?.label(store.isArabic) ?? (tx.note ?? s.t('حركة مالية', 'Transaction')),
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(tx.note ?? '${tx.localDate.year}-${tx.localDate.month}-${tx.localDate.day}'),
                  trailing: Text(
                    '${isIn ? '+' : '-'}${Money.format(tx.primaryAmountMinor, tx.primaryCurrency, hidden: hidden)}',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: isIn ? BaqiColors.petrol : BaqiColors.danger,
                    ),
                  ),
                ),
              ),
            );
          }),
      ],
    );
  }
}
