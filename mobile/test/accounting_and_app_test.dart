import 'package:flutter_test/flutter_test.dart';
import 'package:baqi_mobile/core/accounting/accounting_engine.dart';
import 'package:baqi_mobile/core/accounting/money.dart';
import 'package:baqi_mobile/core/config/app_config.dart';
import 'package:baqi_mobile/core/export/export_service.dart';
import 'package:baqi_mobile/data/baqi_store.dart';
import 'package:baqi_mobile/data/local_db.dart';
import 'package:baqi_mobile/main.dart';

void main() {
  group('1. Integer Money Parsing & Formatting (No Floats)', () {
    test('parses Arabic-Indic, Persian, and Western digits with local separators', () {
      expect(Money.parseToMinor('١٬٢٥٠٬٠٠٠ د.ع', 'IQD'), 1250000);
      expect(Money.parseToMinor('900,000', 'IQD'), 900000);
      expect(Money.parseToMinor('۱۲۳', 'IQD'), 123);
      expect(Money.parseToMinor('12.50', 'USD'), 1250);
      expect(Money.format(1250000, 'IQD', useArabicIndic: true), '١٬٢٥٠٬٠٠٠ د.ع');
      expect(Money.format(1250000, 'IQD', useArabicIndic: false), '1,250,000 د.ع');
      expect(Money.format(1250, 'USD'), '\$12.50');
    });

    test('converts currencies strictly via integer rational rate', () {
      // 100 USD ($100.00 = 10000 cents) at 1,500 IQD/USD -> 150,000 IQD
      expect(
        Money.convertMinor(sourceMinor: 10000, rateNumerator: 1500, rateDenominator: 100),
        150000,
      );
    });
  });

  group('2. Mandatory Spec Accounting Verification Cases', () {
    test('900,000 balance - 250,000 bills - 150,000 savings / 10 days => 500,000 & 50,000/day; paying 100,000 bill keeps 50,000/day; discretionary cap 320,000 => 32,000/day', () {
      // Today = 2026-03-15, salaryDay = 25 => nextSalaryDate = 2026-03-25 => remainingDays = 10!
      final today = DateTime(2026, 3, 15);
      final cash = const AccountModel(
        id: 'acc1',
        name: 'النقدي',
        type: AccountType.cash,
        currencyCode: 'IQD',
        openingBalanceMinor: 900000,
        isLiquid: true,
        includeInDailyCalc: true,
      );
      final excludedSavings = const AccountModel(
        id: 'acc_excl',
        name: 'ادخار مستبعد',
        type: AccountType.savings,
        currencyCode: 'IQD',
        openingBalanceMinor: 400000,
        isLiquid: false,
        includeInDailyCalc: false,
      );
      final categories = const [
        CategoryModel(id: 'cat_bill', nameAr: 'فواتير', nameEn: 'Bills', isDiscretionary: false),
        CategoryModel(id: 'cat_groc', nameAr: 'بقالة', nameEn: 'Groceries', isDiscretionary: true),
      ];
      final obligations = [
        ObligationModel(
          id: 'ob1',
          title: 'فواتير الشهر',
          categoryId: 'cat_bill',
          amountMinor: 250000,
          paidMinor: 0,
          currencyCode: 'IQD',
          dueDateLocal: DateTime(2026, 3, 20),
          cycleKey: '2026-02',
        ),
      ];
      final goals = [
        const SavingsGoalModel(
          id: 'g1',
          name: 'طوارئ داخل السائل',
          targetMinor: 500000,
          currentMinor: 150000,
          currencyCode: 'IQD',
          linkedAccountId: 'acc1',
          isReservedInLiquid: true,
        ),
        // Must NOT be deducted because it lives inside an excluded account!
        const SavingsGoalModel(
          id: 'g2',
          name: 'مدخر بحساب مستبعد',
          targetMinor: 500000,
          currentMinor: 400000,
          currencyCode: 'IQD',
          linkedAccountId: 'acc_excl',
          isReservedInLiquid: true,
        ),
      ];

      // Case A: Initial state
      final resA = AccountingEngine.computeDailyBudget(
        todayLocal: today,
        salaryDay: 25,
        currencyCode: 'IQD',
        accounts: [cash, excludedSavings],
        categories: categories,
        transactions: const [],
        obligations: obligations,
        savingsGoals: goals,
      );
      expect(resA.remainingDays, 10);
      expect(resA.liquidCashMinor, 900000);
      expect(resA.remainingObligationsMinor, 250000);
      expect(resA.reservedSavingsMinor, 150000);
      expect(resA.availableCashMinor, 500000);
      expect(resA.suggestedDailyMinor, 50000);

      // Case B: Pay 100,000 of the 250,000 bills -> balance becomes 800,000, remaining bills 150,000 -> daily stays 50,000!
      final paidBillTx = TransactionModel(
        id: 'tx_bill',
        idempotencyKey: 'k1',
        kind: TransactionKind.expense,
        occurredAtUtc: DateTime.utc(2026, 3, 15),
        localDate: today,
        categoryId: 'cat_bill',
        obligationId: 'ob1',
        legs: const [
          TransactionLegModel(
            accountId: 'acc1',
            amountMinor: 100000,
            currencyCode: 'IQD',
            direction: LegDirection.debit,
          ),
        ],
      );
      final obligationsAfter = [obligations.first.copyWith(paidMinor: 100000)];
      final resB = AccountingEngine.computeDailyBudget(
        todayLocal: today,
        salaryDay: 25,
        currencyCode: 'IQD',
        accounts: [cash, excludedSavings],
        categories: categories,
        transactions: [paidBillTx],
        obligations: obligationsAfter,
        savingsGoals: goals,
      );
      expect(resB.liquidCashMinor, 800000);
      expect(resB.remainingObligationsMinor, 150000);
      expect(resB.availableCashMinor, 500000);
      expect(resB.suggestedDailyMinor, 50000);

      // Case C: With remaining discretionary cap 320,000 -> daily becomes 32,000!
      final resC = AccountingEngine.computeDailyBudget(
        todayLocal: today,
        salaryDay: 25,
        currencyCode: 'IQD',
        accounts: [cash, excludedSavings],
        categories: categories,
        transactions: [paidBillTx],
        obligations: obligationsAfter,
        savingsGoals: goals,
        discretionaryCapMinor: 320000,
      );
      expect(resC.remainingDiscretionaryCapMinor, 320000);
      expect(resC.suggestedDailyMinor, 32000);
      expect(resC.cappedByDiscretionaryLimit, isTrue);
    });

    test('handles salary day 31 across short months & leap February 2028, then returns to 31', () {
      // Leap year 2028: Feb has 29 days!
      final jan31 = AccountingEngine.resolveCycle(DateTime(2028, 2, 10), 31);
      expect(jan31.startLocal, DateTime(2028, 1, 31));
      expect(jan31.nextSalaryDateLocal, DateTime(2028, 2, 29));

      // After Feb 29, 2028 -> next salary returns to March 31!
      final feb29 = AccountingEngine.resolveCycle(DateTime(2028, 3, 5), 31);
      expect(feb29.startLocal, DateTime(2028, 2, 29));
      expect(feb29.nextSalaryDateLocal, DateTime(2028, 3, 31));

      // Non-leap 2026: Feb has 28 days
      final nonLeap = AccountingEngine.resolveCycle(DateTime(2026, 2, 10), 31);
      expect(nonLeap.nextSalaryDateLocal, DateTime(2026, 2, 28));
    });

    test('transfers do not count as income/expense, fees do, and refunds reduce net category expense', () {
      final today = DateTime(2026, 5, 10);
      final txs = [
        TransactionModel(
          id: 't_tr',
          idempotencyKey: 'k_tr',
          kind: TransactionKind.transfer,
          occurredAtUtc: today.toUtc(),
          localDate: today,
          legs: const [
            TransactionLegModel(accountId: 'a1', amountMinor: 200000, currencyCode: 'IQD', direction: LegDirection.debit),
            TransactionLegModel(accountId: 'a2', amountMinor: 200000, currencyCode: 'IQD', direction: LegDirection.credit),
            TransactionLegModel(accountId: 'a1', amountMinor: 1000, currencyCode: 'IQD', direction: LegDirection.debit, isFee: true),
          ],
        ),
        TransactionModel(
          id: 't_exp',
          idempotencyKey: 'k_exp',
          kind: TransactionKind.expense,
          occurredAtUtc: today.toUtc(),
          localDate: today,
          categoryId: 'cat_groc',
          legs: const [
            TransactionLegModel(accountId: 'a1', amountMinor: 50000, currencyCode: 'IQD', direction: LegDirection.debit),
          ],
        ),
        TransactionModel(
          id: 't_ref',
          idempotencyKey: 'k_ref',
          kind: TransactionKind.refund,
          occurredAtUtc: today.toUtc(),
          localDate: today,
          categoryId: 'cat_groc',
          parentTransactionId: 't_exp',
          legs: const [
            TransactionLegModel(accountId: 'a1', amountMinor: 15000, currencyCode: 'IQD', direction: LegDirection.credit),
          ],
        ),
      ];
      final netExp = AccountingEngine.computeNetExpensesByCategory(
        transactions: txs,
        startLocal: DateTime(2026, 5, 1),
        endLocalInclusive: DateTime(2026, 5, 31),
        currencyCode: 'IQD',
      );
      expect(netExp['cat_groc'], 35000); // 50,000 - 15,000 refund
      expect(netExp['fees'], 1000); // transfer fee only, NOT 200,000 principal!
      expect(
        AccountingEngine.computeIncomeMinor(
          transactions: txs,
          startLocal: DateTime(2026, 5, 1),
          endLocalInclusive: DateTime(2026, 5, 31),
          currencyCode: 'IQD',
        ),
        0,
      );
    });

    test('CSV export neutralizes Excel formula injection & preserves Arabic UTF-8 BOM', () {
      expect(ExportService.escapeCsvCell('=1+1'), "'=1+1");
      expect(ExportService.escapeCsvCell('+CMD'), "'+CMD");
      expect(ExportService.escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
      final csv = ExportService.buildTransactionsCsv(
        transactions: [
          TransactionModel(
            id: '1',
            idempotencyKey: '1',
            kind: TransactionKind.expense,
            occurredAtUtc: DateTime.utc(2026, 5, 1),
            localDate: DateTime(2026, 5, 1),
            note: '=HYPERLINK("bad")',
            legs: const [
              TransactionLegModel(accountId: 'a1', amountMinor: 25000, currencyCode: 'IQD', direction: LegDirection.debit),
            ],
          ),
        ],
        accountsById: const {},
        categoriesById: const {},
        isArabic: true,
      );
      expect(csv.startsWith('\uFEFF'), isTrue);
      expect(csv.contains("'=HYPERLINK"), isTrue);
    });

    test('Default build channel is strictly play_consumption (zero external purchase links)', () {
      expect(AppConfig.isPlayConsumptionOnly, isTrue);
      expect(AppConfig.isPlayBillingChannel, isFalse);
    });
  });

  group('3. End-to-End Local Cycle Widget & Persistence Test (Salary -> Expense -> Reopen)', () {
    testWidgets('Completes onboarding, adds salary & expense, verifies updated remaining cash, undo delete & reopen persistence', (tester) async {
      final sharedMemDb = LocalEncryptedDb(inMemory: true);
      final store1 = BaqiStore(db: sharedMemDb);
      await store1.load();
      await store1.completeOnboarding(
        arabic: true,
        currency: 'IQD',
        salaryDayValue: 25,
        openingBalanceMinor: 500000,
      );

      // Add salary 1,000,000 IQD and expense 200,000 IQD -> expected balance 1,300,000 IQD
      final accId = store1.accounts.first.id;
      await store1.addSimpleTransaction(
        kind: TransactionKind.income,
        accountId: accId,
        amountMinor: 1000000,
        categoryId: 'cat_salary',
        note: 'راتب الشهر',
      );
      final exp = await store1.addSimpleTransaction(
        kind: TransactionKind.expense,
        accountId: accId,
        amountMinor: 200000,
        categoryId: 'cat_groc',
        note: 'مسواك',
      );
      expect(store1.currentDailyBreakdown.availableCashMinor, 1300000);

      // Delete and undo delete -> balance restores to 1,300,000
      await store1.softDeleteTransaction(exp.id);
      expect(store1.currentDailyBreakdown.availableCashMinor, 1500000);
      await store1.undoDeleteTransaction(exp.id);
      expect(store1.currentDailyBreakdown.availableCashMinor, 1300000);

      // Simulate reopening the app using a fresh BaqiStore backed by the same encrypted DB!
      final store2 = BaqiStore(db: sharedMemDb);
      await store2.load();
      expect(store2.onboardingCompleted, isTrue);
      expect(store2.currentDailyBreakdown.availableCashMinor, 1300000);

      await tester.pumpWidget(BaqiApp(store: store2));
      await tester.pumpAndSettle();
      expect(find.text('شكد باقي لحد الراتب؟'), findsOneWidget);
      expect(find.text('1,300,000 د.ع'), findsAtLeastNWidgets(1));

      // Verify zero external buy/checkout strings exist in play_consumption UI
      expect(find.textContaining('اشترك الآن'), findsNothing);
      expect(find.textContaining('كود خصم'), findsNothing);
    });
  });
}
