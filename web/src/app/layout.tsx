import type { Metadata } from 'next';
import './globals.css';
import { FirebaseProvider } from '@/components/FirebaseProvider';
import { FloatingSupportWidget } from '@/components/FloatingSupportWidget';

export const metadata: Metadata = {
  title: 'شكد — مصاريفي وميزانيتي | إدارة المصروفات العراقية بـ 30+ عملة و5 ثيمات',
  description:
    'تطبيق محاسبة شخصية عراقي يعمل حتى عند انقطاع الإنترنت. اعرف شكد باقي لحد الراتب، 30+ عملة عالمية بأسعار صرف حية ومخصّصة، 5 ثيمات فاخرة، وخصوصية تامة.',
  icons: { icon: '/images/baqi-logo.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-theme="petrol">
      <body>
        <FirebaseProvider>
          {children}
          <FloatingSupportWidget />
        </FirebaseProvider>
      </body>
    </html>
  );
}
