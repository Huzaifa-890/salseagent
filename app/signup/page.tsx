"use client";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Eye, EyeOff, AlertTriangle } from "lucide-react";

function PasswordField({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label>{label}</label>
      <div className="password-field">
        <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} required minLength={8} autoFocus={autoFocus} />
        <button type="button" className="toggle-visibility" onClick={() => setShow((s) => !s)} tabIndex={-1} title={show ? "Hide password" : "Show password"}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

export default function Signup() {
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(true);
  const [valid, setValid] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("code") || "";
    setCode(c);
    if (!c) { setChecking(false); return; }
    fetch(`/api/auth/invite?code=${encodeURIComponent(c)}`).then((r) => r.json()).then((d) => {
      setValid(!!d.valid); setRole(d.role); setChecking(false);
    });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) return setError("Passwords don't match");
    setBusy(true);
    const r = await fetch("/api/auth/invite", { method: "POST", body: JSON.stringify({ code, email, password }) });
    const d = await r.json();
    setBusy(false);
    if (r.ok) window.location.href = "/";
    else setError(d.error || "Something went wrong");
  }

  if (checking) return <div className="login-shell" />;

  return (
    <div className="login-shell">
      <motion.div className="card login-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 0.9, 0.3, 1] }}>
        <div className="login-logo">IR</div>
        <h1>IT Reliable</h1>
        {!valid ? (
          <>
            <p className="hint">This invite link is invalid or has already been used. Ask whoever invited you for a fresh link.</p>
            <a href="/login"><button className="alt" style={{ width: "100%", marginTop: 10 }} type="button">Go to sign in</button></a>
          </>
        ) : (
          <form onSubmit={submit}>
            <p className="hint">
              You've been invited to join as <span className="badge">{role === "admin" ? "Admin" : "Staff"}</span>. Create your account to get started.
            </p>
            <div className="field">
              <label>Email</label>
              <input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@company.com" />
            </div>
            <PasswordField label="Password" value={password} onChange={setPassword} />
            <PasswordField label="Confirm password" value={confirm} onChange={setConfirm} />
            {error && <p className="error-text"><AlertTriangle size={14} /> {error}</p>}
            <button type="submit" disabled={busy || !email || !password} style={{ width: "100%", marginTop: 10 }}>
              {busy && <span className="spinner" />}
              {busy ? "Please wait..." : "Create account"}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
