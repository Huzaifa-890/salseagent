import { q, run } from "@/lib/db";

// Deliberately public (exempted in middleware) - this is the link you paste into an email or a
// social DM for someone with no dashboard login, so it has to open without auth. The random
// token is the only thing gating it; nothing here is guessable from a lead id.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [lead] = await q("SELECT mockup_html FROM leads WHERE mockup_token=?", [token]);
  if (!lead?.mockup_html) return new Response("Not found", { status: 404 });
  // A real buying signal, logged on the one request that matters: the lead actually opening the
  // link. Counts thum.io's own screenshot fetch too, so the count starts at 1 as soon as an
  // image is generated - that's expected, not a lead opening it twice.
  await run("UPDATE leads SET mockup_views=COALESCE(mockup_views,0)+1, mockup_last_viewed=? WHERE mockup_token=?", [Date.now() / 1000, token]);
  return new Response(lead.mockup_html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
