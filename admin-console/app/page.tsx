import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import AdminDashboard from "./admin/AdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return (
      <main className="admin-guard" dir="rtl">
        <h1>إعداد الاتصال غير مكتمل</h1>
        <p>تعذر الاتصال بخدمة الإدارة. تحقق من إعدادات البيئة.</p>
      </main>
    );
  }

  const supabase = await createServerSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const { data: membership, error: membershipError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (membershipError || membership?.role !== "admin") {
    return (
      <main className="admin-guard" dir="rtl">
        <Image src="/seam-logo.png" alt="Séram Store" width={180} height={68} priority/>
        <h1>هذه البوابة مخصصة لمديري المتجر</h1>
        <p>تم تسجيل الدخول، لكن هذا الحساب لا يملك صلاحية إدارة SÉRAM.</p>
        <div className="admin-guard-actions">
          <Link href="/login">العودة إلى تسجيل الدخول</Link>
          <a href={process.env.NEXT_PUBLIC_STORE_URL || "https://seram-store.vercel.app"}>زيارة المتجر</a>
        </div>
      </main>
    );
  }

  return <AdminDashboard adminRole={membership.role} adminEmail={user.email ?? ""} />;
}
