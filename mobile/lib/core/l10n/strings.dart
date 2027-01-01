class AppStrings {
  final bool isArabic;
  const AppStrings(this.isArabic);

  String t(String ar, String en) => isArabic ? ar : en;

  String get appTitle => t('شكد — مصاريفي وميزانيتي', 'Shgad — My Expenses & Budget');
  String get homeTab => t('الرئيسية', 'Home');
  String get transactionsTab => t('الحركات', 'Transactions');
  String get budgetTab => t('الميزانية', 'Budget');
  String get reportsTab => t('التقارير', 'Reports');
  String get remainingQuestion => t('شكد باقي لحد الراتب؟', 'How much is left until payday?');
  String get dailySuggested => t('المبلغ المقترح لليوم', 'Suggested daily amount');
  String get daysRemaining => t('أيام متبقية', 'days left');
  String get estimateDisclaimer => t(
        'هذا الرقم تقدير يومي قابل للتعديل حسب أولوياتك ولا يشمل الراتب القادم.',
        'This is an adjustable daily estimate and excludes expected future salary.',
      );
  String get calendarMonthNote => t(
        'لم تضبط يوم الراتب بعد — يتم الحساب حالياً على أساس الشهر التقويمي.',
        'Salary day not set — calculating based on the calendar month.',
      );
}
