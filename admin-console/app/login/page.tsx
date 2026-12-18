"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function normalizePhone(raw: string) {
  const compact = raw.replace(/[\\s()-]/g, "");
  if (compact.startsWith("+213")) return compact;
  if (compact.startsWith("00213")) return `+${compact.slice(2)}`;
  if (/^0[567]\\d{8}$/.test(compact)) return `+213${compact.slice(1)}`;
  return compact;
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage("");
    try {
      const normalizedPhone = normalizePhone(phone);
      if (!/^\\+213[567]\\d{8}$/.test(normalizedPhone)) {
        throw new Error("أدخل رقم هاتف جزائري صحيح.");
      }
      if (password.length < 8) throw new Error("تحقق من كلمة المرور.");
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        phone: normalizedPhone,
        password,
      });
      if (error) throw error;
      router.replace("/");
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-login-page" dir="rtl">
      <section className="admin-login-card">
        <div className="admin-login-brand"><span>SÉRAM</span><small>ADMINISTRATION PORTAL</small></div>
        <div className="admin-login-heading">
          <span className="admin-login-kicker">SECURE ACCESS</span>
          <h1>تسجيل دخول الإدارة</h1>
          <p>هذه البوابة مخصصة لفريق إدارة متجر SÉRAM فقط.</p>
        </div>
        <form className="admin-login-form" onSubmit={submit}>
          <label htmlFor="admin-phone">رقم الهاتف</label>
          <input
            id="admin-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="0550 12 34 56"
            required
          />
          <label htmlFor="admin-password">كلمة المرور</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="أدخل كلمة المرور"
            minLength={8}
            required
          />
          {errorMessage && <p className="admin-login-error" role="alert">{errorMessage}</p>}
          <button type="submit" disabled={busy}>{busy ? "جارٍ التحقق..." : "دخول لوحة الإدارة"}</button>
        </form>
        <div className="admin-login-footer">
          <span>جلسة آمنة ومحمية بصلاحيات Supabase.</span>
          <a href={process.env.NEXT_PUBLIC_STORE_URL || "https://seram-store.vercel.app"}>العودة إلى متجر SÉRAM ↗</a>
        </div>
      </section>
      <div className="admin-login-orbit orbit-a" />
      <div className="admin-login-orbit orbit-b" />
    </main>
  );
}
