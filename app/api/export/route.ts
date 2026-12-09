import { q } from "@/lib/db";

const COLUMNS = [
  "name", "temperature", "city", "address", "niche", "phone", "email", "email_verified", "abn", "abn_status", "website",
  "facebook", "instagram", "problems", "what_to_offer", "est_price", "status", "draft_subject", "draft_body", "sources", "lead_score",
  "first_contacted", "last_contacted", "next_action", "notes",
] as const;
const HEADER = ["Business", "Priority", "Location", "Address", "Type", "Phone", "Email", "Email verified", "ABN", "ABN status", "Website",
  "Facebook", "Instagram", "What I noticed", "What to offer", "Est. price", "Status", "Pitch subject", "Pitch message (check, then send yourself)",
  "Sources", "Lead score", "Date of first email", "Date of last follow-up", "Next action", "Notes"];

function csvCell(v: any) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function asDate(v: any) {
  return v ? new Date(Number(v) * 1000).toISOString().slice(0, 10) : "";
}
function titleCase(v: any) {
  return v ? String(v).replace(/^./, (c) => c.toUpperCase()) : "";
}

// Mirrors the Leads tab's own websiteCategory() so "export filtered" matches what's on screen.
function websiteCategory(r: any): string {
  if (!r.website) return "no_website";
  if (r.problems) return "needs_improvement";
  if (r.lead_score !== null && r.lead_score !== undefined) return "clean";
  return "not_checked";
}

// CRM export matching the plan's Google Sheet columns, for anyone who wants this mirrored
// into Sheets instead of (or alongside) this dashboard. With no query params this is the full
// table (the Pipeline tab's plain "Export CRM CSV" link); the Leads tab's "Export filtered"
// button passes the same filters currently applied on screen, so the file matches what's visible.
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const status = p.get("status"), website = p.get("website"), niche = p.get("niche"),
    city = p.get("city"), temperature = p.get("temperature"), search = p.get("search")?.trim().toLowerCase();

  const allRows = await q(`SELECT ${COLUMNS.join(",")},email FROM leads ORDER BY id DESC`);
  const rows = allRows.filter((r) => {
    if (status && status !== "all" && r.status !== status) return false;
    if (website && website !== "all" && websiteCategory(r) !== website) return false;
    if (niche && niche !== "all" && r.niche !== niche) return false;
    if (city && city !== "all" && r.city !== city) return false;
    if (temperature && temperature !== "all" && r.temperature !== temperature) return false;
    if (search && !(String(r.name || "").toLowerCase().includes(search) || String(r.email || "").toLowerCase().includes(search) || String(r.city || "").toLowerCase().includes(search))) return false;
    return true;
  });

  const lines = [HEADER.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push(COLUMNS.map((c) => csvCell(
      c === "first_contacted" || c === "last_contacted" ? asDate(r[c])
        : c === "temperature" ? titleCase(r[c])
        : c === "email_verified" ? (r[c] === null || r[c] === undefined ? "" : r[c] ? "Yes" : "No - may bounce")
        : r[c]
    )).join(","));
  }
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=leads_crm.csv" },
  });
}
