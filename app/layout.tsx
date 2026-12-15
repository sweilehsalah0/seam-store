import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Séram | تسوّق كل ما تحتاجه في مكان واحد",
  description: "متجر Séram — إكسسوارات، مستحضرات تجميل، مكملات غذائية وملابس. الدفع عند الاستلام داخل الجزائر.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
