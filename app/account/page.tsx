"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function normalizePhone(raw: string) {
  const compact = raw.replace(/[\s()-]/g, "");
  if (compact.startsWith("+213")) return compact;
  if (compact.startsWith("00213")) return `+${compact.slice(2)}`;
  if (/^0[567]\d{8}$/.test(compact)) return `+213${compact.slice(1)}`;
  return compact;
}

export default function AccountPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [waitingForOtp, setWaitingForOtp] = useState(false);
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
      const normalizedPhone = normalizePhone(phone);
      if (!/^\+213[567]\d{8}$/.test(normalizedPhone)) {
        throw new Error("أدخل رقم هاتف جزائري صحيح، مثال 0550123456.");
      }
      if (password.length < 8) throw new Error("كلمة المرور لازم تكون 8 أحرف على الأقل.");

      if (mode === "signup") {
        if (username.trim().length < 2) throw new Error("أدخل اسم مستخدم من حرفين على الأقل.");
        const { data, error } = await supabase.auth.signUp({
          phone: normalizedPhone,
          password,
          options: { data: { username: username.trim() } },
        });
        if (error) throw error;
        if (data.session) {
          router.replace(nextPath());
          router.refresh();
        } else {
          setPhone(normalizedPhone);
          setWaitingForOtp(true);
          setMessage("تم إرسال رمز التحقق إذا كان تأكيد الهاتف مفعّلاً. أدخل الرمز الذي يصلك عبر SMS.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ phone: normalizedPhone, password });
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

  async function verifyPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage("");
    try {
      const { error } = await supabase.auth.verifyOtp({ phone: normalizePhone(phone), token: otp.trim(), type: "sms" });
      if (error) throw error;
      router.replace(nextPath());
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "رمز التحقق غير صحيح أو انتهت صلاحيته.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="account-page" dir="rtl">
      <header className="account-header"><Link href="/"><Image src="/seam-logo-purple.png" alt="SÉAM STORE" width={150} height={68} priority /></Link><Link href="/" className="account-back">العودة للمتجر ←</Link></header>
      <section className="account-card">
        <span className="account-kicker">SÉAM STORE · MY ACCOUNT</span>
        <h1>{waitingForOtp ? "تأكيد رقم الهاتف" : mode === "signup" ? "إنشاء حساب جديد" : "مرحباً بعودتك"}</h1>
        <p>{waitingForOtp ? "أدخل رمز التحقق المرسل إلى رقم هاتفك." : "سجّل دخولك أو أنشئ حساباً لمتابعة طلباتك بسهولة."}</p>

        {!waitingForOtp ? <>
          <div className="account-tabs"><button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setErrorMessage(""); }}>تسجيل الدخول</button><button type="button" className={mode === "signup" ? "active" : ""} onClick={() => { setMode("signup"); setErrorMessage(""); }}>حساب جديد</button></div>
          <form className="account-form" onSubmit={submit}>
            {mode === "signup" && <label>اسم المستخدم<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} minLength={2} required placeholder="الاسم الذي سيظهر في حسابك" /></label>}
            <label>رقم الهاتف<input autoComplete="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required placeholder="0550 12 34 56" /></label>
            <label>كلمة المرور<input autoComplete={mode === "signup" ? "new-password" : "current-password"} type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required placeholder="8 أحرف على الأقل" /></label>
            <button className="account-submit" disabled={busy}>{busy ? "جارٍ المعالجة..." : mode === "signup" ? "إنشاء الحساب" : "تسجيل الدخول"}</button>
          </form>
        </> : <form className="account-form" onSubmit={verifyPhone}>
          <label>رمز التحقق<input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value)} minLength={6} maxLength={6} required placeholder="000000" /></label>
          <button className="account-submit" disabled={busy}>{busy ? "جارٍ التحقق..." : "تأكيد الرقم"}</button>
          <button type="button" className="account-secondary" onClick={() => { setWaitingForOtp(false); setOtp(""); }}>العودة</button>
        </form>}
        {message && <div className="account-message success">{message}</div>}
        {errorMessage && <div className="account-message error">{errorMessage}</div>}
        <div className="account-footnote">يجب تفعيل Phone Auth ومزوّد رسائل SMS في إعدادات Supabase لإرسال رموز التحقق. لا ترسل كلمة مرورك أو رمز التحقق لأي شخص.</div>
      </section>
    </main>
  );
}
