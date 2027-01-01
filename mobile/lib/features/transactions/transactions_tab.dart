import 'package:flutter/material.dart';
import '../../core/accounting/accounting_engine.dart';
import '../../core/accounting/money.dart';
import '../../core/l10n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/baqi_store.dart';
import '../quick_entry/quick_entry_sheet.dart';

class TransactionsTab extends StatefulWidget {
  final BaqiStore store;
  final String? initialCategoryFilter;
  const TransactionsTab({super.key, required this.store, this.initialCategoryFilter});

  @override
  State<TransactionsTab> createState() => _TransactionsTabState();
}

class _TransactionsTabState extends State<TransactionsTab> {
  String _search = '';
  TransactionKind? _kindFilter;
  String? _accountFilter;
  String? _categoryFilter;

  @override
  void initState() {
    super.initState();
    _categoryFilter = widget.initialCategoryFilter;
  }

  @override
  void didUpdateWidget(covariant TransactionsTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialCategoryFilter != oldWidget.initialCategoryFilter) {
      _categoryFilter = widget.initialCategoryFilter;
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    final s = AppStrings(store.isArabic);
    final hidden = store.hideAmounts;

    final filtered = store.activeTransactions.where((tx) {
      if (_kindFilter != null && tx.kind != _kindFilter) return false;
      if (_categoryFilter != null && tx.categoryId != _categoryFilter) return false;
      if (_accountFilter != null && !tx.legs.any((l) => l.accountId == _accountFilter)) return false;
      if (_search.trim().isNotEmpty) {
        final q = _search.trim().toLowerCase();
        final note = (tx.note ?? '').toLowerCase();
        final catName = (tx.categoryId != null ? store.categoriesMap[tx.categoryId!]?.label(store.isArabic) : '') ?? '';
        if (!note.contains(q) && !catName.toLowerCase().contains(q) && !tx.primaryAmountMinor.toString().contains(q)) {
          return false;
        }
      }
      return true;
    }).toList();

    // Group by localDate string
    final grouped = <String, List<TransactionModel>>{};
    for (final tx in filtered) {
      final key =
          '${tx.localDate.year}-${tx.localDate.month.toString().padLeft(2, '0')}-${tx.localDate.day.toString().padLeft(2, '0')}';
      grouped.putIfAbsent(key, () => []).add(tx);
    }
    final dateKeys = grouped.keys.toList()..sort((a, b) => b.compareTo(a));

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            children: [
              TextField(
                decoration: InputDecoration(
                  prefixIcon: const Icon(Icons.search),
                  hintText: s.t('ابحث بالملاحظة أو التصنيف أو المبلغ...', 'Search note, category, or amount...'),
                  isDense: true,
                ),
                onChanged: (v) => setState(() => _search = v),
              ),
              const SizedBox(height: 8),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    FilterChip(
                      label: Text(s.t('الكل', 'All')),
                      selected: _kindFilter == null && _categoryFilter == null && _accountFilter == null,
                      onSelected: (_) => setState(() {
                        _kindFilter = null;
                        _categoryFilter = null;
                        _accountFilter = null;
                      }),
                    ),
                    const SizedBox(width: 6),
                    FilterChip(
                      label: Text(s.t('مصروف', 'Expense')),
                      selected: _kindFilter == TransactionKind.expense,
                      onSelected: (v) => setState(() => _kindFilter = v ? TransactionKind.expense : null),
                    ),
                    const SizedBox(width: 6),
                    FilterChip(
                      label: Text(s.t('دخل', 'Income')),
                      selected: _kindFilter == TransactionKind.income,
                      onSelected: (v) => setState(() => _kindFilter = v ? TransactionKind.income : null),
                    ),
                    const SizedBox(width: 6),
                    FilterChip(
                      label: Text(s.t('تحويل', 'Transfer')),
                      selected: _kindFilter == TransactionKind.transfer,
                      onSelected: (v) => setState(() => _kindFilter = v ? TransactionKind.transfer : null),
                    ),
                    if (_categoryFilter != null) ...[
                      const SizedBox(width: 6),
                      InputChip(
                        label: Text(store.categoriesMap[_categoryFilter!]?.label(store.isArabic) ?? _categoryFilter!),
                        onDeleted: () => setState(() => _categoryFilter = null),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: dateKeys.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(
                      s.t('لا توجد حركات مطابقة للفلتر الحالي.', 'No transactions match your current filter.'),
                      textAlign: TextAlign.center,
                    ),
                  ),
                )
              : ListView.builder(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
                  itemCount: dateKeys.length,
                  itemBuilder: (ctx, i) {
                    final dateKey = dateKeys[i];
                    final items = grouped[dateKey]!;
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Text(
                            dateKey,
                            style: const TextStyle(fontWeight: FontWeight.w800, color: BaqiColors.textMutedLight),
                          ),
                        ),
                        ...items.map((tx) {
                          final cat = tx.categoryId != null ? store.categoriesMap[tx.categoryId!] : null;
                          final isIn = tx.kind == TransactionKind.income || tx.kind == TransactionKind.refund;
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Card(
                              child: ListTile(
                                title: Text(
                                  cat?.label(store.isArabic) ?? (tx.note ?? s.t('حركة مالية', 'Transaction')),
                                  style: const TextStyle(fontWeight: FontWeight.w700),
                                ),
                                subtitle: Text(tx.note ?? ''),
                                trailing: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      '${isIn ? '+' : '-'}${Money.format(tx.primaryAmountMinor, tx.primaryCurrency, hidden: hidden)}',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w800,
                                        color: isIn ? BaqiColors.petrol : BaqiColors.danger,
                                      ),
                                    ),
                                    PopupMenuButton<String>(
                                      onSelected: (act) async {
                                        if (act == 'edit') {
                                          await showModalBottomSheet(
                                            context: context,
                                            isScrollControlled: true,
                                            builder: (_) => QuickEntrySheet(store: store, editingTx: tx),
                                          );
                                        } else if (act == 'duplicate') {
                                          await store.duplicateTransaction(tx.id);
                                        } else if (act == 'delete') {
                                          await store.softDeleteTransaction(tx.id);
                                          if (context.mounted) {
                                            ScaffoldMessenger.of(context).showSnackBar(
                                              SnackBar(
                                                content: Text(s.t('تم حذف الحركة', 'Transaction deleted')),
                                                action: SnackBarAction(
                                                  label: s.t('تراجع', 'Undo'),
                                                  onPressed: () => store.undoDeleteTransaction(tx.id),
                                                ),
                                              ),
                                            );
                                          }
                                        }
                                      },
                                      itemBuilder: (_) => [
                                        PopupMenuItem(value: 'edit', child: Text(s.t('تعديل', 'Edit'))),
                                        PopupMenuItem(value: 'duplicate', child: Text(s.t('نسخ', 'Duplicate'))),
                                        PopupMenuItem(value: 'delete', child: Text(s.t('حذف', 'Delete'))),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }),
                      ],
                    );
                  },
                ),
        ),
      ],
    );
  }
}
