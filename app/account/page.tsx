"use client";

import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function AccountPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const supabase = useMemo(() => createClient(), []);

  function nextPath() {
    const next = new URLSearchParams(window.location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setErrorMessage("");
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error("أدخل بريداً إلكترونياً صحيحاً.");
      }
      if (password.length < 8) throw new Error("كلمة المرور لازم تكون 8 أحرف على الأقل.");

      if (mode === "signup") {
        if (username.trim().length < 2) throw new Error("أدخل اسم مستخدم من حرفين على الأقل.");
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { data: { username: username.trim() } },
        });
        if (error) throw error;
        if (data.session) {
          router.replace(nextPath());
          router.refresh();
        } else {
          setEmail(normalizedEmail);
          setMessage("تم إنشاء الحساب. تفقد بريدك الإلكتروني واضغط على رابط التأكيد، ثم سجّل الدخول.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        router.replace(nextPath());
        router.refresh();
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "تعذر إكمال العملية. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="account-page" dir="rtl">
      <header className="account-header"><Link href="/"><span className="brand-wordmark">Séram</span></Link><Link href="/" className="account-back">العودة للمتجر ←</Link></header>
      <section className="account-card">
        <span className="account-kicker">Séram · MY ACCOUNT</span>
        <h1>{mode === "signup" ? "إنشاء حساب جديد" : "مرحباً بعودتك"}</h1>
        <p>سجّل دخولك أو أنشئ حساباً ببريدك الإلكتروني لمتابعة طلباتك بسهولة.</p>
        <div className="account-tabs"><button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setErrorMessage(""); setMessage(""); }}>تسجيل الدخول</button><button type="button" className={mode === "signup" ? "active" : ""} onClick={() => { setMode("signup"); setErrorMessage(""); setMessage(""); }}>حساب جديد</button></div>
        <form className="account-form" onSubmit={submit}>
          {mode === "signup" && <label>اسم المستخدم<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} minLength={2} required placeholder="الاسم الذي سيظهر في حسابك" /></label>}
          <label>البريد الإلكتروني<input type="email" autoComplete="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="name@example.com" /></label>
          <label>كلمة المرور<input autoComplete={mode === "signup" ? "new-password" : "current-password"} type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required placeholder="8 أحرف على الأقل" /></label>
          <button className="account-submit" disabled={busy}>{busy ? "جارٍ المعالجة..." : mode === "signup" ? "إنشاء الحساب" : "تسجيل الدخول"}</button>
        </form>
        {message && <div className="account-message success">{message}</div>}
        {errorMessage && <div className="account-message error">{errorMessage}</div>}
        <div className="account-footnote">إذا طلب منك تأكيد البريد، افتح رسالة Supabase التي تصلك واضغط على رابط التأكيد. لا ترسل كلمة مرورك لأي شخص.</div>
      </section>
    </main>
  );
}
