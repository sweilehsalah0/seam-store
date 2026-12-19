"use client";

import { FormEvent, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("serambusiness.off@gmail.com");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage("");
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error("أدخل بريداً إلكترونياً صحيحاً.");
      }
      if (password.length < 8) throw new Error("تحقق من كلمة المرور.");
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (error) throw error;

      // Force a fresh document request so the server reads the newly written
      // Supabase auth cookies before deciding whether to render the dashboard.
      window.location.assign("/");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "تعذر تسجيل الدخول. حاول مرة أخرى.");
      setBusy(false);
    }
  }

  return (
    <main className="admin-login-page" dir="rtl">
      <section className="admin-login-card">
        <div className="admin-login-brand"><Image src="/seam-logo.png" alt="Séram Store" width={190} height={70} priority/><small>ADMINISTRATION PORTAL</small></div>
        <div className="admin-login-heading">
          <span className="admin-login-kicker">SECURE ACCESS</span>
          <h1>تسجيل دخول الإدارة</h1>
          <p>هذه البوابة مخصصة لفريق إدارة متجر SÉRAM فقط.</p>
        </div>
        <form className="admin-login-form" onSubmit={submit}>
          <label htmlFor="admin-email">البريد الإلكتروني</label>
          <input
            id="admin-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="serambusiness.off@gmail.com"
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
