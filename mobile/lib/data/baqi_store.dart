import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';
import '../core/accounting/accounting_engine.dart';
import '../core/accounting/currencies.dart';
import '../core/config/app_config.dart';
import 'local_db.dart';
import 'sync_client.dart';

class SyncConflictItem {
  final String entity;
  final String id;
  final Map<String, dynamic> serverCopy;
  final Map<String, dynamic> clientCopy;

  const SyncConflictItem({
    required this.entity,
    required this.id,
    required this.serverCopy,
    required this.clientCopy,
  });
}

class BaqiStore extends ChangeNotifier {
  final LocalEncryptedDb db;
  final SyncApiClient api;
  final Uuid _uuid = const Uuid();

  bool initialized = false;
  bool onboardingCompleted = false;
  bool isArabic = true;
  bool isDarkMode = false;
  String themeId = 'petrol';
  bool hideAmounts = false;
  bool biometricLockEnabled = false;
  bool isUnlocked = true;
  bool useArabicIndicDigits = false;
  bool lockScreenHideAmounts = true;

  String activeCurrency = 'IQD';
  int? salaryDay = 25;
  int? discretionaryCapMinor;
  int usdToIqdRate = 1500; // Manual documented exchange rate (IQD per 1 USD)
  DateTime? lastExchangeRateDate;
  Map<String, int> exchangeRatesMicros = ShgadCurrencies.defaultRatesMicros();
  Map<String, int> customRateOverridesMicros = {'IQD': 1500 * ShgadCurrencies.scale};
  String ratesSourceLabel = 'الأسعار المرجعية + سعر السوق العراقي';

  // Optional cloud account state (null = local guest mode)
  String? userEmail;
  String? accessToken;
  DateTime? lastSyncedAt;
  bool isSyncing = false;
  String? lastSyncError;
  bool cloudMaintenanceMode = false;
  SyncEntitlementState entitlement = const SyncEntitlementState();
  List<SyncConflictItem> pendingConflicts = [];

  List<AccountModel> accounts = [];
  List<CategoryModel> categories = [];
  List<TransactionModel> transactions = [];
  List<ObligationModel> obligations = [];
  List<SavingsGoalModel> savingsGoals = [];
  List<DebtModel> debts = [];
  List<CategoryBudgetModel> categoryBudgets = [];

  String? lastUsedAccountId;

  BaqiStore({LocalEncryptedDb? db, SyncApiClient? api})
      : db = db ?? LocalEncryptedDb(),
        api = api ?? SyncApiClient();

  bool get isPlus => entitlement.isPlusActiveOffline;
  int get maxActiveWallets => isPlus ? 99 : 2;

  Future<void> load() async {
    await db.init();
    final raw = await db.readString('baqi_state_v1');
    if (raw != null && raw.isNotEmpty) {
      _hydrateFromJson(jsonDecode(raw) as Map<String, dynamic>);
    } else {
      _seedDefaultIraqiCategories();
      if (AppConfig.demoOfflineDefault) {
        _seedInitialLocalWallet();
      }
    }
    isUnlocked = !biometricLockEnabled;
    initialized = true;
    notifyListeners();
  }

  void _seedDefaultIraqiCategories() {
    categories = const [
      CategoryModel(id: 'cat_gen', nameAr: 'المولدة والكهرباء', nameEn: 'Generator & Power', iconName: 'bolt', colorValue: 0xFFD97706, isDiscretionary: false),
      CategoryModel(id: 'cat_rent', nameAr: 'الإيجار', nameEn: 'Rent', iconName: 'home', colorValue: 0xFF10263B, isDiscretionary: false),
      CategoryModel(id: 'cat_groc', nameAr: 'البقالة والسوق', nameEn: 'Groceries', iconName: 'shopping_basket', colorValue: 0xFF087565, isDiscretionary: true),
      CategoryModel(id: 'cat_trans', nameAr: 'النقل والوقود', nameEn: 'Transport & Fuel', iconName: 'directions_car', colorValue: 0xFF2563EB, isDiscretionary: true),
      CategoryModel(id: 'cat_net', nameAr: 'الإنترنت والاتصالات', nameEn: 'Internet & Telecom', iconName: 'wifi', colorValue: 0xFF0D9488, isDiscretionary: false),
      CategoryModel(id: 'cat_med', nameAr: 'العلاج والصيدلية', nameEn: 'Healthcare', iconName: 'medical_services', colorValue: 0xFFDC2626, isDiscretionary: true),
      CategoryModel(id: 'cat_occ', nameAr: 'المناسبات والضيافة', nameEn: 'Occasions', iconName: 'celebration', colorValue: 0xFFB45309, isDiscretionary: true),
      CategoryModel(id: 'cat_other', nameAr: 'مصاريف أخرى', nameEn: 'Other Expenses', iconName: 'receipt', colorValue: 0xFF475569, isDiscretionary: true),
      CategoryModel(id: 'cat_salary', nameAr: 'الراتب الشهري', nameEn: 'Monthly Salary', isIncome: true, iconName: 'payments', colorValue: 0xFF087565, isDiscretionary: false),
      CategoryModel(id: 'cat_extra', nameAr: 'دخل إضافي', nameEn: 'Extra Income', isIncome: true, iconName: 'trending_up', colorValue: 0xFF0E7490, isDiscretionary: false),
    ];
  }

  void _seedInitialLocalWallet() {
    final cashId = _uuid.v4();
    accounts = [
      AccountModel(
        id: cashId,
        name: 'النقدي (دينار عراقي)',
        type: AccountType.cash,
        currencyCode: 'IQD',
        openingBalanceMinor: 0,
        isLiquid: true,
        includeInDailyCalc: true,
      ),
    ];
    lastUsedAccountId = cashId;
  }

  /// Complete first-run setup (can be skipped or customized in local guest mode).
  Future<void> completeOnboarding({
    required bool arabic,
    required String currency,
    required int? salaryDayValue,
    required int openingBalanceMinor,
    bool loadSampleIraqiData = false,
  }) async {
    isArabic = arabic;
    activeCurrency = currency;
    salaryDay = salaryDayValue;
    onboardingCompleted = true;

    if (accounts.isEmpty) {
      _seedInitialLocalWallet();
    }
    accounts[0] = accounts[0].copyWith(
      name: currency == 'IQD'
          ? (arabic ? 'المحفظة النقدية (د.ع)' : 'Cash Wallet (IQD)')
          : (arabic ? 'المحفظة النقدية (\$)' : 'Cash Wallet (USD)'),
      openingBalanceMinor: openingBalanceMinor,
    );

    if (loadSampleIraqiData) {
      _loadOfflineDemoData(accounts[0].id);
    }

    await _persist();
    notifyListeners();
  }

  void _loadOfflineDemoData(String cashId) {
    final now = DateTime.now();
    final bankId = _uuid.v4();
    accounts = [
      AccountModel(
        id: cashId,
        name: isArabic ? 'المحفظة النقدية' : 'Cash Wallet',
        type: AccountType.cash,
        currencyCode: 'IQD',
        openingBalanceMinor: 400000,
        isLiquid: true,
        includeInDailyCalc: true,
      ),
      AccountModel(
        id: bankId,
        name: isArabic ? 'بطاقة الراتب (كي كارد)' : 'Salary Card',
        type: AccountType.bank,
        currencyCode: 'IQD',
        openingBalanceMinor: 500000,
        isLiquid: true,
        includeInDailyCalc: true,
      ),
    ];
    lastUsedAccountId = cashId;
    final cycle = AccountingEngine.resolveCycle(now, salaryDay);
    obligations = [
      ObligationModel(
        id: _uuid.v4(),
        title: isArabic ? 'أمبيرات المولدة' : 'Generator Bill',
        categoryId: 'cat_gen',
        accountId: cashId,
        amountMinor: 100000,
        currencyCode: 'IQD',
        dueDateLocal: now.add(const Duration(days: 3)),
        cycleKey: cycle.cycleKey,
      ),
      ObligationModel(
        id: _uuid.v4(),
        title: isArabic ? 'اشتراك الإنترنت والماء' : 'Internet & Utilities',
        categoryId: 'cat_net',
        accountId: cashId,
        amountMinor: 150000,
        currencyCode: 'IQD',
        dueDateLocal: now.add(const Duration(days: 5)),
        cycleKey: cycle.cycleKey,
      ),
    ];
    savingsGoals = [
      SavingsGoalModel(
        id: _uuid.v4(),
        name: isArabic ? 'صندوق الطوارئ' : 'Emergency Fund',
        targetMinor: 1000000,
        currentMinor: 150000,
        currencyCode: 'IQD',
        linkedAccountId: bankId,
        isReservedInLiquid: true,
      ),
    ];
    debts = [
      DebtModel(
        id: _uuid.v4(),
        counterpartyName: isArabic ? 'مصطفى (سلفة عمل)' : 'Mustafa (Work Loan)',
        owedToMe: true,
        principalMinor: 100000,
        remainingMinor: 60000,
        currencyCode: 'IQD',
      ),
    ];
    transactions = [
      TransactionModel(
        id: _uuid.v4(),
        idempotencyKey: _uuid.v4(),
        kind: TransactionKind.income,
        occurredAtUtc: now.subtract(const Duration(days: 4)).toUtc(),
        localDate: now.subtract(const Duration(days: 4)),
        categoryId: 'cat_salary',
        note: isArabic ? 'الراتب الشهري' : 'Monthly Salary',
        legs: [TransactionLegModel(accountId: bankId, amountMinor: 1250000, currencyCode: 'IQD', direction: LegDirection.credit)],
      ),
      TransactionModel(
        id: _uuid.v4(),
        idempotencyKey: _uuid.v4(),
        kind: TransactionKind.expense,
        occurredAtUtc: now.subtract(const Duration(days: 3)).toUtc(),
        localDate: now.subtract(const Duration(days: 3)),
        categoryId: 'cat_rent',
        note: isArabic ? 'إيجار الشقة' : 'Apartment Rent',
        legs: [TransactionLegModel(accountId: bankId, amountMinor: 350000, currencyCode: 'IQD', direction: LegDirection.debit)],
      ),
      TransactionModel(
        id: _uuid.v4(),
        idempotencyKey: _uuid.v4(),
        kind: TransactionKind.expense,
        occurredAtUtc: now.subtract(const Duration(days: 1)).toUtc(),
        localDate: now.subtract(const Duration(days: 1)),
        categoryId: 'cat_groc',
        note: isArabic ? 'مسواك السوق والخضار' : 'Groceries & Market',
        legs: [TransactionLegModel(accountId: cashId, amountMinor: 45000, currencyCode: 'IQD', direction: LegDirection.debit)],
      ),
    ];
    categoryBudgets = [
      CategoryBudgetModel(id: _uuid.v4(), categoryId: 'cat_groc', limitMinor: 250000, currencyCode: 'IQD'),
      CategoryBudgetModel(id: _uuid.v4(), categoryId: 'cat_trans', limitMinor: 100000, currencyCode: 'IQD'),
    ];
  }

  DailyBudgetBreakdown get currentDailyBreakdown {
    return AccountingEngine.computeDailyBudget(
      todayLocal: DateTime.now(),
      salaryDay: salaryDay,
      currencyCode: activeCurrency,
      accounts: accounts,
      categories: categories,
      transactions: transactions,
      obligations: obligations,
      savingsGoals: savingsGoals,
      discretionaryCapMinor: discretionaryCapMinor,
    );
  }

  int accountBalance(AccountModel acc) =>
      AccountingEngine.computeAccountBalanceMinor(acc, transactions);

  List<TransactionModel> get activeTransactions =>
      transactions.where((t) => !t.isDeleted).toList()
        ..sort((a, b) => b.occurredAtUtc.compareTo(a.occurredAtUtc));

  Map<String, AccountModel> get accountsMap => {for (final a in accounts) a.id: a};
  Map<String, CategoryModel> get categoriesMap => {for (final c in categories) c.id: c};

  /// Records an expense or income (<10 seconds flow).
  Future<TransactionModel> addSimpleTransaction({
    required TransactionKind kind,
    required String accountId,
    required int amountMinor,
    required String? categoryId,
    String? note,
    DateTime? localDate,
    String? obligationId,
    String? parentTransactionId,
  }) async {
    final acc = accounts.firstWhere((a) => a.id == accountId);
    final now = DateTime.now();
    final isInflow = kind == TransactionKind.income ||
        kind == TransactionKind.refund ||
        kind == TransactionKind.debtTake ||
        kind == TransactionKind.debtCollect;
    final tx = TransactionModel(
      id: _uuid.v4(),
      idempotencyKey: _uuid.v4(),
      kind: kind,
      occurredAtUtc: now.toUtc(),
      localDate: localDate ?? DateTime(now.year, now.month, now.day),
      categoryId: categoryId,
      obligationId: obligationId,
      parentTransactionId: parentTransactionId,
      note: note?.trim().isEmpty == true ? null : note?.trim(),
      legs: [
        TransactionLegModel(
          accountId: accountId,
          amountMinor: amountMinor,
          currencyCode: acc.currencyCode,
          direction: isInflow ? LegDirection.credit : LegDirection.debit,
        ),
      ],
    );
    transactions.insert(0, tx);
    lastUsedAccountId = accountId;
    await _persist();
    notifyListeners();
    return tx;
  }

  /// Atomic 2-leg transfer between accounts (excluded from income & expense; optional fee recorded as expense).
  Future<TransactionModel> addTransfer({
    required String fromAccountId,
    required String toAccountId,
    required int sourceAmountMinor,
    required int destAmountMinor,
    int feeMinor = 0,
    String? note,
  }) async {
    final fromAcc = accounts.firstWhere((a) => a.id == fromAccountId);
    final toAcc = accounts.firstWhere((a) => a.id == toAccountId);
    final now = DateTime.now();
    final legs = <TransactionLegModel>[
      TransactionLegModel(
        accountId: fromAccountId,
        amountMinor: sourceAmountMinor,
        currencyCode: fromAcc.currencyCode,
        direction: LegDirection.debit,
      ),
      TransactionLegModel(
        accountId: toAccountId,
        amountMinor: destAmountMinor,
        currencyCode: toAcc.currencyCode,
        direction: LegDirection.credit,
      ),
      if (feeMinor > 0)
        TransactionLegModel(
          accountId: fromAccountId,
          amountMinor: feeMinor,
          currencyCode: fromAcc.currencyCode,
          direction: LegDirection.debit,
          isFee: true,
        ),
    ];
    final tx = TransactionModel(
      id: _uuid.v4(),
      idempotencyKey: _uuid.v4(),
      kind: TransactionKind.transfer,
      occurredAtUtc: now.toUtc(),
      localDate: DateTime(now.year, now.month, now.day),
      note: note,
      legs: legs,
    );
    transactions.insert(0, tx);
    await _persist();
    notifyListeners();
    return tx;
  }

  Future<void> updateTransaction(TransactionModel updated) async {
    final idx = transactions.indexWhere((t) => t.id == updated.id);
    if (idx == -1) return;
    transactions[idx] = updated.copyWith(version: transactions[idx].version + 1);
    await _persist();
    notifyListeners();
  }

  Future<TransactionModel?> duplicateTransaction(String txId) async {
    final orig = transactions.where((t) => t.id == txId).firstOrNull;
    if (orig == null) return null;
    final now = DateTime.now();
    final copy = TransactionModel(
      id: _uuid.v4(),
      idempotencyKey: _uuid.v4(),
      kind: orig.kind,
      occurredAtUtc: now.toUtc(),
      localDate: DateTime(now.year, now.month, now.day),
      categoryId: orig.categoryId,
      note: orig.note,
      legs: orig.legs,
    );
    transactions.insert(0, copy);
    await _persist();
    notifyListeners();
    return copy;
  }

  Future<void> softDeleteTransaction(String txId) async {
    final idx = transactions.indexWhere((t) => t.id == txId);
    if (idx == -1) return;
    transactions[idx] = transactions[idx].copyWith(
      deletedAt: DateTime.now().toUtc(),
      version: transactions[idx].version + 1,
    );
    await _persist();
    notifyListeners();
  }

  Future<void> undoDeleteTransaction(String txId) async {
    final idx = transactions.indexWhere((t) => t.id == txId);
    if (idx == -1) return;
    transactions[idx] = transactions[idx].copyWith(
      clearDeletedAt: true,
      version: transactions[idx].version + 1,
    );
    await _persist();
    notifyListeners();
  }

  /// Confirms full or partial payment of a recurring/upcoming obligation and links it atomically.
  Future<void> payObligation({
    required String obligationId,
    required String accountId,
    required int payAmountMinor,
  }) async {
    final idx = obligations.indexWhere((o) => o.id == obligationId);
    if (idx == -1) return;
    final ob = obligations[idx];
    final actualPay = payAmountMinor.clamp(1, ob.remainingMinor);
    obligations[idx] = ob.copyWith(paidMinor: ob.paidMinor + actualPay);
    await addSimpleTransaction(
      kind: TransactionKind.expense,
      accountId: accountId,
      amountMinor: actualPay,
      categoryId: ob.categoryId ?? 'cat_other',
      obligationId: ob.id,
      note: ob.title,
    );
  }

  Future<void> addObligation(ObligationModel ob) async {
    obligations.add(ob);
    await _persist();
    notifyListeners();
  }

  Future<void> addSavingsGoal(SavingsGoalModel goal) async {
    savingsGoals.add(goal);
    await _persist();
    notifyListeners();
  }

  Future<void> addDebt(DebtModel debt) async {
    debts.add(debt);
    await _persist();
    notifyListeners();
  }

  Future<void> settleDebtPayment({
    required String debtId,
    required String accountId,
    required int principalPayMinor,
    int costMinor = 0,
  }) async {
    final idx = debts.indexWhere((d) => d.id == debtId);
    if (idx == -1) return;
    final d = debts[idx];
    final actual = principalPayMinor.clamp(1, d.remainingMinor);
    debts[idx] = d.copyWith(
      remainingMinor: d.remainingMinor - actual,
      costMinor: d.costMinor + costMinor,
    );
    await addSimpleTransaction(
      kind: d.owedToMe ? TransactionKind.debtCollect : TransactionKind.debtRepay,
      accountId: accountId,
      amountMinor: actual,
      categoryId: null,
      note: '${d.owedToMe ? "تحصيل دين" : "سداد دين"}: ${d.counterpartyName}',
    );
    if (costMinor > 0) {
      await addSimpleTransaction(
        kind: TransactionKind.fee,
        accountId: accountId,
        amountMinor: costMinor,
        categoryId: 'cat_other',
        note: 'تكلفة/فائدة دين: ${d.counterpartyName}',
      );
    }
  }

  Future<String?> addAccount({
    required String name,
    required AccountType type,
    required String currencyCode,
    required int openingBalanceMinor,
    required bool isLiquid,
  }) async {
    final activeCount = accounts.where((a) => a.deletedAt == null && a.isActive).length;
    if (activeCount >= maxActiveWallets) {
      return isArabic
          ? 'الحد الأقصى للباقة المجانية محفظتان نشطتان.'
          : 'Free plan supports up to 2 active wallets.';
    }
    accounts.add(
      AccountModel(
        id: _uuid.v4(),
        name: name,
        type: type,
        currencyCode: currencyCode,
        openingBalanceMinor: openingBalanceMinor,
        isLiquid: isLiquid,
        includeInDailyCalc: isLiquid,
      ),
    );
    await _persist();
    notifyListeners();
    return null;
  }

  Future<void> setDiscretionaryCap(int? capMinor) async {
    discretionaryCapMinor = capMinor;
    await _persist();
    notifyListeners();
  }

  Future<void> setCategoryBudget(String categoryId, int limitMinor) async {
    categoryBudgets.removeWhere((b) => b.categoryId == categoryId && b.currencyCode == activeCurrency);
    if (limitMinor > 0) {
      categoryBudgets.add(
        CategoryBudgetModel(
          id: _uuid.v4(),
          categoryId: categoryId,
          limitMinor: limitMinor,
          currencyCode: activeCurrency,
        ),
      );
    }
    await _persist();
    notifyListeners();
  }

  Future<void> toggleLanguage() async {
    isArabic = !isArabic;
    await _persist();
    notifyListeners();
  }

  Future<void> toggleDarkMode() async {
    isDarkMode = !isDarkMode;
    themeId = isDarkMode ? 'dark' : 'petrol';
    await _persist();
    notifyListeners();
  }

  Future<void> setThemeId(String nextId) async {
    themeId = nextId;
    isDarkMode = nextId == 'dark';
    await _persist();
    notifyListeners();
  }

  Future<bool> refreshLiveExchangeRates() async {
    final fetched = await ShgadCurrencies.fetchLiveRatesMicros();
    if (fetched == null) return false;
    exchangeRatesMicros = fetched;
    lastExchangeRateDate = DateTime.now();
    ratesSourceLabel = 'ExchangeRate-API (open.er-api.com — مباشر)';
    await _persist();
    notifyListeners();
    return true;
  }

  Future<void> setCustomRateMicros(String currencyCode, int? rateMicros) async {
    final code = currencyCode.toUpperCase();
    if (rateMicros == null || rateMicros <= 0) {
      customRateOverridesMicros.remove(code);
    } else {
      customRateOverridesMicros[code] = rateMicros;
      if (code == 'IQD') {
        usdToIqdRate = rateMicros ~/ ShgadCurrencies.scale;
      }
    }
    await _persist();
    notifyListeners();
  }

  Future<void> toggleHideAmounts() async {
    hideAmounts = !hideAmounts;
    await _persist();
    notifyListeners();
  }

  Future<void> setActiveCurrency(String currency) async {
    activeCurrency = currency;
    await _persist();
    notifyListeners();
  }

  Future<void> setSalaryDay(int? day) async {
    salaryDay = day;
    await _persist();
    notifyListeners();
  }

  Future<void> setBiometricLock(bool enabled) async {
    biometricLockEnabled = enabled;
    isUnlocked = true;
    await _persist();
    notifyListeners();
  }

  void unlockApp() {
    isUnlocked = true;
    notifyListeners();
  }

  Future<void> setServerUrl(String url) async {
    api.baseUrl = url.trim().replaceAll(RegExp(r'/+$'), '');
    await _persist();
    notifyListeners();
  }

  /// Cloud sign-in & optional sync (preserves local guest records until user confirms merge).
  Future<void> signInCloud(String email, String password, {bool mergeGuestData = true}) async {
    final res = await api.login(email, password);
    userEmail = res['user']?['email'] as String?;
    accessToken = res['accessToken'] as String?;
    api.accessToken = accessToken;
    _applyEntitlementFromServer(res['entitlement'] as Map<String, dynamic>?);
    await _persist();
    notifyListeners();
    if (mergeGuestData) {
      await syncNow(isGuestMerge: true);
    }
  }

  Future<void> registerCloud(String email, String password, String fullName, {bool mergeGuestData = true}) async {
    final res = await api.register(email, password, fullName);
    userEmail = res['user']?['email'] as String?;
    accessToken = res['accessToken'] as String?;
    api.accessToken = accessToken;
    _applyEntitlementFromServer(res['entitlement'] as Map<String, dynamic>?);
    await _persist();
    notifyListeners();
    if (mergeGuestData) {
      await syncNow(isGuestMerge: true);
    }
  }

  Future<void> syncNow({bool isGuestMerge = false}) async {
    if (accessToken == null) return;
    isSyncing = true;
    lastSyncError = null;
    notifyListeners();
    try {
      final status = await api.fetchSyncStatus();
      cloudMaintenanceMode = status['cloudMaintenance'] == true;
      _applyEntitlementFromServer(status['entitlement'] as Map<String, dynamic>?);

      if (!cloudMaintenanceMode) {
        final pushRes = await api.pushSnapshot({
          'isGuestMerge': isGuestMerge,
          'accounts': accounts
              .map((a) => {
                    'id': a.id,
                    'name': a.name,
                    'type': a.type.name,
                    'currencyCode': a.currencyCode,
                    'openingBalanceMinor': a.openingBalanceMinor,
                    'isLiquid': a.isLiquid,
                    'includeInDailyCalc': a.includeInDailyCalc,
                    'isActive': a.isActive,
                    'version': a.version,
                    'deletedAt': a.deletedAt?.toIso8601String(),
                  })
              .toList(),
          'transactions': transactions
              .map((t) => {
                    'id': t.id,
                    'idempotencyKey': t.idempotencyKey,
                    'kind': _txKindApi(t.kind),
                    'occurredAt': t.occurredAtUtc.toIso8601String(),
                    'localDate':
                        '${t.localDate.year}-${t.localDate.month.toString().padLeft(2, '0')}-${t.localDate.day.toString().padLeft(2, '0')}',
                    'note': t.note,
                    'version': t.version,
                    'deletedAt': t.deletedAt?.toIso8601String(),
                    'legs': t.legs
                        .map((l) => {
                              'accountId': l.accountId,
                              'amountMinor': l.amountMinor,
                              'currencyCode': l.currencyCode,
                              'direction': l.direction.name,
                              'isFee': l.isFee,
                            })
                        .toList(),
                  })
              .toList(),
        });

        final rawConflicts = (pushRes['conflicts'] as List<dynamic>? ?? []);
        pendingConflicts = rawConflicts
            .map((c) => SyncConflictItem(
                  entity: c['entity'] as String,
                  id: c['id'] as String,
                  serverCopy: Map<String, dynamic>.from(c['serverCopy'] as Map),
                  clientCopy: Map<String, dynamic>.from(c['clientCopy'] as Map),
                ))
            .toList();
      }

      lastSyncedAt = DateTime.now();
    } catch (e) {
      lastSyncError = e.toString().replaceFirst('Exception: ', '');
    } finally {
      isSyncing = false;
      await _persist();
      notifyListeners();
    }
  }

  /// Securely wipes local account memory on logout to guarantee two accounts never mix.
  Future<void> signOutAndWipeLocal() async {
    userEmail = null;
    accessToken = null;
    api.accessToken = null;
    entitlement = const SyncEntitlementState();
    accounts = [];
    transactions = [];
    obligations = [];
    savingsGoals = [];
    debts = [];
    categoryBudgets = [];
    pendingConflicts = [];
    lastSyncedAt = null;
    await db.wipeAccountData();
    _seedDefaultIraqiCategories();
    _seedInitialLocalWallet();
    await _persist();
    notifyListeners();
  }

  void _applyEntitlementFromServer(Map<String, dynamic>? ent) {
    if (ent == null) return;
    final signed = ent['signedToken'] as Map<String, dynamic>?;
    final payload = signed?['payload'] as Map<String, dynamic>?;
    entitlement = SyncEntitlementState(
      tier: (ent['tier'] as String?) ?? 'free',
      source: (ent['source'] as String?) ?? 'default_free',
      expiresAt: ent['expiresAt'] != null ? DateTime.tryParse(ent['expiresAt'] as String) : null,
      offlineValidUntil: payload?['offlineValidUntil'] != null
          ? DateTime.tryParse(payload!['offlineValidUntil'] as String)
          : null,
      signature: signed?['signature'] as String?,
    );
  }

  String _txKindApi(TransactionKind k) {
    switch (k) {
      case TransactionKind.debtGive:
        return 'debt_give';
      case TransactionKind.debtTake:
        return 'debt_take';
      case TransactionKind.debtRepay:
        return 'debt_repay';
      case TransactionKind.debtCollect:
        return 'debt_collect';
      default:
        return k.name;
    }
  }

  Future<void> _persist() async {
    final jsonMap = {
      'onboardingCompleted': onboardingCompleted,
      'isArabic': isArabic,
      'isDarkMode': isDarkMode,
      'themeId': themeId,
      'hideAmounts': hideAmounts,
      'biometricLockEnabled': biometricLockEnabled,
      'activeCurrency': activeCurrency,
      'salaryDay': salaryDay,
      'discretionaryCapMinor': discretionaryCapMinor,
      'usdToIqdRate': usdToIqdRate,
      'exchangeRatesMicros': exchangeRatesMicros,
      'customRateOverridesMicros': customRateOverridesMicros,
      'ratesSourceLabel': ratesSourceLabel,
      'userEmail': userEmail,
      'accessToken': accessToken,
      'apiBaseUrl': api.baseUrl,
      'lastSyncedAt': lastSyncedAt?.toIso8601String(),
      'entitlement': entitlement.toJson(),
      'lastUsedAccountId': lastUsedAccountId,
      'accounts': accounts
          .map((a) => {
                'id': a.id,
                'name': a.name,
                'type': a.type.name,
                'currencyCode': a.currencyCode,
                'openingBalanceMinor': a.openingBalanceMinor,
                'isLiquid': a.isLiquid,
                'includeInDailyCalc': a.includeInDailyCalc,
                'isActive': a.isActive,
                'version': a.version,
              })
          .toList(),
      'transactions': transactions
          .map((t) => {
                'id': t.id,
                'idempotencyKey': t.idempotencyKey,
                'kind': t.kind.name,
                'occurredAtUtc': t.occurredAtUtc.toIso8601String(),
                'localDate': t.localDate.toIso8601String(),
                'categoryId': t.categoryId,
                'obligationId': t.obligationId,
                'note': t.note,
                'version': t.version,
                'deletedAt': t.deletedAt?.toIso8601String(),
                'legs': t.legs
                    .map((l) => {
                          'accountId': l.accountId,
                          'amountMinor': l.amountMinor,
                          'currencyCode': l.currencyCode,
                          'direction': l.direction.name,
                          'isFee': l.isFee,
                        })
                    .toList(),
              })
          .toList(),
      'obligations': obligations
          .map((o) => {
                'id': o.id,
                'title': o.title,
                'categoryId': o.categoryId,
                'accountId': o.accountId,
                'amountMinor': o.amountMinor,
                'paidMinor': o.paidMinor,
                'currencyCode': o.currencyCode,
                'dueDateLocal': o.dueDateLocal.toIso8601String(),
                'cycleKey': o.cycleKey,
                'isSkipped': o.isSkipped,
              })
          .toList(),
      'savingsGoals': savingsGoals
          .map((g) => {
                'id': g.id,
                'name': g.name,
                'targetMinor': g.targetMinor,
                'currentMinor': g.currentMinor,
                'currencyCode': g.currencyCode,
                'linkedAccountId': g.linkedAccountId,
                'isReservedInLiquid': g.isReservedInLiquid,
              })
          .toList(),
      'debts': debts
          .map((d) => {
                'id': d.id,
                'counterpartyName': d.counterpartyName,
                'owedToMe': d.owedToMe,
                'principalMinor': d.principalMinor,
                'remainingMinor': d.remainingMinor,
                'costMinor': d.costMinor,
                'currencyCode': d.currencyCode,
                'notes': d.notes,
              })
          .toList(),
      'categoryBudgets': categoryBudgets
          .map((b) => {
                'id': b.id,
                'categoryId': b.categoryId,
                'limitMinor': b.limitMinor,
                'currencyCode': b.currencyCode,
              })
          .toList(),
    };
    await db.writeString('baqi_state_v1', jsonEncode(jsonMap));
  }

  void _hydrateFromJson(Map<String, dynamic> m) {
    _seedDefaultIraqiCategories();
    onboardingCompleted = m['onboardingCompleted'] == true;
    isArabic = m['isArabic'] != false;
    isDarkMode = m['isDarkMode'] == true;
    themeId = (m['themeId'] as String?) ?? (isDarkMode ? 'dark' : 'petrol');
    hideAmounts = m['hideAmounts'] == true;
    biometricLockEnabled = m['biometricLockEnabled'] == true;
    activeCurrency = (m['activeCurrency'] as String?) ?? 'IQD';
    salaryDay = m['salaryDay'] as int?;
    discretionaryCapMinor = m['discretionaryCapMinor'] as int?;
    usdToIqdRate = (m['usdToIqdRate'] as int?) ?? 1500;
    if (m['exchangeRatesMicros'] is Map) {
      exchangeRatesMicros = (m['exchangeRatesMicros'] as Map)
          .map((k, v) => MapEntry(k.toString(), (v as num).round()));
    }
    if (m['customRateOverridesMicros'] is Map) {
      customRateOverridesMicros = (m['customRateOverridesMicros'] as Map)
          .map((k, v) => MapEntry(k.toString(), (v as num).round()));
    }
    if (m['ratesSourceLabel'] is String) {
      ratesSourceLabel = m['ratesSourceLabel'] as String;
    }
    userEmail = m['userEmail'] as String?;
    accessToken = m['accessToken'] as String?;
    api.accessToken = accessToken;
    if (m['apiBaseUrl'] != null) api.baseUrl = m['apiBaseUrl'] as String;
    if (m['lastSyncedAt'] != null) lastSyncedAt = DateTime.tryParse(m['lastSyncedAt'] as String);
    if (m['entitlement'] != null) {
      entitlement = SyncEntitlementState.fromJson(Map<String, dynamic>.from(m['entitlement'] as Map));
    }
    lastUsedAccountId = m['lastUsedAccountId'] as String?;

    accounts = ((m['accounts'] as List<dynamic>?) ?? [])
        .map((a) => AccountModel(
              id: a['id'] as String,
              name: a['name'] as String,
              type: AccountType.values.firstWhere((e) => e.name == a['type'], orElse: () => AccountType.cash),
              currencyCode: a['currencyCode'] as String,
              openingBalanceMinor: a['openingBalanceMinor'] as int,
              isLiquid: a['isLiquid'] != false,
              includeInDailyCalc: a['includeInDailyCalc'] != false,
              isActive: a['isActive'] != false,
              version: (a['version'] as int?) ?? 1,
            ))
        .toList();

    transactions = ((m['transactions'] as List<dynamic>?) ?? [])
        .map((t) => TransactionModel(
              id: t['id'] as String,
              idempotencyKey: t['idempotencyKey'] as String,
              kind: TransactionKind.values.firstWhere((e) => e.name == t['kind'], orElse: () => TransactionKind.expense),
              occurredAtUtc: DateTime.parse(t['occurredAtUtc'] as String),
              localDate: DateTime.parse(t['localDate'] as String),
              categoryId: t['categoryId'] as String?,
              obligationId: t['obligationId'] as String?,
              note: t['note'] as String?,
              version: (t['version'] as int?) ?? 1,
              deletedAt: t['deletedAt'] != null ? DateTime.parse(t['deletedAt'] as String) : null,
              legs: ((t['legs'] as List<dynamic>?) ?? [])
                  .map((l) => TransactionLegModel(
                        accountId: l['accountId'] as String,
                        amountMinor: l['amountMinor'] as int,
                        currencyCode: l['currencyCode'] as String,
                        direction: l['direction'] == 'credit' ? LegDirection.credit : LegDirection.debit,
                        isFee: l['isFee'] == true,
                      ))
                  .toList(),
            ))
        .toList();

    obligations = ((m['obligations'] as List<dynamic>?) ?? [])
        .map((o) => ObligationModel(
              id: o['id'] as String,
              title: o['title'] as String,
              categoryId: o['categoryId'] as String?,
              accountId: o['accountId'] as String?,
              amountMinor: o['amountMinor'] as int,
              paidMinor: (o['paidMinor'] as int?) ?? 0,
              currencyCode: o['currencyCode'] as String,
              dueDateLocal: DateTime.parse(o['dueDateLocal'] as String),
              cycleKey: o['cycleKey'] as String,
              isSkipped: o['isSkipped'] == true,
            ))
        .toList();

    savingsGoals = ((m['savingsGoals'] as List<dynamic>?) ?? [])
        .map((g) => SavingsGoalModel(
              id: g['id'] as String,
              name: g['name'] as String,
              targetMinor: g['targetMinor'] as int,
              currentMinor: (g['currentMinor'] as int?) ?? 0,
              currencyCode: g['currencyCode'] as String,
              linkedAccountId: g['linkedAccountId'] as String?,
              isReservedInLiquid: g['isReservedInLiquid'] != false,
            ))
        .toList();

    debts = ((m['debts'] as List<dynamic>?) ?? [])
        .map((d) => DebtModel(
              id: d['id'] as String,
              counterpartyName: d['counterpartyName'] as String,
              owedToMe: d['owedToMe'] == true,
              principalMinor: d['principalMinor'] as int,
              remainingMinor: d['remainingMinor'] as int,
              costMinor: (d['costMinor'] as int?) ?? 0,
              currencyCode: d['currencyCode'] as String,
              notes: d['notes'] as String?,
            ))
        .toList();

    categoryBudgets = ((m['categoryBudgets'] as List<dynamic>?) ?? [])
        .map((b) => CategoryBudgetModel(
              id: b['id'] as String,
              categoryId: b['categoryId'] as String,
              limitMinor: b['limitMinor'] as int,
              currencyCode: b['currencyCode'] as String,
            ))
        .toList();
  }
}
