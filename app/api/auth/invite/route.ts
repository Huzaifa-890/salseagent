import { NextResponse } from "next/server";
import { q, run } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { makeSessionToken } from "@/lib/auth";

function secret() {
  return process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "dev-insecure-secret-change-me";
}

// Lets the signup page check a code before showing the form, instead of only finding out
// it's dead after someone fills in an email and password.
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code")?.trim();
  const [invite] = code ? await q("SELECT role FROM invites WHERE code=? AND used_at IS NULL", [code]) : [];
  return Response.json({ valid: !!invite, role: invite?.role ?? null });
}

// Public (no login required to call this) by necessity - this IS how someone without an
// account gets one. The invite code itself is the only gate: one-time use, consumed the
// moment an account is created from it, and it already carries the role an admin picked.
export async function POST(req: Request) {
  const { code, email, password } = await req.json();
  const [invite] = await q("SELECT * FROM invites WHERE code=? AND used_at IS NULL", [String(code || "").trim()]);
  if (!invite) return NextResponse.json({ error: "This invite link is invalid or has already been used" }, { status: 400 });

  const cleanEmail = String(email || "").toLowerCase().trim();
  if (!cleanEmail || !password || String(password).length < 8)
    return NextResponse.json({ error: "Email and a password of at least 8 characters are required" }, { status: 400 });

  let result;
  try {
    result = await run("INSERT INTO users(email,password_hash,role,created_at) VALUES(?,?,?,?)",
      [cleanEmail, hashPassword(password), invite.role, Date.now() / 1000]);
  } catch {
    return NextResponse.json({ error: "That email is already registered" }, { status: 400 });
  }
  const uid = Number(result.lastInsertRowid);
  await run("UPDATE invites SET used_at=?, used_by=? WHERE id=?", [Date.now() / 1000, uid, invite.id]);

  const res = NextResponse.json({ ok: true, user: { email: cleanEmail, role: invite.role } });
  res.cookies.set("session", await makeSessionToken(secret(), { uid, role: String(invite.role) }), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 30 * 24 * 3600, path: "/",
  });
  return res;
}
