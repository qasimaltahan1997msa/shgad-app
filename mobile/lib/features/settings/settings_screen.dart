import 'package:flutter/material.dart';
import '../../core/accounting/accounting_engine.dart';
import '../../core/accounting/currencies.dart';
import '../../core/accounting/money.dart';
import '../../core/config/app_config.dart';
import '../../core/l10n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/baqi_store.dart';
import 'currencies_screen.dart';

/// Account & Settings screen.
/// STRICT GOOGLE PLAY COMPLIANCE: When built with `BAQI_CHANNEL=play_consumption` (default),
/// this screen displays ONLY neutral entitlement status & expiry, with ZERO purchase CTAs,
/// ZERO external payment links, ZERO promo codes, and ZERO marketing banners.
class SettingsScreen extends StatefulWidget {
  final BaqiStore store;
  const SettingsScreen({super.key, required this.store});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final _serverCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _serverCtrl.text = widget.store.api.baseUrl;
  }

  @override
  void dispose() {
    _serverCtrl.dispose();
    super.dispose();
  }

  void _openAuthDialog(AppStrings s) {
    final emailCtrl = TextEditingController();
    final passCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    bool isRegister = false;
    bool mergeGuest = true;
    String? err;
    final localCount = widget.store.activeTransactions.length;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: Text(isRegister
              ? s.t('إنشاء حساب للمزامنة', 'Create Sync Account')
              : s.t('تسجيل الدخول للمزامنة', 'Sign In to Sync')),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (isRegister)
                  TextField(controller: nameCtrl, decoration: InputDecoration(labelText: s.t('الاسم', 'Full Name'))),
                TextField(controller: emailCtrl, decoration: InputDecoration(labelText: s.t('البريد الإلكتروني', 'Email'))),
                TextField(
                  controller: passCtrl,
                  obscureText: true,
                  decoration: InputDecoration(labelText: s.t('كلمة المرور', 'Password')),
                ),
                if (localCount > 0) ...[
                  const SizedBox(height: 10),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: mergeGuest,
                    onChanged: (v) => setS(() => mergeGuest = v ?? true),
                    title: Text(
                      s.t(
                        'دمج بيانات الضيف الحالية ($localCount حركة) مع الحساب بلا تكرار',
                        'Merge current guest data ($localCount transactions) without duplicates',
                      ),
                      style: const TextStyle(fontSize: 13),
                    ),
                  ),
                ],
                if (err != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(err!, style: const TextStyle(color: BaqiColors.danger, fontSize: 12.5)),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => setS(() => isRegister = !isRegister),
              child: Text(isRegister ? s.t('لدي حساب', 'Have account') : s.t('حساب جديد', 'Register')),
            ),
            ElevatedButton(
              onPressed: () async {
                try {
                  if (isRegister) {
                    await widget.store.registerCloud(
                      emailCtrl.text.trim(),
                      passCtrl.text,
                      nameCtrl.text.trim(),
                      mergeGuestData: mergeGuest,
                    );
                  } else {
                    await widget.store.signInCloud(
                      emailCtrl.text.trim(),
                      passCtrl.text,
                      mergeGuestData: mergeGuest,
                    );
                  }
                  if (ctx.mounted) Navigator.pop(ctx);
                } catch (e) {
                  setS(() => err = e.toString().replaceFirst('Exception: ', ''));
                }
              },
              child: Text(isRegister ? s.t('إنشاء ومتابعة', 'Create') : s.t('دخول', 'Sign In')),
            ),
          ],
        ),
      ),
    );
  }

  void _addWalletDialog(AppStrings s) {
    final nameCtrl = TextEditingController();
    final balCtrl = TextEditingController(text: '0');
    String currency = widget.store.activeCurrency;
    bool isLiquid = true;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: Text(s.t('إضافة محفظة / حساب', 'Add Wallet / Account')),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: InputDecoration(labelText: s.t('اسم الحساب', 'Account Name'))),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                value: ShgadCurrencies.byCode.containsKey(currency) ? currency : 'IQD',
                decoration: InputDecoration(labelText: s.t('عملة المحفظة', 'Wallet Currency')),
                items: ShgadCurrencies.all
                    .map((c) => DropdownMenuItem(
                          value: c.code,
                          child: Text('${c.flag} ${c.code} — ${widget.store.isArabic ? c.nameAr : c.nameEn}'),
                        ))
                    .toList(),
                onChanged: (v) => setS(() => currency = v ?? 'IQD'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: balCtrl,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: s.t('الرصيد الافتتاحي', 'Opening Balance')),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(s.t('ضمن السيولة اليومية', 'Include in daily liquid cash')),
                value: isLiquid,
                onChanged: (v) => setS(() => isLiquid = v),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: Text(s.t('إلغاء', 'Cancel'))),
            ElevatedButton(
              onPressed: () async {
                final bal = Money.parseToMinor(balCtrl.text, currency) ?? 0;
                final err = await widget.store.addAccount(
                  name: nameCtrl.text.trim().isEmpty ? 'محفظة جديدة' : nameCtrl.text.trim(),
                  type: isLiquid ? AccountType.wallet : AccountType.savings,
                  currencyCode: currency,
                  openingBalanceMinor: bal,
                  isLiquid: isLiquid,
                );
                if (ctx.mounted) Navigator.pop(ctx);
                if (err != null && mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
                }
              },
              child: Text(s.t('إضافة', 'Add')),
            ),
          ],
        ),
      ),
    );
  }

  void _openDeleteAccountDialog(AppStrings s) {
    final reasonCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.t('طلب حذف الحساب', 'Request Account Deletion')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              s.t(
                'سيتم إرسال رمز تحقق لبريدك الإلكتروني. تُحذف بياناتك المالية الشخصية فور التنفيذ، بينما تبقى سجلات الدفع المحاسبية اللازمة قانونياً وتُمسح النسخ الاحتياطية وفق دورة التدوير (30 يوماً). لا يُلغى أي اشتراك خارجي تلقائياً.',
                'A verification code will be sent to your email. Personal financial records are erased on completion while statutory billing records remain archived and backups rotate out within 30 days.',
              ),
              style: const TextStyle(fontSize: 13),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: reasonCtrl,
              decoration: InputDecoration(labelText: s.t('السبب (اختياري)', 'Reason (optional)')),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(s.t('إلغاء', 'Cancel'))),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: BaqiColors.danger),
            onPressed: () async {
              if (widget.store.userEmail != null) {
                try {
                  await widget.store.api.requestDeletion(widget.store.userEmail!, reasonCtrl.text);
                  if (ctx.mounted) Navigator.pop(ctx);
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text(s.t('تم إرسال رمز تأكيد الحذف لبريدك.', 'Verification code sent to email.'))),
                    );
                  }
                } catch (e) {
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
                  }
                }
              } else {
                await widget.store.signOutAndWipeLocal();
                if (ctx.mounted) Navigator.pop(ctx);
              }
            },
            child: Text(s.t('تأكيد الطلب', 'Confirm Request')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.store;
    final s = AppStrings(store.isArabic);
    final ent = store.entitlement;

    return Directionality(
      textDirection: store.isArabic ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(title: Text(s.t('الحساب والإعدادات', 'Account & Settings'))),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Neutral Account & Entitlement Status Card (STRICTLY Play-consumption compliant!)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      store.userEmail ?? s.t('وضع الضيف المحلي (بدون حساب)', 'Local Guest Mode (No account)'),
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${s.t("حالة الصلاحية", "Entitlement Status")}: ${store.isPlus ? "Plus" : s.t("مجاني", "Free")}',
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: store.isPlus ? BaqiColors.petrol : BaqiColors.textMutedLight,
                      ),
                    ),
                    if (ent.expiresAt != null)
                      Text(
                        '${s.t("تاريخ الانتهاء", "Expires")}: ${ent.expiresAt!.toLocal().toString().substring(0, 10)}',
                        style: const TextStyle(fontSize: 13),
                      ),
                    if (store.lastSyncedAt != null)
                      Text(
                        '${s.t("آخر مزامنة", "Last sync")}: ${store.lastSyncedAt!.toLocal().toString().substring(0, 16)}',
                        style: const TextStyle(fontSize: 12.5, color: BaqiColors.textMutedLight),
                      ),
                    if (store.lastSyncError != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(store.lastSyncError!, style: const TextStyle(color: BaqiColors.danger, fontSize: 12.5)),
                      ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        if (store.userEmail == null)
                          ElevatedButton.icon(
                            onPressed: () => _openAuthDialog(s),
                            icon: const Icon(Icons.cloud_sync),
                            label: Text(s.t('تسجيل الدخول للمزامنة', 'Sign In for Sync')),
                          )
                        else ...[
                          ElevatedButton.icon(
                            onPressed: store.isSyncing ? null : () => store.syncNow(),
                            icon: const Icon(Icons.sync),
                            label: Text(store.isSyncing ? s.t('جارٍ المزامنة...', 'Syncing...') : s.t('مزامنة الآن', 'Sync Now')),
                          ),
                          OutlinedButton.icon(
                            onPressed: () async {
                              await store.signOutAndWipeLocal();
                              if (context.mounted) Navigator.pop(context);
                            },
                            icon: const Icon(Icons.logout),
                            label: Text(s.t('خروج ومسح المحلي بأمان', 'Sign Out & Wipe Local')),
                          ),
                        ],
                      ],
                    ),
                    if (AppConfig.isPlayConsumptionOnly) ...[
                      const SizedBox(height: 8),
                      Text(
                        s.t('نسخة المتجر للاستخدام فقط • الدعم الفني: ${AppConfig.supportEmail}',
                            'Consumption build • Support: ${AppConfig.supportEmail}'),
                        style: const TextStyle(fontSize: 11.5, color: BaqiColors.textMutedLight),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),

            // Sync Conflicts if any (Side-by-side owner choice!)
            if (store.pendingConflicts.isNotEmpty) ...[
              Card(
                color: BaqiColors.warning.withValues(alpha: 0.12),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        s.t('تعارض مزامنة (${store.pendingConflicts.length})',
                            'Sync Conflicts (${store.pendingConflicts.length})'),
                        style: const TextStyle(fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 6),
                      ...store.pendingConflicts.map(
                        (c) => ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text('${c.entity}: ${c.id.substring(0, 8)}'),
                          subtitle: Text(
                            '${s.t("نسخة الخادم", "Server")}: ${c.serverCopy["note"] ?? "-"} | ${s.t("نسخة جهازك", "Local")}: ${c.clientCopy["note"] ?? "-"}',
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
            ],

            // Wallets & Currency
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.account_balance_wallet_outlined),
                    title: Text(s.t('إضافة محفظة / حساب جديد', 'Add Wallet / Account')),
                    subtitle: Text(s.t('الحد الحالي: ${store.accounts.length} / ${store.maxActiveWallets}',
                        'Current wallets: ${store.accounts.length} / ${store.maxActiveWallets}')),
                    onTap: () => _addWalletDialog(s),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.currency_exchange),
                    title: Text(s.t('العملات وأسعار الصرف والمحوّل (30+ عملة)', '30+ Currencies, Live Rates & Splitter')),
                    subtitle: Text(
                      s.t(
                        'العملة الأساسية: ${store.activeCurrency} • سعر السوق: 1\$ = ${store.usdToIqdRate} د.ع',
                        'Base: ${store.activeCurrency} • Market: 1\$ = ${store.usdToIqdRate} IQD',
                      ),
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => CurrenciesRatesScreen(store: store)),
                      );
                    },
                  ),
                  const Divider(height: 1),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          s.t('ثيم التطبيق (5 ثيمات فاخرة)', 'App Theme (5 Themes)'),
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5),
                        ),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: AppTheme.options.map((opt) {
                            final selected = store.themeId == opt.id;
                            return ChoiceChip(
                              selected: selected,
                              avatar: CircleAvatar(
                                backgroundColor: opt.accent,
                                radius: 8,
                              ),
                              label: Text(store.isArabic ? opt.nameAr : opt.nameEn),
                              onSelected: (_) => store.setThemeId(opt.id),
                            );
                          }).toList(),
                        ),
                      ],
                    ),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.language),
                    title: Text(s.t('اللغة (العربية / English)', 'Language (AR / EN)')),
                    trailing: Text(store.isArabic ? 'العربية' : 'English', style: const TextStyle(fontWeight: FontWeight.w700)),
                    onTap: store.toggleLanguage,
                  ),
                  const Divider(height: 1),
                  SwitchListTile(
                    secondary: const Icon(Icons.fingerprint),
                    title: Text(s.t('قفل التطبيق بالبصمة أو رمز الجهاز', 'Biometric / Device Lock')),
                    value: store.biometricLockEnabled,
                    onChanged: store.setBiometricLock,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // Server URL for Local/LAN Testing
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(s.t('عنوان خادم المزامنة (للتجربة المحلية)', 'Sync Server URL (Local/LAN)'),
                        style: const TextStyle(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _serverCtrl,
                            decoration: const InputDecoration(isDense: true, hintText: 'http://192.168.1.10:4000'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        OutlinedButton(
                          onPressed: () {
                            store.setServerUrl(_serverCtrl.text);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text(s.t('تم حفظ عنوان الخادم', 'Server URL saved'))),
                            );
                          },
                          child: Text(s.t('حفظ', 'Save')),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),

            // Privacy & Account Deletion
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.privacy_tip_outlined),
                    title: Text(s.t('الخصوصية والأمان المحلي', 'Privacy & Local Encryption')),
                    subtitle: Text(s.t('قاعدة SQLite مشفّرة عبر SQLCipher + Android Keystore. بدون صلاحية رسائل أو مصارف.',
                        'Encrypted SQLite via SQLCipher + Android Keystore. Zero SMS or bank permissions.')),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.delete_forever_outlined, color: BaqiColors.danger),
                    title: Text(s.t('حذف الحساب والبيانات', 'Delete Account & Data'),
                        style: const TextStyle(color: BaqiColors.danger, fontWeight: FontWeight.w700)),
                    onTap: () => _openDeleteAccountDialog(s),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
