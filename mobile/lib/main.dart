import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:local_auth/local_auth.dart';
import 'core/config/app_config.dart';
import 'core/l10n/strings.dart';
import 'core/theme/app_theme.dart';
import 'data/baqi_store.dart';
import 'features/budget/budget_tab.dart';
import 'features/home/home_tab.dart';
import 'features/onboarding/onboarding_screen.dart';
import 'features/quick_entry/quick_entry_sheet.dart';
import 'features/reports/reports_tab.dart';
import 'features/settings/currencies_screen.dart';
import 'features/settings/settings_screen.dart';
import 'features/transactions/transactions_tab.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final store = BaqiStore();
  await store.load();
  runApp(BaqiApp(store: store));
}

class BaqiApp extends StatelessWidget {
  final BaqiStore store;
  const BaqiApp({super.key, required this.store});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: store,
      builder: (ctx, _) {
        final effectiveThemeId = store.themeId;
        return MaterialApp(
          debugShowCheckedModeBanner: false,
          title: store.isArabic ? AppConfig.appNameAr : AppConfig.appNameEn,
          theme: AppTheme.forId(effectiveThemeId),
          darkTheme: AppTheme.dark(),
          themeMode: effectiveThemeId == 'dark' ? ThemeMode.dark : ThemeMode.light,
          locale: store.isArabic ? const Locale('ar') : const Locale('en'),
          supportedLocales: const [Locale('ar'), Locale('en')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: !store.initialized
              ? const Scaffold(body: Center(child: CircularProgressIndicator()))
              : (!store.onboardingCompleted
                  ? OnboardingScreen(store: store)
                  : (!store.isUnlocked
                      ? _LockScreen(store: store)
                      : BaqiShell(store: store))),
        );
      },
    );
  }
}

class _LockScreen extends StatelessWidget {
  final BaqiStore store;
  const _LockScreen({required this.store});

  Future<void> _unlock(BuildContext context) async {
    try {
      final auth = LocalAuthentication();
      final canCheck = await auth.canCheckBiometrics || await auth.isDeviceSupported();
      if (!canCheck) {
        store.unlockApp();
        return;
      }
      final ok = await auth.authenticate(
        localizedReason: store.isArabic ? 'افتح تطبيق شكد' : 'Unlock Shgad',
      );
      if (ok) store.unlockApp();
    } catch (_) {
      store.unlockApp();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BaqiColors.navy,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SvgPicture.asset('assets/images/baqi-logo.svg', width: 96, height: 96),
            const SizedBox(height: 16),
            Text(
              store.isArabic ? 'شكد مقفل لحماية خصوصيتك' : 'Shgad is locked',
              style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: () => _unlock(context),
              icon: const Icon(Icons.fingerprint),
              label: Text(store.isArabic ? 'فتح القفل' : 'Unlock'),
            ),
          ],
        ),
      ),
    );
  }
}

class BaqiShell extends StatefulWidget {
  final BaqiStore store;
  const BaqiShell({super.key, required this.store});

  @override
  State<BaqiShell> createState() => _BaqiShellState();
}

class _BaqiShellState extends State<BaqiShell> {
  int _index = 0;
  String? _reportDrillCategory;

  void _openQuickEntry() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (_) => QuickEntrySheet(store: widget.store),
    );
  }

  void _openFloatingSupportSheet(AppStrings s) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (ctx) => Directionality(
        textDirection: widget.store.isArabic ? TextDirection.rtl : TextDirection.ltr,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.support_agent, size: 26),
                  const SizedBox(width: 10),
                  Text(
                    s.t('الدعم والمساعدة السريعة — شكد', 'Shgad Quick Support'),
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.currency_exchange),
                title: Text(s.t('العملات وأسعار الصرف (30+ عملة)', '30+ Currencies & Rates')),
                subtitle: Text(s.t('تحديث تلقائي + سعر السوق العراقي المخصّص + تقسيم الراتب',
                    'Live rates + custom Iraqi market rate + salary splitter')),
                onTap: () {
                  Navigator.pop(ctx);
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => CurrenciesRatesScreen(store: widget.store)),
                  );
                },
              ),
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.palette_outlined),
                title: Text(s.t('تغيير الثيم (5 ثيمات فاخرة)', 'Switch Theme (5 Themes)')),
                subtitle: Text(s.t('بترولي، ليلي فحمي، زمردي ذهبي، رملي، أرجواني',
                    'Petrol, OLED Dark, Emerald Gold, Sand, Royal')),
                onTap: () {
                  Navigator.pop(ctx);
                  Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => SettingsScreen(store: widget.store)),
                  );
                },
              ),
              const Divider(),
              Text(
                s.t(
                  'تعمل جميع بياناتك محلياً بتشفير SQLCipher بدون إنترنت. للتواصل مع الدعم الفني: ${AppConfig.supportEmail}',
                  'All data is encrypted locally offline with SQLCipher. Technical support: ${AppConfig.supportEmail}',
                ),
                style: const TextStyle(fontSize: 12.5, color: Colors.grey),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    final s = AppStrings(store.isArabic);
    final primary = Theme.of(context).colorScheme.primary;

    final pages = [
      HomeTab(
        store: store,
        onOpenAllTransactions: () => setState(() => _index = 1),
      ),
      TransactionsTab(store: store, initialCategoryFilter: _reportDrillCategory),
      BudgetTab(store: store),
      ReportsTab(
        store: store,
        onInspectCategory: (catId) {
          setState(() {
            _reportDrillCategory = catId;
            _index = 1;
          });
        },
      ),
    ];

    return Directionality(
      textDirection: store.isArabic ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(
          title: Row(
            children: [
              SvgPicture.asset('assets/images/baqi-logo.svg', width: 32, height: 32),
              const SizedBox(width: 10),
              Text(
                store.isArabic ? AppConfig.appNameAr : AppConfig.appNameEn,
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ],
          ),
          actions: [
            IconButton(
              tooltip: s.t('العملات وأسعار الصرف', 'Currencies & Rates'),
              icon: const Icon(Icons.currency_exchange),
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => CurrenciesRatesScreen(store: store)),
                );
              },
            ),
            IconButton(
              tooltip: s.t('الدعم السريع', 'Quick Support'),
              icon: const Icon(Icons.support_agent),
              onPressed: () => _openFloatingSupportSheet(s),
            ),
            IconButton(
              tooltip: s.t('الحساب والإعدادات', 'Account & Settings'),
              icon: CircleAvatar(
                radius: 15,
                backgroundColor: BaqiColors.petrolBright,
                child: Icon(
                  store.userEmail != null ? Icons.person : Icons.person_outline,
                  color: BaqiColors.navy,
                  size: 19,
                ),
              ),
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => SettingsScreen(store: store)),
                );
              },
            ),
            const SizedBox(width: 6),
          ],
        ),
        body: pages[_index],
        floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked,
        floatingActionButton: FloatingActionButton(
          key: const Key('center_add_fab'),
          backgroundColor: primary,
          foregroundColor: Colors.white,
          tooltip: s.t('إضافة حركة سريعة', 'Quick Add Transaction'),
          onPressed: _openQuickEntry,
          child: const Icon(Icons.add, size: 30),
        ),
        bottomNavigationBar: BottomAppBar(
          shape: const CircularNotchedRectangle(),
          notchMargin: 8,
          child: SizedBox(
            height: 60,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _navItem(0, Icons.home_outlined, Icons.home, s.homeTab, primary),
                _navItem(1, Icons.receipt_long_outlined, Icons.receipt_long, s.transactionsTab, primary),
                const SizedBox(width: 48),
                _navItem(2, Icons.pie_chart_outline, Icons.pie_chart, s.budgetTab, primary),
                _navItem(3, Icons.insights_outlined, Icons.insights, s.reportsTab, primary),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _navItem(int idx, IconData icon, IconData activeIcon, String label, Color primary) {
    final active = _index == idx;
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () => setState(() => _index = idx),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 56, minHeight: 48),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(active ? activeIcon : icon,
                color: active ? primary : BaqiColors.textMutedLight),
            Text(
              label,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: active ? FontWeight.w800 : FontWeight.w500,
                color: active ? primary : BaqiColors.textMutedLight,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
