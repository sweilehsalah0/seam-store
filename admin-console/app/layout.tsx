import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SÉRAM | لوحة الإدارة",
  description: "بوابة إدارة متجر SÉRAM المستقلة.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
