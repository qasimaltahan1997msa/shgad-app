import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../../core/accounting/money.dart';
import '../../core/theme/app_theme.dart';
import '../../data/baqi_store.dart';

class OnboardingScreen extends StatefulWidget {
  final BaqiStore store;
  const OnboardingScreen({super.key, required this.store});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  bool _isArabic = true;
  String _currency = 'IQD';
  int? _salaryDay = 25;
  bool _useCalendarMonth = false;
  bool _loadSampleData = false;
  final _balanceCtrl = TextEditingController(text: '900,000');

  @override
  void dispose() {
    _balanceCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit({bool skip = false}) async {
    final parsed = skip ? 0 : (Money.parseToMinor(_balanceCtrl.text, _currency) ?? 0);
    await widget.store.completeOnboarding(
      arabic: _isArabic,
      currency: _currency,
      salaryDayValue: skip || _useCalendarMonth ? null : _salaryDay,
      openingBalanceMinor: parsed < 0 ? 0 : parsed,
      loadSampleIraqiData: !skip && _loadSampleData,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: _isArabic ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        backgroundColor: BaqiColors.backgroundLight,
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    TextButton(
                      onPressed: () => setState(() => _isArabic = !_isArabic),
                      child: Text(_isArabic ? 'English' : 'العربية'),
                    ),
                    TextButton(
                      onPressed: () => _submit(skip: true),
                      child: Text(_isArabic ? 'تخطي الإعداد' : 'Skip setup'),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Center(
                  child: SvgPicture.asset(
                    'assets/images/baqi-logo.svg',
                    width: 88,
                    height: 88,
                    semanticsLabel: _isArabic ? 'شعار تطبيق شكد' : 'Shgad Logo',
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  _isArabic ? 'مرحباً بك في شكد' : 'Welcome to Shgad',
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w800,
                    color: BaqiColors.navy,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _isArabic
                      ? 'تجربة محلية كاملة بلا حساب وبلا إنترنت. بياناتك محفوظة ومشفّرة على هاتفك فقط.'
                      : 'Full offline guest mode with zero account required. Your encrypted ledger stays on your phone.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: BaqiColors.textMutedLight, fontSize: 15),
                ),
                const SizedBox(height: 24),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _isArabic ? '1. العملة الافتراضية' : '1. Default Currency',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                        ),
                        const SizedBox(height: 8),
                        SegmentedButton<String>(
                          segments: [
                            ButtonSegment(value: 'IQD', label: Text(_isArabic ? 'دينار عراقي (د.ع)' : 'Iraqi Dinar (IQD)')),
                            ButtonSegment(value: 'USD', label: Text(_isArabic ? 'دولار (\$)' : 'US Dollar (USD)')),
                          ],
                          selected: {_currency},
                          onSelectionChanged: (s) {
                            setState(() {
                              _currency = s.first;
                              _balanceCtrl.text = _currency == 'IQD' ? '900,000' : '500.00';
                            });
                          },
                        ),
                        const SizedBox(height: 16),
                        Text(
                          _isArabic ? '2. يوم استلام الراتب' : '2. Salary Day',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(_isArabic ? 'استخدم الشهر التقويمي بدلاً من يوم راتب' : 'Use calendar month instead'),
                          value: _useCalendarMonth,
                          onChanged: (v) => setState(() => _useCalendarMonth = v),
                        ),
                        if (!_useCalendarMonth)
                          Row(
                            children: [
                              Expanded(
                                child: Slider(
                                  value: (_salaryDay ?? 25).toDouble(),
                                  min: 1,
                                  max: 31,
                                  divisions: 30,
                                  label: '${_salaryDay ?? 25}',
                                  onChanged: (v) => setState(() => _salaryDay = v.round()),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                                decoration: BoxDecoration(
                                  color: BaqiColors.navy,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  '${_salaryDay ?? 25}',
                                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                                ),
                              ),
                            ],
                          ),
                        const SizedBox(height: 16),
                        Text(
                          _isArabic ? '3. الرصيد الافتتاحي الحالي (ليس دخلاً)' : '3. Opening Balance (Not income)',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _balanceCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: InputDecoration(
                            hintText: _currency == 'IQD' ? 'مثال: 900,000 أو ٩٠٠٬٠٠٠' : 'e.g. 500.00',
                            suffixText: _currency == 'IQD' ? 'د.ع' : '\$',
                          ),
                        ),
                        const SizedBox(height: 12),
                        CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          value: _loadSampleData,
                          onChanged: (v) => setState(() => _loadSampleData = v ?? false),
                          title: Text(
                            _isArabic
                                ? 'تعبئة بيانات عراقية تجريبية (مولدة، إيجار، مسواك)'
                                : 'Load Iraqi sample demo data',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                ElevatedButton.icon(
                  onPressed: () => _submit(skip: false),
                  icon: const Icon(Icons.check_circle_outline),
                  label: Text(_isArabic ? 'ابدأ استخدام شكد الآن' : 'Start using Shgad now'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
