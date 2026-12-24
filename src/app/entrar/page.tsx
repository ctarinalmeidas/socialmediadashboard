"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isLive, supabase } from "@/lib/supabase";

export default function SignIn() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isLive) { router.replace("/"); return; }
    const sb = supabase()!;
    sb.auth.getSession().then(({ data }) => data.session && router.replace("/"));
    const { data } = sb.auth.onAuthStateChange((_e, session) => session && router.replace("/"));
    return () => data.subscription.unsubscribe();
  }, [router]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const { error } = await supabase()!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${location.origin}/entrar`, shouldCreateUser: true } });
    if (error) setError(error.message);
    else setSent(true);
  };

  return (
    <div className="auth">
      <form className="card" onSubmit={send}>
        <div className="row"><span className="logo-mark" /><b>Social Media Dashboard</b></div>
        <h1 style={{ fontSize: 22 }}>Entrar</h1>
        {sent ? (
          <p className="muted">Enviámos um link para <b>{email}</b>. Abre-o neste dispositivo para entrar.</p>
        ) : (
          <>
            <p className="muted">Recebes um link de acesso por email. Só entram emails da equipa.</p>
            <input className="input" type="email" required autoFocus placeholder="nome@agencia.pt" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn primary" type="submit">Enviar link</button>
            {error && <p className="small" style={{ color: "var(--rose-ink)" }}>{error}</p>}
          </>
        )}
      </form>
    </div>
  );
}
