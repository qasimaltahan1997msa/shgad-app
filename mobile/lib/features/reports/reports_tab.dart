import 'dart:io';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/accounting/accounting_engine.dart';
import '../../core/accounting/money.dart';
import '../../core/export/export_service.dart';
import '../../core/l10n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/baqi_store.dart';

class ReportsTab extends StatefulWidget {
  final BaqiStore store;
  final ValueChanged<String> onInspectCategory;
  const ReportsTab({super.key, required this.store, required this.onInspectCategory});

  @override
  State<ReportsTab> createState() => _ReportsTabState();
}

class _ReportsTabState extends State<ReportsTab> {
  bool _tableMode = false;
  bool _exporting = false;

  Future<void> _exportCsv(AppStrings s) async {
    setState(() => _exporting = true);
    try {
      final csv = ExportService.buildTransactionsCsv(
        transactions: widget.store.transactions,
        accountsById: widget.store.accountsMap,
        categoriesById: widget.store.categoriesMap,
        isArabic: widget.store.isArabic,
      );
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/baqi-transactions.csv');
      await file.writeAsString(csv);
      await Share.shareXFiles([XFile(file.path)], text: s.t('تصدير حركات شكد (CSV)', 'Shgad Transactions CSV'));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  Future<void> _exportPdf(AppStrings s) async {
    setState(() => _exporting = true);
    try {
      final bytes = await ExportService.buildArabicPdfReport(
        title: s.t('تقرير شكد المالي — الدورة الحالية', 'Shgad Financial Report — Current Cycle'),
        breakdown: widget.store.currentDailyBreakdown,
        transactions: widget.store.transactions,
        categoriesById: widget.store.categoriesMap,
        isArabic: widget.store.isArabic,
      );
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/baqi-report.pdf');
      await file.writeAsBytes(bytes);
      await Share.shareXFiles([XFile(file.path)], text: s.t('تقرير شكد المالي (PDF)', 'Shgad PDF Report'));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
      }
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    final s = AppStrings(store.isArabic);
    final hidden = store.hideAmounts;
    final b = store.currentDailyBreakdown;

    final incomeMinor = AccountingEngine.computeIncomeMinor(
      transactions: store.transactions,
      startLocal: b.cycle.startLocal,
      endLocalInclusive: b.cycle.endLocalInclusive,
      currencyCode: store.activeCurrency,
    );
    final expensesByCat = AccountingEngine.computeNetExpensesByCategory(
      transactions: store.transactions,
      startLocal: b.cycle.startLocal,
      endLocalInclusive: b.cycle.endLocalInclusive,
      currencyCode: store.activeCurrency,
    );
    final totalExpenseMinor = expensesByCat.values.fold<int>(0, (sum, v) => sum + (v > 0 ? v : 0));
    final sortedCats = expensesByCat.entries.where((e) => e.value > 0).toList()
      ..sort((a, b) => b.value.compareTo(a.value));

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
      children: [
        // Export & Accessible Table Toggle Bar
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: _exporting ? null : () => _exportCsv(s),
                icon: const Icon(Icons.table_view),
                label: Text(s.t('تصدير CSV (Excel)', 'Export CSV')),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: ElevatedButton.icon(
                onPressed: _exporting ? null : () => _exportPdf(s),
                icon: const Icon(Icons.picture_as_pdf),
                label: Text(s.t('تصدير PDF عربي', 'Export Arabic PDF')),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),

        // Income vs Expense Card (with text description for screen readers!)
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(s.t('الدخل مقابل المصروف (الدورة الحالية)', 'Income vs Expense (Current Cycle)'),
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                const SizedBox(height: 8),
                Semantics(
                  label: s.t(
                    'ملخص الرسم: الدخل ${Money.format(incomeMinor, store.activeCurrency)} والمصروف ${Money.format(totalExpenseMinor, store.activeCurrency)}',
                    'Chart summary: Income ${Money.format(incomeMinor, store.activeCurrency)} and Expense ${Money.format(totalExpenseMinor, store.activeCurrency)}',
                  ),
                  child: Column(
                    children: [
                      _barRow(
                        s.t('إجمالي الدخل', 'Total Income'),
                        Money.format(incomeMinor, store.activeCurrency, hidden: hidden),
                        incomeMinor,
                        incomeMinor > totalExpenseMinor ? incomeMinor : totalExpenseMinor,
                        BaqiColors.petrol,
                      ),
                      const SizedBox(height: 10),
                      _barRow(
                        s.t('صافي المصاريف', 'Net Expenses'),
                        Money.format(totalExpenseMinor, store.activeCurrency, hidden: hidden),
                        totalExpenseMinor,
                        incomeMinor > totalExpenseMinor ? incomeMinor : totalExpenseMinor,
                        BaqiColors.danger,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  s.t(
                    'صافي الدورة: ${Money.format(incomeMinor - totalExpenseMinor, store.activeCurrency, hidden: hidden)} (التحويلات والرصيد الافتتاحي مستثناة).',
                    'Cycle Net: ${Money.format(incomeMinor - totalExpenseMinor, store.activeCurrency, hidden: hidden)} (Transfers & opening balances excluded).',
                  ),
                  style: const TextStyle(fontSize: 13, color: BaqiColors.textMutedLight),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),

        // Category Distribution (Interactive: tapping opens underlying transactions! + Accessible table toggle)
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(s.t('توزيع المصاريف حسب الفئة', 'Expenses by Category'),
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            TextButton.icon(
              onPressed: () => setState(() => _tableMode = !_tableMode),
              icon: Icon(_tableMode ? Icons.bar_chart : Icons.table_rows),
              label: Text(_tableMode ? s.t('عرض رسم', 'Chart view') : s.t('جدول بديل', 'Table view')),
            ),
          ],
        ),
        Text(
          s.t('اضغط على أي فئة لفتح الحركات المكوّنة لها مباشرة.', 'Tap any category to open its underlying transactions.'),
          style: const TextStyle(fontSize: 12.5, color: BaqiColors.textMutedLight),
        ),
        const SizedBox(height: 8),

        if (sortedCats.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(s.t('لا توجد مصروفات مسجلة في هذه الدورة بعد.', 'No expenses recorded in this cycle yet.')),
            ),
          )
        else if (_tableMode)
          Card(
            child: DataTable(
              columns: [
                DataColumn(label: Text(s.t('الفئة', 'Category'))),
                DataColumn(label: Text(s.t('المبلغ', 'Amount'))),
                DataColumn(label: Text('%')),
              ],
              rows: sortedCats.map((e) {
                final cat = store.categoriesMap[e.key];
                final pct = totalExpenseMinor > 0 ? ((e.value * 100) ~/ totalExpenseMinor) : 0;
                return DataRow(
                  onSelectChanged: (_) => widget.onInspectCategory(e.key),
                  cells: [
                    DataCell(Text(cat?.label(store.isArabic) ?? e.key)),
                    DataCell(Text(Money.format(e.value, store.activeCurrency, hidden: hidden))),
                    DataCell(Text('$pct%')),
                  ],
                );
              }).toList(),
            ),
          )
        else
          ...sortedCats.map((e) {
            final cat = store.categoriesMap[e.key];
            final pct = totalExpenseMinor > 0 ? ((e.value * 100) ~/ totalExpenseMinor) : 0;
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () => widget.onInspectCategory(e.key),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(cat?.label(store.isArabic) ?? e.key,
                                style: const TextStyle(fontWeight: FontWeight.w700)),
                            Text(
                              '${Money.format(e.value, store.activeCurrency, hidden: hidden)} ($pct%)',
                              style: const TextStyle(fontWeight: FontWeight.w800),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        LinearProgressIndicator(
                          value: totalExpenseMinor > 0 ? (e.value / totalExpenseMinor).clamp(0.0, 1.0) : 0,
                          color: cat != null ? Color(cat.colorValue) : BaqiColors.petrol,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _barRow(String label, String formatted, int value, int maxVal, Color color) {
    final ratio = maxVal > 0 ? (value / maxVal).clamp(0.0, 1.0) : 0.0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
            Text(formatted, style: TextStyle(fontWeight: FontWeight.w800, color: color)),
          ],
        ),
        const SizedBox(height: 4),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: LinearProgressIndicator(value: ratio, minHeight: 10, color: color),
        ),
      ],
    );
  }
}
