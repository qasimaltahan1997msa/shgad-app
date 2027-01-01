// Pure Dart Integer Accounting Engine for Baqi.
// Implements all financial, salary-cycle, ledger, and safe-to-spend rules with ZERO floats.

enum AccountType { cash, bank, wallet, savings, other }

enum TransactionKind {
  expense,
  income,
  transfer,
  refund,
  debtGive,
  debtTake,
  debtRepay,
  debtCollect,
  fee,
}

enum LegDirection { debit, credit }

class AccountModel {
  final String id;
  final String name;
  final AccountType type;
  final String currencyCode;
  final int openingBalanceMinor;
  final bool isLiquid;
  final bool includeInDailyCalc;
  final bool isActive;
  final int version;
  final DateTime? deletedAt;

  const AccountModel({
    required this.id,
    required this.name,
    required this.type,
    required this.currencyCode,
    required this.openingBalanceMinor,
    this.isLiquid = true,
    this.includeInDailyCalc = true,
    this.isActive = true,
    this.version = 1,
    this.deletedAt,
  });

  AccountModel copyWith({
    String? name,
    AccountType? type,
    int? openingBalanceMinor,
    bool? isLiquid,
    bool? includeInDailyCalc,
    bool? isActive,
    int? version,
    DateTime? deletedAt,
  }) {
    return AccountModel(
      id: id,
      name: name ?? this.name,
      type: type ?? this.type,
      currencyCode: currencyCode,
      openingBalanceMinor: openingBalanceMinor ?? this.openingBalanceMinor,
      isLiquid: isLiquid ?? this.isLiquid,
      includeInDailyCalc: includeInDailyCalc ?? this.includeInDailyCalc,
      isActive: isActive ?? this.isActive,
      version: version ?? this.version,
      deletedAt: deletedAt ?? this.deletedAt,
    );
  }
}

class CategoryModel {
  final String id;
  final String nameAr;
  final String nameEn;
  final bool isIncome;
  final String iconName;
  final int colorValue;
  final bool isDiscretionary;

  const CategoryModel({
    required this.id,
    required this.nameAr,
    required this.nameEn,
    this.isIncome = false,
    this.iconName = 'category',
    this.colorValue = 0xFF087565,
    this.isDiscretionary = true,
  });

  String label(bool isArabic) => isArabic ? nameAr : nameEn;
}

class TransactionLegModel {
  final String accountId;
  final int amountMinor;
  final String currencyCode;
  final LegDirection direction;
  final bool isFee;
  final int? exchangeRateNumerator;
  final int? exchangeRateDenominator;

  const TransactionLegModel({
    required this.accountId,
    required this.amountMinor,
    required this.currencyCode,
    required this.direction,
    this.isFee = false,
    this.exchangeRateNumerator,
    this.exchangeRateDenominator,
  });
}

class TransactionModel {
  final String id;
  final String idempotencyKey;
  final TransactionKind kind;
  final DateTime occurredAtUtc;
  final DateTime localDate;
  final String? categoryId;
  final String? parentTransactionId;
  final String? obligationId;
  final String? debtId;
  final String? note;
  final List<TransactionLegModel> legs;
  final int version;
  final DateTime? deletedAt;

  const TransactionModel({
    required this.id,
    required this.idempotencyKey,
    required this.kind,
    required this.occurredAtUtc,
    required this.localDate,
    this.categoryId,
    this.parentTransactionId,
    this.obligationId,
    this.debtId,
    this.note,
    required this.legs,
    this.version = 1,
    this.deletedAt,
  });

  bool get isDeleted => deletedAt != null;

  int get primaryAmountMinor {
    final nonFee = legs.where((l) => !l.isFee).toList();
    if (nonFee.isNotEmpty) return nonFee.first.amountMinor;
    return legs.isNotEmpty ? legs.first.amountMinor : 0;
  }

  String get primaryCurrency {
    return legs.isNotEmpty ? legs.first.currencyCode : 'IQD';
  }

  TransactionModel copyWith({
    TransactionKind? kind,
    DateTime? occurredAtUtc,
    DateTime? localDate,
    String? categoryId,
    String? note,
    List<TransactionLegModel>? legs,
    int? version,
    DateTime? deletedAt,
    bool clearDeletedAt = false,
  }) {
    return TransactionModel(
      id: id,
      idempotencyKey: idempotencyKey,
      kind: kind ?? this.kind,
      occurredAtUtc: occurredAtUtc ?? this.occurredAtUtc,
      localDate: localDate ?? this.localDate,
      categoryId: categoryId ?? this.categoryId,
      parentTransactionId: parentTransactionId,
      obligationId: obligationId,
      debtId: debtId,
      note: note ?? this.note,
      legs: legs ?? this.legs,
      version: version ?? this.version,
      deletedAt: clearDeletedAt ? null : (deletedAt ?? this.deletedAt),
    );
  }
}

class ObligationModel {
  final String id;
  final String title;
  final String? categoryId;
  final String? accountId;
  final int amountMinor;
  final int paidMinor;
  final String currencyCode;
  final DateTime dueDateLocal;
  final String recurrence; // none, monthly, weekly, yearly
  final String cycleKey;
  final bool isSkipped;

  const ObligationModel({
    required this.id,
    required this.title,
    this.categoryId,
    this.accountId,
    required this.amountMinor,
    this.paidMinor = 0,
    required this.currencyCode,
    required this.dueDateLocal,
    this.recurrence = 'monthly',
    required this.cycleKey,
    this.isSkipped = false,
  });

  int get remainingMinor => isSkipped ? 0 : (amountMinor - paidMinor).clamp(0, amountMinor);
  bool get isFullyPaid => remainingMinor == 0;

  ObligationModel copyWith({int? paidMinor, bool? isSkipped}) {
    return ObligationModel(
      id: id,
      title: title,
      categoryId: categoryId,
      accountId: accountId,
      amountMinor: amountMinor,
      paidMinor: paidMinor ?? this.paidMinor,
      currencyCode: currencyCode,
      dueDateLocal: dueDateLocal,
      recurrence: recurrence,
      cycleKey: cycleKey,
      isSkipped: isSkipped ?? this.isSkipped,
    );
  }
}

class SavingsGoalModel {
  final String id;
  final String name;
  final int targetMinor;
  final int currentMinor;
  final String currencyCode;
  final String? linkedAccountId;
  final bool isReservedInLiquid;
  final DateTime? targetDate;

  const SavingsGoalModel({
    required this.id,
    required this.name,
    required this.targetMinor,
    this.currentMinor = 0,
    required this.currencyCode,
    this.linkedAccountId,
    this.isReservedInLiquid = true,
    this.targetDate,
  });

  SavingsGoalModel copyWith({int? currentMinor, bool? isReservedInLiquid}) {
    return SavingsGoalModel(
      id: id,
      name: name,
      targetMinor: targetMinor,
      currentMinor: currentMinor ?? this.currentMinor,
      currencyCode: currencyCode,
      linkedAccountId: linkedAccountId,
      isReservedInLiquid: isReservedInLiquid ?? this.isReservedInLiquid,
      targetDate: targetDate,
    );
  }
}

class DebtModel {
  final String id;
  final String counterpartyName;
  final bool owedToMe; // true = owed to me, false = owed by me
  final int principalMinor;
  final int remainingMinor;
  final int costMinor;
  final String currencyCode;
  final DateTime? dueDate;
  final String? notes;

  const DebtModel({
    required this.id,
    required this.counterpartyName,
    required this.owedToMe,
    required this.principalMinor,
    required this.remainingMinor,
    this.costMinor = 0,
    required this.currencyCode,
    this.dueDate,
    this.notes,
  });

  DebtModel copyWith({int? remainingMinor, int? costMinor}) {
    return DebtModel(
      id: id,
      counterpartyName: counterpartyName,
      owedToMe: owedToMe,
      principalMinor: principalMinor,
      remainingMinor: remainingMinor ?? this.remainingMinor,
      costMinor: costMinor ?? this.costMinor,
      currencyCode: currencyCode,
      dueDate: dueDate,
      notes: notes,
    );
  }
}

class CategoryBudgetModel {
  final String id;
  final String categoryId;
  final int limitMinor;
  final String currencyCode;
  final bool alert80;
  final bool alert100;

  const CategoryBudgetModel({
    required this.id,
    required this.categoryId,
    required this.limitMinor,
    required this.currencyCode,
    this.alert80 = true,
    this.alert100 = true,
  });
}

class SalaryCycleRange {
  final DateTime startLocal;
  final DateTime endLocalInclusive;
  final DateTime nextSalaryDateLocal;
  final bool isCalendarFallback;

  const SalaryCycleRange({
    required this.startLocal,
    required this.endLocalInclusive,
    required this.nextSalaryDateLocal,
    required this.isCalendarFallback,
  });

  String get cycleKey =>
      '${startLocal.year}-${startLocal.month.toString().padLeft(2, '0')}';

  /// Remaining days INCLUDING today, EXCLUDING next salary date. Always >= 1.
  int remainingDaysFrom(DateTime todayLocal) {
    final today = DateTime(todayLocal.year, todayLocal.month, todayLocal.day);
    final next = DateTime(nextSalaryDateLocal.year, nextSalaryDateLocal.month, nextSalaryDateLocal.day);
    final diff = next.difference(today).inDays;
    return diff < 1 ? 1 : diff;
  }
}

class DailyBudgetBreakdown {
  final String currencyCode;
  final int liquidCashMinor;
  final int remainingObligationsMinor;
  final int reservedSavingsMinor;
  final int availableCashMinor;
  final int? discretionaryCapMinor;
  final int netDiscretionarySpentMinor;
  final int? remainingDiscretionaryCapMinor;
  final int dailyBasisMinor;
  final int remainingDays;
  final int suggestedDailyMinor;
  final int deficitMinor;
  final bool cappedByDiscretionaryLimit;
  final SalaryCycleRange cycle;

  const DailyBudgetBreakdown({
    required this.currencyCode,
    required this.liquidCashMinor,
    required this.remainingObligationsMinor,
    required this.reservedSavingsMinor,
    required this.availableCashMinor,
    required this.discretionaryCapMinor,
    required this.netDiscretionarySpentMinor,
    required this.remainingDiscretionaryCapMinor,
    required this.dailyBasisMinor,
    required this.remainingDays,
    required this.suggestedDailyMinor,
    required this.deficitMinor,
    required this.cappedByDiscretionaryLimit,
    required this.cycle,
  });
}

class AccountingEngine {
  static int daysInMonth(int year, int month) {
    return DateTime(year, month + 1, 0).day;
  }

  /// Clamps a target salary day (e.g. 31) into a specific (year, month).
  /// When day 31 doesn't exist (e.g. Feb 28/29, Apr 30), returns the last day of that month,
  /// and automatically returns to 31 in months with 31 days!
  static DateTime clampSalaryDate(int year, int month, int salaryDay) {
    final maxDay = daysInMonth(year, month);
    final day = salaryDay > maxDay ? maxDay : salaryDay;
    return DateTime(year, month, day);
  }

  /// Resolves the active salary cycle containing [todayLocal].
  /// If [salaryDay] is null, falls back to the calendar month.
  static SalaryCycleRange resolveCycle(DateTime todayLocal, int? salaryDay) {
    final today = DateTime(todayLocal.year, todayLocal.month, todayLocal.day);
    if (salaryDay == null) {
      final start = DateTime(today.year, today.month, 1);
      final nextMonthStart = DateTime(today.year, today.month + 1, 1);
      final endInclusive = nextMonthStart.subtract(const Duration(days: 1));
      return SalaryCycleRange(
        startLocal: start,
        endLocalInclusive: endInclusive,
        nextSalaryDateLocal: nextMonthStart,
        isCalendarFallback: true,
      );
    }

    final thisMonthPayday = clampSalaryDate(today.year, today.month, salaryDay);
    late final DateTime start;
    late final DateTime nextPayday;

    if (!today.isBefore(thisMonthPayday)) {
      start = thisMonthPayday;
      final nextY = today.month == 12 ? today.year + 1 : today.year;
      final nextM = today.month == 12 ? 1 : today.month + 1;
      nextPayday = clampSalaryDate(nextY, nextM, salaryDay);
    } else {
      final prevY = today.month == 1 ? today.year - 1 : today.year;
      final prevM = today.month == 1 ? 12 : today.month - 1;
      start = clampSalaryDate(prevY, prevM, salaryDay);
      nextPayday = thisMonthPayday;
    }

    return SalaryCycleRange(
      startLocal: start,
      endLocalInclusive: nextPayday.subtract(const Duration(days: 1)),
      nextSalaryDateLocal: nextPayday,
      isCalendarFallback: false,
    );
  }

  /// Derives an account's exact balance from opening balance + posted non-deleted legs.
  /// Opening balance is never counted as income.
  static int computeAccountBalanceMinor(
    AccountModel account,
    List<TransactionModel> transactions,
  ) {
    int balance = account.openingBalanceMinor;
    for (final tx in transactions) {
      if (tx.isDeleted) continue;
      for (final leg in tx.legs) {
        if (leg.accountId != account.id) continue;
        if (leg.direction == LegDirection.credit) {
          balance += leg.amountMinor;
        } else {
          balance -= leg.amountMinor;
        }
      }
    }
    return balance;
  }

  /// Computes net category expenses in a date range & currency:
  /// - Excludes transfers (transfers are atomic 2-leg movements, never income/expense)
  /// - Includes fees recorded as expenses
  /// - Refunds linked to a category reduce net expense on the refund date
  static Map<String, int> computeNetExpensesByCategory({
    required List<TransactionModel> transactions,
    required DateTime startLocal,
    required DateTime endLocalInclusive,
    required String currencyCode,
  }) {
    final start = DateTime(startLocal.year, startLocal.month, startLocal.day);
    final end = DateTime(endLocalInclusive.year, endLocalInclusive.month, endLocalInclusive.day);
    final Map<String, int> totals = {};

    for (final tx in transactions) {
      if (tx.isDeleted) continue;
      final d = DateTime(tx.localDate.year, tx.localDate.month, tx.localDate.day);
      if (d.isBefore(start) || d.isAfter(end)) continue;

      if (tx.kind == TransactionKind.expense || tx.kind == TransactionKind.fee) {
        final catKey = tx.categoryId ?? 'uncategorized';
        for (final leg in tx.legs) {
          if (leg.currencyCode == currencyCode && leg.direction == LegDirection.debit) {
            totals[catKey] = (totals[catKey] ?? 0) + leg.amountMinor;
          }
        }
      } else if (tx.kind == TransactionKind.transfer) {
        // Transfer principal is NEVER an expense, ONLY explicit fee legs count as expense!
        for (final leg in tx.legs) {
          if (leg.isFee && leg.currencyCode == currencyCode && leg.direction == LegDirection.debit) {
            totals['fees'] = (totals['fees'] ?? 0) + leg.amountMinor;
          }
        }
      } else if (tx.kind == TransactionKind.refund) {
        final catKey = tx.categoryId ?? 'uncategorized';
        for (final leg in tx.legs) {
          if (leg.currencyCode == currencyCode && leg.direction == LegDirection.credit) {
            totals[catKey] = (totals[catKey] ?? 0) - leg.amountMinor;
          }
        }
      }
    }
    return totals;
  }

  /// Computes total posted income in a date range & currency (excludes opening balances & transfers).
  static int computeIncomeMinor({
    required List<TransactionModel> transactions,
    required DateTime startLocal,
    required DateTime endLocalInclusive,
    required String currencyCode,
  }) {
    final start = DateTime(startLocal.year, startLocal.month, startLocal.day);
    final end = DateTime(endLocalInclusive.year, endLocalInclusive.month, endLocalInclusive.day);
    int total = 0;
    for (final tx in transactions) {
      if (tx.isDeleted || tx.kind != TransactionKind.income) continue;
      final d = DateTime(tx.localDate.year, tx.localDate.month, tx.localDate.day);
      if (d.isBefore(start) || d.isAfter(end)) continue;
      for (final leg in tx.legs) {
        if (leg.currencyCode == currencyCode && leg.direction == LegDirection.credit) {
          total += leg.amountMinor;
        }
      }
    }
    return total;
  }

  /// Core "شكد باقي لحد الراتب؟" calculation.
  /// Strictly follows section 3 of Antigravity-Budget-IQ.md using pure integer arithmetic.
  static DailyBudgetBreakdown computeDailyBudget({
    required DateTime todayLocal,
    required int? salaryDay,
    required String currencyCode,
    required List<AccountModel> accounts,
    required List<CategoryModel> categories,
    required List<TransactionModel> transactions,
    required List<ObligationModel> obligations,
    required List<SavingsGoalModel> savingsGoals,
    int? discretionaryCapMinor,
    int displayRoundingUnit = 1,
  }) {
    final cycle = resolveCycle(todayLocal, salaryDay);
    final remainingDays = cycle.remainingDaysFrom(todayLocal);

    // 1. Sum selected liquid accounts in the chosen currency ONLY (never mix currencies!)
    final selectedLiquidIds = <String>{};
    int liquidCashMinor = 0;
    for (final acc in accounts) {
      if (acc.deletedAt != null || !acc.isActive) continue;
      if (acc.currencyCode != currencyCode) continue;
      if (!acc.isLiquid || !acc.includeInDailyCalc) continue;
      selectedLiquidIds.add(acc.id);
      liquidCashMinor += computeAccountBalanceMinor(acc, transactions);
    }

    // 2. Remaining obligations due BEFORE next salary date in same currency
    int remainingObligationsMinor = 0;
    final nextSalary = DateTime(
      cycle.nextSalaryDateLocal.year,
      cycle.nextSalaryDateLocal.month,
      cycle.nextSalaryDateLocal.day,
    );
    for (final ob in obligations) {
      if (ob.currencyCode != currencyCode || ob.isSkipped) continue;
      final due = DateTime(ob.dueDateLocal.year, ob.dueDateLocal.month, ob.dueDateLocal.day);
      if (due.isBefore(nextSalary)) {
        remainingObligationsMinor += ob.remainingMinor;
      }
    }

    // 3. Reserved savings INSIDE those selected liquid accounts ONLY
    // (Do NOT deduct money already transferred into an excluded savings account!)
    int reservedSavingsMinor = 0;
    for (final goal in savingsGoals) {
      if (goal.currencyCode != currencyCode) continue;
      if (!goal.isReservedInLiquid) continue;
      if (goal.linkedAccountId == null || selectedLiquidIds.contains(goal.linkedAccountId)) {
        reservedSavingsMinor += goal.currentMinor;
      }
    }

    // 4. Available cash
    final availableCashMinor =
        liquidCashMinor - remainingObligationsMinor - reservedSavingsMinor;

    // 5. Net discretionary expenses (separates reserved bills/obligations from discretionary cap)
    final discretionaryCategoryIds = {
      for (final c in categories)
        if (!c.isIncome && c.isDiscretionary) c.id,
    };
    final start = DateTime(cycle.startLocal.year, cycle.startLocal.month, cycle.startLocal.day);
    final end = DateTime(cycle.endLocalInclusive.year, cycle.endLocalInclusive.month, cycle.endLocalInclusive.day);
    int netDiscretionarySpentMinor = 0;
    for (final tx in transactions) {
      if (tx.isDeleted) continue;
      // Exclude payments linked to reserved obligations from discretionary cap!
      if (tx.obligationId != null) continue;
      final d = DateTime(tx.localDate.year, tx.localDate.month, tx.localDate.day);
      if (d.isBefore(start) || d.isAfter(end)) continue;
      final isDiscCat = tx.categoryId == null || discretionaryCategoryIds.contains(tx.categoryId);
      if (!isDiscCat) continue;

      if (tx.kind == TransactionKind.expense || tx.kind == TransactionKind.fee) {
        for (final leg in tx.legs) {
          if (leg.currencyCode == currencyCode && leg.direction == LegDirection.debit) {
            netDiscretionarySpentMinor += leg.amountMinor;
          }
        }
      } else if (tx.kind == TransactionKind.refund) {
        for (final leg in tx.legs) {
          if (leg.currencyCode == currencyCode && leg.direction == LegDirection.credit) {
            netDiscretionarySpentMinor -= leg.amountMinor;
          }
        }
      }
    }

    // 6. Remaining discretionary cap & daily basis
    final int? remainingDiscretionaryCapMinor = discretionaryCapMinor != null
        ? discretionaryCapMinor - netDiscretionarySpentMinor
        : null;

    int dailyBasisMinor = availableCashMinor;
    bool cappedByDiscretionary = false;
    if (remainingDiscretionaryCapMinor != null &&
        remainingDiscretionaryCapMinor < availableCashMinor) {
      dailyBasisMinor = remainingDiscretionaryCapMinor;
      cappedByDiscretionary = true;
    }

    // 7. Floor-divide by remaining days & round down to display unit; if deficit -> 0
    int suggestedDailyMinor = 0;
    int deficitMinor = 0;
    if (dailyBasisMinor < 0) {
      deficitMinor = -dailyBasisMinor;
      suggestedDailyMinor = 0;
    } else {
      final rawDaily = dailyBasisMinor ~/ remainingDays;
      final unit = displayRoundingUnit > 0 ? displayRoundingUnit : 1;
      suggestedDailyMinor = (rawDaily ~/ unit) * unit;
    }

    return DailyBudgetBreakdown(
      currencyCode: currencyCode,
      liquidCashMinor: liquidCashMinor,
      remainingObligationsMinor: remainingObligationsMinor,
      reservedSavingsMinor: reservedSavingsMinor,
      availableCashMinor: availableCashMinor,
      discretionaryCapMinor: discretionaryCapMinor,
      netDiscretionarySpentMinor: netDiscretionarySpentMinor,
      remainingDiscretionaryCapMinor: remainingDiscretionaryCapMinor,
      dailyBasisMinor: dailyBasisMinor,
      remainingDays: remainingDays,
      suggestedDailyMinor: suggestedDailyMinor,
      deficitMinor: deficitMinor,
      cappedByDiscretionaryLimit: cappedByDiscretionary,
      cycle: cycle,
    );
  }
}
