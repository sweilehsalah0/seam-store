import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import AdminDashboard from "./AdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return <main className="admin-guard" dir="rtl"><h1>إعداد Supabase غير مكتمل</h1><p>أضف متغيرات البيئة ثم أعد تشغيل المتجر.</p></main>;
  }

  const supabase = await createServerSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/account?next=/admin");

  const { data: membership, error: membershipError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (membershipError || !membership) {
    return (
      <main className="admin-guard" dir="rtl">
        <Image src="/seam-logo-purple.png" alt="SÉAM STORE" width={145} height={68} />
        <h1>هذه المنطقة مخصصة لإدارة المتجر</h1>
        <p>تم تسجيل دخولك، لكن حسابك ليس ضمن مديري SÉAM STORE. اطلب من مالك المشروع منحك صلاحية الإدارة.</p>
        <Link href="/" className="account-back">العودة إلى المتجر</Link>
      </main>
    );
  }

  return <AdminDashboard adminRole={membership.role} adminPhone={user.phone ?? ""} />;
}
