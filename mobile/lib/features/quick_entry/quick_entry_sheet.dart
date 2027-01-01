import 'package:flutter/material.dart';
import '../../core/accounting/accounting_engine.dart';
import '../../core/accounting/money.dart';
import '../../core/theme/app_theme.dart';
import '../../data/baqi_store.dart';

/// Fast <10 second transaction entry sheet with direct custom numeric keypad,
/// pre-selected last account, quick Iraqi categories, and optional note.
class QuickEntrySheet extends StatefulWidget {
  final BaqiStore store;
  final TransactionModel? editingTx;
  const QuickEntrySheet({super.key, required this.store, this.editingTx});

  @override
  State<QuickEntrySheet> createState() => _QuickEntrySheetState();
}

class _QuickEntrySheetState extends State<QuickEntrySheet> {
  TransactionKind _kind = TransactionKind.expense;
  String _rawDigits = '';
  String? _accountId;
  String? _toAccountId;
  String? _categoryId;
  final _noteCtrl = TextEditingController();
  final _feeCtrl = TextEditingController();
  String? _error;

  @override
  void initState() {
    super.initState();
    final store = widget.store;
    final edit = widget.editingTx;
    if (edit != null) {
      _kind = edit.kind;
      _rawDigits = edit.primaryAmountMinor.toString();
      _categoryId = edit.categoryId;
      _noteCtrl.text = edit.note ?? '';
      if (edit.legs.isNotEmpty) _accountId = edit.legs.first.accountId;
    } else {
      _accountId = store.lastUsedAccountId ?? (store.accounts.isNotEmpty ? store.accounts.first.id : null);
      if (store.accounts.length > 1) {
        _toAccountId = store.accounts.firstWhere((a) => a.id != _accountId, orElse: () => store.accounts.last).id;
      }
      _categoryId = store.categories.where((c) => !c.isIncome).firstOrNull?.id;
    }
  }

  @override
  void dispose() {
    _noteCtrl.dispose();
    _feeCtrl.dispose();
    super.dispose();
  }

  void _pressKey(String k) {
    setState(() {
      _error = null;
      if (k == 'BACK') {
        if (_rawDigits.isNotEmpty) _rawDigits = _rawDigits.substring(0, _rawDigits.length - 1);
      } else if (k == '000') {
        if (_rawDigits.isNotEmpty && _rawDigits.length < 10) _rawDigits += '000';
      } else if (_rawDigits.length < 12) {
        _rawDigits += k;
      }
    });
  }

  Future<void> _save() async {
    final store = widget.store;
    final isAr = store.isArabic;
    final acc = store.accounts.where((a) => a.id == _accountId).firstOrNull;
    if (acc == null) {
      setState(() => _error = isAr ? 'يرجى اختيار محفظة' : 'Select an account');
      return;
    }
    final amount = Money.parseToMinor(_rawDigits, acc.currencyCode);
    if (amount == null || amount <= 0) {
      setState(() => _error = isAr ? 'أدخل مبلغاً صحيحاً أكبر من صفر' : 'Enter a valid positive amount');
      return;
    }

    if (_kind == TransactionKind.transfer) {
      if (_toAccountId == null || _toAccountId == _accountId) {
        setState(() => _error = isAr ? 'اختر محفظة مستقبِلة مختلفة' : 'Pick a different destination account');
        return;
      }
      final fee = Money.parseToMinor(_feeCtrl.text, acc.currencyCode) ?? 0;
      await store.addTransfer(
        fromAccountId: acc.id,
        toAccountId: _toAccountId!,
        sourceAmountMinor: amount,
        destAmountMinor: amount,
        feeMinor: fee < 0 ? 0 : fee,
        note: _noteCtrl.text.trim(),
      );
    } else if (widget.editingTx != null) {
      final isInflow = _kind == TransactionKind.income || _kind == TransactionKind.refund;
      await store.updateTransaction(
        widget.editingTx!.copyWith(
          kind: _kind,
          categoryId: _categoryId,
          note: _noteCtrl.text.trim(),
          legs: [
            TransactionLegModel(
              accountId: acc.id,
              amountMinor: amount,
              currencyCode: acc.currencyCode,
              direction: isInflow ? LegDirection.credit : LegDirection.debit,
            ),
          ],
        ),
      );
    } else {
      await store.addSimpleTransaction(
        kind: _kind,
        accountId: acc.id,
        amountMinor: amount,
        categoryId: _categoryId,
        note: _noteCtrl.text.trim(),
      );
    }

    if (mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    final isAr = store.isArabic;
    final selectedAcc = store.accounts.where((a) => a.id == _accountId).firstOrNull;
    final currency = selectedAcc?.currencyCode ?? store.activeCurrency;
    final previewAmount = Money.parseToMinor(_rawDigits, currency) ?? 0;

    final filteredCategories = store.categories
        .where((c) => _kind == TransactionKind.income ? c.isIncome : !c.isIncome)
        .toList();

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(
          left: 16,
          right: 16,
          top: 12,
          bottom: MediaQuery.of(context).viewInsets.bottom + 16,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.grey.shade400,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              SegmentedButton<TransactionKind>(
                segments: [
                  ButtonSegment(value: TransactionKind.expense, label: Text(isAr ? 'مصروف' : 'Expense')),
                  ButtonSegment(value: TransactionKind.income, label: Text(isAr ? 'دخل' : 'Income')),
                  ButtonSegment(value: TransactionKind.transfer, label: Text(isAr ? 'تحويل' : 'Transfer')),
                  ButtonSegment(value: TransactionKind.refund, label: Text(isAr ? 'استرداد' : 'Refund')),
                ],
                selected: {_kind},
                onSelectionChanged: (s) {
                  setState(() {
                    _kind = s.first;
                    final cats = store.categories
                        .where((c) => _kind == TransactionKind.income ? c.isIncome : !c.isIncome)
                        .toList();
                    _categoryId = cats.firstOrNull?.id;
                  });
                },
              ),
              const SizedBox(height: 12),
              // Live Integer Display
              Container(
                padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
                decoration: BoxDecoration(
                  color: BaqiColors.navy,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Column(
                  children: [
                    Text(
                      Money.format(previewAmount, currency, useArabicIndic: store.useArabicIndicDigits),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 28,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(_error!, style: const TextStyle(color: Color(0xFFFFB4B4), fontSize: 13)),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              // Account selector
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _accountId,
                      decoration: InputDecoration(
                        labelText: _kind == TransactionKind.transfer
                            ? (isAr ? 'من حساب' : 'From')
                            : (isAr ? 'الحساب' : 'Account'),
                        isDense: true,
                      ),
                      items: store.accounts
                          .where((a) => a.deletedAt == null && a.isActive)
                          .map((a) => DropdownMenuItem(value: a.id, child: Text('${a.name} (${a.currencyCode})')))
                          .toList(),
                      onChanged: (v) => setState(() => _accountId = v),
                    ),
                  ),
                  if (_kind == TransactionKind.transfer && store.accounts.length > 1) ...[
                    const SizedBox(width: 8),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _toAccountId,
                        decoration: InputDecoration(
                          labelText: isAr ? 'إلى حساب' : 'To',
                          isDense: true,
                        ),
                        items: store.accounts
                            .where((a) => a.deletedAt == null && a.isActive && a.id != _accountId)
                            .map((a) => DropdownMenuItem(value: a.id, child: Text(a.name)))
                            .toList(),
                        onChanged: (v) => setState(() => _toAccountId = v),
                      ),
                    ),
                  ],
                ],
              ),
              if (_kind == TransactionKind.transfer) ...[
                const SizedBox(height: 8),
                TextField(
                  controller: _feeCtrl,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(
                    labelText: isAr ? 'رسوم التحويل (اختياري — تُسجل كمصروف)' : 'Transfer fee (optional)',
                    isDense: true,
                  ),
                ),
              ] else ...[
                const SizedBox(height: 10),
                // Quick Iraqi Category Chips
                SizedBox(
                  height: 44,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: filteredCategories.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 8),
                    itemBuilder: (ctx, i) {
                      final c = filteredCategories[i];
                      final selected = c.id == _categoryId;
                      return ChoiceChip(
                        label: Text(c.label(isAr)),
                        selected: selected,
                        selectedColor: BaqiColors.petrol,
                        labelStyle: TextStyle(
                          color: selected ? Colors.white : null,
                          fontWeight: FontWeight.w600,
                        ),
                        onSelected: (_) => setState(() => _categoryId = c.id),
                      );
                    },
                  ),
                ),
              ],
              const SizedBox(height: 8),
              TextField(
                controller: _noteCtrl,
                decoration: InputDecoration(
                  hintText: isAr ? 'ملاحظة اختيارية (مثلاً: مسواك، أمبيرات...)' : 'Optional note...',
                  isDense: true,
                ),
              ),
              const SizedBox(height: 10),
              // Fast Numeric Keypad (includes '000' Iraqi Dinar shortcut!)
              GridView.count(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisCount: 3,
                childAspectRatio: 2.35,
                mainAxisSpacing: 6,
                crossAxisSpacing: 6,
                children: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'BACK']
                    .map((k) => OutlinedButton(
                          onPressed: () => _pressKey(k),
                          child: k == 'BACK'
                              ? const Icon(Icons.backspace_outlined, size: 20)
                              : Text(k, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                        ))
                    .toList(),
              ),
              const SizedBox(height: 10),
              ElevatedButton.icon(
                key: const Key('quick_entry_save_btn'),
                onPressed: _save,
                icon: const Icon(Icons.check),
                label: Text(isAr ? 'حفظ الحركة' : 'Save Transaction'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
