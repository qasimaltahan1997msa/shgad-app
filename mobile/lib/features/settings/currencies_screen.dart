import 'package:flutter/material.dart';
import '../../core/accounting/currencies.dart';
import '../../core/accounting/money.dart';
import '../../core/l10n/strings.dart';
import '../../data/baqi_store.dart';

class CurrenciesRatesScreen extends StatefulWidget {
  final BaqiStore store;
  const CurrenciesRatesScreen({super.key, required this.store});

  @override
  State<CurrenciesRatesScreen> createState() => _CurrenciesRatesScreenState();
}

class _CurrenciesRatesScreenState extends State<CurrenciesRatesScreen> {
  final _amountCtrl = TextEditingController(text: '100');
  final _iqdMarketCtrl = TextEditingController();
  final _salaryCtrl = TextEditingController(text: '1000000');
  String _fromCode = 'USD';
  String _toCode = 'IQD';
  String _search = '';
  bool _refreshing = false;

  @override
  void initState() {
    super.initState();
    _toCode = widget.store.activeCurrency;
    _iqdMarketCtrl.text = widget.store.usdToIqdRate.toString();
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _iqdMarketCtrl.dispose();
    _salaryCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    final s = AppStrings(store.isArabic);
    final sourceMinor = Money.parseToMinor(_amountCtrl.text, _fromCode) ?? 0;
    final convertedMinor = ShgadCurrencies.convertMinor(
      sourceMinor: sourceMinor,
      fromCode: _fromCode,
      toCode: _toCode,
      ratesMicros: store.exchangeRatesMicros,
      customOverridesMicros: store.customRateOverridesMicros,
    );

    final salaryMinor = Money.parseToMinor(_salaryCtrl.text, store.activeCurrency) ?? 0;
    final essentials = (salaryMinor * 50) ~/ 100;
    final lifestyle = (salaryMinor * 30) ~/ 100;
    final savings = salaryMinor - essentials - lifestyle;

    final filtered = ShgadCurrencies.all.where((c) {
      final q = _search.trim().toLowerCase();
      if (q.isEmpty) return true;
      return c.code.toLowerCase().contains(q) ||
          c.nameAr.contains(q) ||
          c.nameEn.toLowerCase().contains(q);
    }).toList();

    return Directionality(
      textDirection: store.isArabic ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(
          title: Text(s.t('العملات وأسعار الصرف والمحوّل', 'Currencies & Exchange Rates')),
          actions: [
            IconButton(
              tooltip: s.t('تحديث الأسعار الحية', 'Refresh Live Rates'),
              onPressed: _refreshing
                  ? null
                  : () async {
                      final messenger = ScaffoldMessenger.of(context);
                      setState(() => _refreshing = true);
                      final ok = await store.refreshLiveExchangeRates();
                      if (!mounted) return;
                      setState(() => _refreshing = false);
                      messenger.showSnackBar(
                        SnackBar(
                          content: Text(
                            ok
                                ? s.t('تم تحديث أسعار الصرف من المصدر المعتمد بنجاح ✓',
                                    'Live exchange rates updated ✓')
                                : s.t('تعذّر الاتصال، تم الإبقاء على الأسعار المحفوظة محلياً.',
                                    'Offline — kept local saved rates.'),
                          ),
                        ),
                      );
                    },
              icon: _refreshing
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : const Icon(Icons.sync),
            ),
          ],
        ),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Base Currency + Iraqi Market Override Card
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.t('العملة الأساسية وسعر السوق العراقي', 'Base Currency & Custom Rate'),
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${s.t("المصدر", "Source")}: ${store.ratesSourceLabel}',
                      style: const TextStyle(fontSize: 12.5, color: Colors.grey),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: store.activeCurrency,
                      decoration: InputDecoration(
                        labelText: s.t('العملة الأساسية للتطبيق', 'App Base Currency'),
                      ),
                      items: ShgadCurrencies.all
                          .map((c) => DropdownMenuItem(
                                value: c.code,
                                child: Text('${c.flag} ${c.code} — ${store.isArabic ? c.nameAr : c.nameEn}'),
                              ))
                          .toList(),
                      onChanged: (v) {
                        if (v != null) {
                          store.setActiveCurrency(v);
                          setState(() => _toCode = v);
                        }
                      },
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _iqdMarketCtrl,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                              labelText: s.t('سعر الدولار المخصّص (د.ع / 1\$)', 'Custom USD→IQD Rate'),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        ElevatedButton(
                          onPressed: () {
                            final parsed = int.tryParse(_iqdMarketCtrl.text.trim());
                            if (parsed != null && parsed >= 500 && parsed <= 10000) {
                              store.setCustomRateMicros('IQD', parsed * ShgadCurrencies.scale);
                              setState(() {});
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text(s.t('تم تثبيت سعر الصرف المخصّص ✓', 'Custom rate saved ✓'))),
                              );
                            }
                          },
                          child: Text(s.t('تثبيت', 'Save')),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),

            // Live Converter Card
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.t('محوّل العملات الفوري (30+ عملة)', 'Instant Currency Converter'),
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _amountCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(labelText: s.t('المبلغ', 'Amount')),
                      onChanged: (_) => setState(() {}),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _fromCode,
                            decoration: InputDecoration(labelText: s.t('من', 'From')),
                            items: ShgadCurrencies.all
                                .map((c) => DropdownMenuItem(value: c.code, child: Text('${c.flag} ${c.code}')))
                                .toList(),
                            onChanged: (v) => setState(() => _fromCode = v ?? 'USD'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: _toCode,
                            decoration: InputDecoration(labelText: s.t('إلى', 'To')),
                            items: ShgadCurrencies.all
                                .map((c) => DropdownMenuItem(value: c.code, child: Text('${c.flag} ${c.code}')))
                                .toList(),
                            onChanged: (v) => setState(() => _toCode = v ?? 'IQD'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Column(
                        children: [
                          Text(s.t('القيمة المحوّلة', 'Converted Result'), style: const TextStyle(fontSize: 12.5)),
                          const SizedBox(height: 4),
                          Text(
                            Money.format(convertedMinor, _toCode),
                            style: TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.w800,
                              color: Theme.of(context).colorScheme.primary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),

            // Smart 50/30/20 Salary Splitter
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      s.t('حاسبة تقسيم الراتب الذكي (50 / 30 / 20)', 'Smart 50/30/20 Salary Splitter'),
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _salaryCtrl,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: s.t('راتبك الشهري (${store.activeCurrency})', 'Monthly Salary (${store.activeCurrency})'),
                      ),
                      onChanged: (_) => setState(() {}),
                    ),
                    const SizedBox(height: 12),
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(s.t('50% التزامات وفواتير أساسية (إيجار، مولدة، مسواك)', '50% Essentials & Bills')),
                      trailing: Text(Money.format(essentials, store.activeCurrency),
                          style: const TextStyle(fontWeight: FontWeight.w800)),
                    ),
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(s.t('30% مصروف يومي وترفيه ونقل', '30% Daily Lifestyle')),
                      trailing: Text(Money.format(lifestyle, store.activeCurrency),
                          style: const TextStyle(fontWeight: FontWeight.w800)),
                    ),
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(s.t('20% ادخار وصندوق طوارئ وسداد ديون', '20% Savings & Emergency')),
                      trailing: Text(Money.format(savings, store.activeCurrency),
                          style: TextStyle(
                              fontWeight: FontWeight.w800, color: Theme.of(context).colorScheme.primary)),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),

            // All 30 Currencies List
            TextField(
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search),
                hintText: s.t('ابحث في جميع العملات (30+ عملة)...', 'Search 30+ currencies...'),
              ),
              onChanged: (v) => setState(() => _search = v),
            ),
            const SizedBox(height: 10),
            Card(
              child: Column(
                children: filtered.map((c) {
                  final unitMinor = ShgadCurrencies.pow10(c.decimals);
                  final inBase = ShgadCurrencies.convertMinor(
                    sourceMinor: unitMinor,
                    fromCode: c.code,
                    toCode: store.activeCurrency,
                    ratesMicros: store.exchangeRatesMicros,
                    customOverridesMicros: store.customRateOverridesMicros,
                  );
                  return ListTile(
                    leading: Text(c.flag, style: const TextStyle(fontSize: 22)),
                    title: Text('${store.isArabic ? c.nameAr : c.nameEn} (${c.code})'),
                    subtitle: Text('1 ${c.code} ≈ ${Money.format(inBase, store.activeCurrency)}'),
                    trailing: TextButton(
                      onPressed: () {
                        final ctrl = TextEditingController(
                          text: ((store.customRateOverridesMicros[c.code] ??
                                      store.exchangeRatesMicros[c.code] ??
                                      c.defaultRatePerUsdMicros) /
                                  ShgadCurrencies.scale)
                              .toStringAsFixed(2),
                        );
                        showDialog(
                          context: context,
                          builder: (ctx) => AlertDialog(
                            title: Text('${s.t("سعر صرف مخصّص", "Custom Rate")} (${c.code})'),
                            content: TextField(
                              controller: ctrl,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              decoration: InputDecoration(
                                labelText: s.t('القيمة لكل 1 دولار أمريكي', 'Rate per 1 USD'),
                              ),
                            ),
                            actions: [
                              TextButton(
                                onPressed: () {
                                  store.setCustomRateMicros(c.code, null);
                                  Navigator.pop(ctx);
                                  setState(() {});
                                },
                                child: Text(s.t('إعادة للافتراضي', 'Reset')),
                              ),
                              ElevatedButton(
                                onPressed: () {
                                  final v = double.tryParse(ctrl.text.trim());
                                  if (v != null && v > 0) {
                                    store.setCustomRateMicros(c.code, (v * ShgadCurrencies.scale).round());
                                  }
                                  Navigator.pop(ctx);
                                  setState(() {});
                                },
                                child: Text(s.t('حفظ', 'Save')),
                              ),
                            ],
                          ),
                        );
                      },
                      child: Text(s.t('تعديل', 'Edit')),
                    ),
                  );
                }).toList(),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
