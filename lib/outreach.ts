import nodemailer from "nodemailer";
import { q, run, getSetting } from "./db";
import { reportMd } from "./audit";
const e = process.env;
const NOW = () => Date.now() / 1000;
const DAY = 86400;
const FOLLOWUP_DUE_DAYS = [3, 8, 15]; // days since the first email, per the plan

// Local/test sending: no real SMTP configured yet (SMTP_PASS blank) or EMAIL_TEST_MODE=1 both
// route through Ethereal - nodemailer's free, no-signup fake SMTP service. Nothing actually
// delivers; each send gets a preview URL instead, so the full draft -> send flow can be tested
// for real without risking an email reaching an actual lead. Cached across calls so it reuses
// one disposable inbox instead of registering a new one per send.
let etherealTransport: nodemailer.Transporter | null = null;
async function getTransport() {
  if (e.EMAIL_TEST_MODE === "1" || !e.SMTP_PASS?.trim()) {
    etherealTransport ||= nodemailer.createTransport(await nodemailer.createTestAccount().then((a) => ({
      host: a.smtp.host, port: a.smtp.port, secure: a.smtp.secure, auth: { user: a.user, pass: a.pass },
    })));
    return { tx: etherealTransport, test: true };
  }
  return {
    tx: nodemailer.createTransport({ host: e.SMTP_HOST, port: Number(e.SMTP_PORT || 587), auth: { user: e.SMTP_USER, pass: e.SMTP_PASS } }),
    test: false,
  };
}

export async function sendMail(to: string, subject: string, body: string, report?: string, inReplyTo?: string) {
  const { tx, test } = await getTransport();
  const info = await tx.sendMail({
    from: `${e.FROM_NAME} <${e.FROM_EMAIL || e.SMTP_USER || "test@ethereal.email"}>`,
    replyTo: e.FROM_EMAIL || e.SMTP_USER, to, subject, inReplyTo, references: inReplyTo,
    text: `${body}\n\n--\n${e.FROM_NAME}\n${e.COMPANY}\n${e.BUSINESS_ADDRESS}\nIf you'd rather not hear from me, just reply "unsubscribe".`,
    attachments: report ? [{ filename: "Free_Audit_Report.md", content: report }] : [],
  });
  if (test) console.log(`[EMAIL_TEST_MODE] Nothing was really sent to ${to} - preview: ${nodemailer.getTestMessageUrl(info)}`);
}

export async function recordSend(leadId: number, kind: string) {
  await run("INSERT INTO sends(lead_id,kind,sent_at) VALUES(?,?,?)", [leadId, kind, NOW()]);
  if (!(await getSetting("campaign_start"))) await run("INSERT INTO settings(key,value) VALUES('campaign_start',?) ON CONFLICT(key) DO NOTHING", [String(NOW())]);
}

async function dailyCap() {
  const start = Number(await getSetting("campaign_start", "0"));
  const days = start ? (NOW() - start) / DAY : 0;
  const ramp = days < 7 ? Number(e.RAMP_WEEK1 || 15) : days < 14 ? Number(e.RAMP_WEEK2 || 25) : Number(e.RAMP_STEADY || 40);
  const hardCap = Number(e.DAILY_LIMIT || 0);
  return hardCap > 0 ? Math.min(ramp, hardCap) : ramp;
}

// Central safety gate every outbound send passes through: unsubscribe list, manual pause,
// bounce-triggered auto-pause, the week-by-week volume ramp, and a cooldown between batches.
export async function guard(email: string) {
  if ((await q("SELECT 1 FROM suppress WHERE email=?", [email])).length) throw new Error("Unsubscribed - do not contact");
  if ((await getSetting("manual_pause")) === "1") throw new Error("Sending is manually paused");
  const pausedUntil = Number(await getSetting("paused_until", "0"));
  if (pausedUntil && NOW() < pausedUntil) throw new Error("Paused for safety until " + new Date(pausedUntil * 1000).toLocaleString());
  const cap = await dailyCap();
  const [{ n }] = await q("SELECT COUNT(*) n FROM sends WHERE sent_at>?", [NOW() - DAY]);
  if (Number(n) >= cap) throw new Error(`Daily limit reached (${cap}/day at the current ramp stage)`);
  const batchSize = Number(e.BATCH_SIZE || 5), cooldown = Number(e.BATCH_COOLDOWN_MIN || 15) * 60;
  const [{ m }] = await q("SELECT COUNT(*) m FROM sends WHERE sent_at>?", [NOW() - cooldown]);
  if (Number(m) >= batchSize) throw new Error(`Batch cooldown - wait ${e.BATCH_COOLDOWN_MIN || 15} min before the next batch`);
}

function clean(issue: string) { return issue.replace(/\.$/, "").toLowerCase(); }

// Deterministic templates, no AI call - stage 0 is the first email, 1-3 are the day-3/8/15
// follow-ups from the plan (tip / mockup idea / closing).
function draft(l: any, stage: number) {
  const a = JSON.parse(l.audit_json || "{}");
  const problems = a.problems || [];
  const social = a.tech?.social;
  const booking = e.BOOKING_LINK?.trim();
  const website = e.WEBSITE_URL?.trim();
  const phone = e.CONTACT_PHONE?.trim();
  const contact = [website, phone].filter(Boolean).join(" · ");
  const cta = booking
    ? `\n\nWould a short 15-min call be useful?\n${booking}`
    : contact
      ? `\n\nWould a short call be useful? Reach us here:\n${contact}`
      : "\n\nWould a short call be useful?";

  if (stage === 0) {
    // No website - lead with branding, not a generic site-issues list, and frame it around
    // whatever online presence the social lookup actually found (or didn't).
    if (!l.website) {
      const foundOn = [social?.facebook && "Facebook", social?.instagram && "Instagram"].filter(Boolean).join(" and ");
      const pitch = foundOn
        ? `We'd build you a branded website that matches your ${foundOn} page, so every channel - search, social, word of mouth - leads somewhere consistent.`
        : "We'd set you up with a branded website plus active Facebook/Instagram profiles, so there's finally a consistent, professional presence wherever people look for you.";
      // Only included once "Generate mockup" has actually been run for this lead (a deliberate,
      // separate action - see lib/mockup.ts) and only when APP_URL is set to build a real link.
      const base = e.APP_URL?.trim().replace(/\/$/, "");
      const mockupLine = l.mockup_token && base
        ? `I put together a quick homepage concept so you can see what it'd look like - have a look here:\n${base}/api/mockup/${l.mockup_token}`
        : "No obligation either way - happy to share a couple of quick mockup ideas first.";
      return {
        subject: `A branding idea for ${l.name}`,
        body: [a.hook, pitch, mockupLine].join("\n\n") + cta,
      };
    }
    // The hook already names problems[0]; only add a second line if there's a genuinely new point to make.
    const extra = problems[1] ? `I also noticed ${clean(problems[1].issue)}.` : "";
    const fix = problems[0]?.fix ? ` ${problems[0].fix}` : "";
    return {
      subject: `A quick idea for ${l.name}`,
      body: [a.hook, [extra, fix].filter(Boolean).join(" ").trim(), "I've attached a free mini audit with a few more details."].filter(Boolean).join("\n\n") + cta,
    };
  }
  if (stage === 1) {
    const tip = problems[1]?.fix || problems[0]?.fix || "there are a couple of quick wins worth sharing for your site";
    return { subject: "", body: `Hi,\n\nJust a quick follow-up - one more useful tip: ${tip}` + cta };
  }
  if (stage === 2) {
    return { subject: "", body: `Hi,\n\nI put together a quick idea of what a refreshed homepage could look like for ${l.name} - happy to share it, no obligation.` + cta };
  }
  return { subject: "", body: `Hi,\n\nI'll leave it here for now so I'm not cluttering your inbox. If your situation changes and a website or marketing refresh becomes useful, just reply any time.` };
}

export async function draftLead(l: any) {
  const d = draft(l, 0);
  await q("UPDATE leads SET draft_subject=?, draft_body=?, status='drafted' WHERE id=?", [d.subject, d.body, l.id]);
}

export async function sendDraft(id: number, subject?: string, body?: string) {
  const [l] = await q("SELECT * FROM leads WHERE id=?", [id]);
  if (!l?.email) throw new Error("No email");
  await guard(l.email);
  const s = subject || l.draft_subject, b = body || l.draft_body;
  await sendMail(l.email, s, b, reportMd(l.name, JSON.parse(l.audit_json)));
  await recordSend(id, "first");
  await q("UPDATE leads SET status='contacted', last_contacted=?, first_contacted=?, draft_subject=?, draft_body=? WHERE id=?",
    [NOW(), NOW(), s, b, id]);
}

// Finds contacted leads whose next follow-up is due (day 3-4 / 8-10 / 15 since the first
// email) and drafts it for your approval. Set FOLLOWUP_AUTOSEND=1 once you trust the
// quality to send these straight away instead.
export async function followups() {
  const rows = await q("SELECT * FROM leads WHERE status='contacted' AND followups<? LIMIT 5", [FOLLOWUP_DUE_DAYS.length]);
  let n = 0;
  for (const l of rows) {
    const stage = Number(l.followups) || 0; // about to send follow-up #(stage+1)
    const anchor = Number(l.first_contacted || l.last_contacted || 0);
    if (!anchor || NOW() - anchor < FOLLOWUP_DUE_DAYS[stage] * DAY) continue;
    try {
      const d = draft(l, stage + 1);
      if (e.FOLLOWUP_AUTOSEND === "1") {
        await guard(l.email);
        await sendMail(l.email, "Re: " + l.draft_subject, d.body);
        await recordSend(l.id, `followup${stage + 1}`);
        await q("UPDATE leads SET last_contacted=?, followups=? WHERE id=?", [NOW(), stage + 1, l.id]);
      } else {
        await q("UPDATE leads SET draft_subject=?, draft_body=?, status='followup_ready', next_action=? WHERE id=?",
          ["Re: " + l.draft_subject, d.body, `Follow-up ${stage + 1} ready for review`, l.id]);
      }
      n++;
    } catch {}
  }
  return n;
}

// Sends a follow-up draft sitting in 'followup_ready', once you've reviewed and approved it.
export async function sendFollowup(id: number, subject?: string, body?: string) {
  const [l] = await q("SELECT * FROM leads WHERE id=?", [id]);
  if (!l?.email) throw new Error("No email");
  await guard(l.email);
  const stage = Number(l.followups) || 0;
  const s = subject || l.draft_subject, b = body || l.draft_body;
  await sendMail(l.email, s, b);
  await recordSend(id, `followup${stage + 1}`);
  await q("UPDATE leads SET status='contacted', last_contacted=?, followups=?, next_action=NULL WHERE id=?", [NOW(), stage + 1, id]);
}
