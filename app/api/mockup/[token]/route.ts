import { q } from "@/lib/db";

// Deliberately public (exempted in middleware) - this is the link you paste into an email or a
// social DM for someone with no dashboard login, so it has to open without auth. The random
// token is the only thing gating it; nothing here is guessable from a lead id.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [lead] = await q("SELECT mockup_html FROM leads WHERE mockup_token=?", [token]);
  if (!lead?.mockup_html) return new Response("Not found", { status: 404 });
  return new Response(lead.mockup_html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
