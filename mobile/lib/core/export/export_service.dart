import 'dart:typed_data';
import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import '../accounting/accounting_engine.dart';
import '../accounting/money.dart';

class ExportService {
  /// Neutralizes Excel/Calc CSV formula injection by prefixing cells starting with
  /// =, +, -, @, tab, or CR with a single quote (').
  static String escapeCsvCell(String raw) {
    var val = raw;
    if (val.isNotEmpty && RegExp(r'^[=+\-@\t\r]').hasMatch(val)) {
      val = "'$val";
    }
    if (val.contains(',') || val.contains('"') || val.contains('\n') || val.contains('\r')) {
      val = '"${val.replaceAll('"', '""')}"';
    }
    return val;
  }

  /// Generates Excel-friendly UTF-8 with BOM CSV string for Arabic & English.
  static String buildTransactionsCsv({
    required List<TransactionModel> transactions,
    required Map<String, AccountModel> accountsById,
    required Map<String, CategoryModel> categoriesById,
    required bool isArabic,
  }) {
    final headers = isArabic
        ? ['التاريخ', 'النوع', 'التصنيف', 'الحساب', 'المبلغ', 'العملة', 'الملاحظة']
        : ['Date', 'Type', 'Category', 'Account', 'Amount', 'Currency', 'Note'];

    final lines = <String>[headers.map(escapeCsvCell).join(',')];

    for (final tx in transactions) {
      if (tx.isDeleted) continue;
      final dateStr =
          '${tx.localDate.year}-${tx.localDate.month.toString().padLeft(2, '0')}-${tx.localDate.day.toString().padLeft(2, '0')}';
      final cat = tx.categoryId != null ? categoriesById[tx.categoryId!] : null;
      final firstLeg = tx.legs.isNotEmpty ? tx.legs.first : null;
      final acc = firstLeg != null ? accountsById[firstLeg.accountId] : null;
      final row = [
        dateStr,
        _kindLabel(tx.kind, isArabic),
        cat?.label(isArabic) ?? (isArabic ? 'عام' : 'General'),
        acc?.name ?? '-',
        tx.primaryAmountMinor.toString(),
        tx.primaryCurrency,
        tx.note ?? '',
      ];
      lines.add(row.map(escapeCsvCell).join(','));
    }

    // UTF-8 BOM guarantees proper Arabic rendering when double-clicked in Microsoft Excel
    return '\uFEFF${lines.join('\r\n')}';
  }

  /// Generates a proper Arabic RTL PDF report using bundled Tajawal fonts.
  static Future<Uint8List> buildArabicPdfReport({
    required String title,
    required DailyBudgetBreakdown breakdown,
    required List<TransactionModel> transactions,
    required Map<String, CategoryModel> categoriesById,
    required bool isArabic,
  }) async {
    final regularData = await rootBundle.load('assets/fonts/Tajawal-Regular.ttf');
    final boldData = await rootBundle.load('assets/fonts/Tajawal-Bold.ttf');
    final fontRegular = pw.Font.ttf(regularData);
    final fontBold = pw.Font.ttf(boldData);

    final pdf = pw.Document();
    final activeTx = transactions.where((t) => !t.isDeleted).take(40).toList();

    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        textDirection: isArabic ? pw.TextDirection.rtl : pw.TextDirection.ltr,
        theme: pw.ThemeData.withFont(base: fontRegular, bold: fontBold),
        build: (context) => [
          pw.Container(
            padding: const pw.EdgeInsets.all(16),
            decoration: pw.BoxDecoration(
              color: PdfColor.fromInt(0xFF10263B),
              borderRadius: pw.BorderRadius.circular(10),
            ),
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text(
                  title,
                  style: pw.TextStyle(color: PdfColors.white, fontSize: 18, fontWeight: pw.FontWeight.bold),
                ),
                pw.SizedBox(height: 6),
                pw.Text(
                  isArabic
                      ? 'المتاح نقداً: ${Money.format(breakdown.availableCashMinor, breakdown.currencyCode)}  |  المقترح يومياً: ${Money.format(breakdown.suggestedDailyMinor, breakdown.currencyCode)} (${breakdown.remainingDays} يوم)'
                      : 'Available: ${Money.format(breakdown.availableCashMinor, breakdown.currencyCode)} | Daily: ${Money.format(breakdown.suggestedDailyMinor, breakdown.currencyCode)} (${breakdown.remainingDays} days)',
                  style: const pw.TextStyle(color: PdfColors.white, fontSize: 11),
                ),
              ],
            ),
          ),
          pw.SizedBox(height: 14),
          pw.TableHelper.fromTextArray(
            headers: isArabic
                ? ['الملاحظة', 'المبلغ', 'التصنيف', 'النوع', 'التاريخ']
                : ['Date', 'Type', 'Category', 'Amount', 'Note'],
            headerStyle: pw.TextStyle(fontWeight: pw.FontWeight.bold, color: PdfColors.white, fontSize: 10),
            headerDecoration: const pw.BoxDecoration(color: PdfColor.fromInt(0xFF087565)),
            cellStyle: const pw.TextStyle(fontSize: 9.5),
            data: activeTx.map((tx) {
              final d =
                  '${tx.localDate.year}-${tx.localDate.month.toString().padLeft(2, '0')}-${tx.localDate.day.toString().padLeft(2, '0')}';
              final cat = tx.categoryId != null
                  ? (categoriesById[tx.categoryId!]?.label(isArabic) ?? '-')
                  : '-';
              final amt = Money.format(tx.primaryAmountMinor, tx.primaryCurrency);
              final k = _kindLabel(tx.kind, isArabic);
              final note = tx.note ?? '';
              return isArabic ? [note, amt, cat, k, d] : [d, k, cat, amt, note];
            }).toList(),
          ),
        ],
      ),
    );

    return pdf.save();
  }

  static String _kindLabel(TransactionKind kind, bool isArabic) {
    switch (kind) {
      case TransactionKind.expense:
        return isArabic ? 'مصروف' : 'Expense';
      case TransactionKind.income:
        return isArabic ? 'دخل' : 'Income';
      case TransactionKind.transfer:
        return isArabic ? 'تحويل' : 'Transfer';
      case TransactionKind.refund:
        return isArabic ? 'استرداد' : 'Refund';
      case TransactionKind.fee:
        return isArabic ? 'رسوم' : 'Fee';
      case TransactionKind.debtGive:
        return isArabic ? 'إقراض' : 'Loan Given';
      case TransactionKind.debtTake:
        return isArabic ? 'اقتراض' : 'Loan Taken';
      case TransactionKind.debtRepay:
        return isArabic ? 'سداد دين' : 'Debt Repaid';
      case TransactionKind.debtCollect:
        return isArabic ? 'تحصيل دين' : 'Debt Collected';
    }
  }
}
