import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'شكد — مصاريفي وميزانيتي | إدارة المصروفات العراقية بدون تعقيد',
  description:
    'تطبيق محاسبة شخصية عراقي يعمل حتى عند انقطاع الإنترنت. اعرف شكد باقي لحد الراتب، نظّم المولدة والإيجار والديون، وتابع ميزانيتك بخصوصية تامة.',
  icons: { icon: '/images/baqi-logo.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
