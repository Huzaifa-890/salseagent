import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { q, run } from "@/lib/db";

function forbidden(req: Request) {
  return req.headers.get("x-user-role") !== "admin" ? NextResponse.json({ error: "Admin only" }, { status: 403 }) : null;
}

// Pending (unused) invites only - once used an invite is just history, not something to manage.
export async function GET(req: Request) {
  const deny = forbidden(req);
  if (deny) return deny;
  const invites = await q("SELECT id,code,role,created_at FROM invites WHERE used_at IS NULL ORDER BY id DESC");
  return Response.json({ invites });
}

export async function POST(req: Request) {
  const deny = forbidden(req);
  if (deny) return deny;
  const { role } = await req.json();
  const cleanRole = role === "admin" ? "admin" : "staff";
  const code = randomBytes(16).toString("hex");
  const uid = Number(req.headers.get("x-user-id"));
  await run("INSERT INTO invites(code,role,created_by,created_at) VALUES(?,?,?,?)", [code, cleanRole, uid || null, Date.now() / 1000]);
  return NextResponse.json({ ok: true, code, role: cleanRole });
}

// Revoke an invite that hasn't been used yet - once it's used, deleting it wouldn't do anything
// (the account already exists), so this only touches pending ones.
export async function DELETE(req: Request) {
  const deny = forbidden(req);
  if (deny) return deny;
  const { id } = await req.json();
  await run("DELETE FROM invites WHERE id=? AND used_at IS NULL", [id]);
  return NextResponse.json({ ok: true });
}
