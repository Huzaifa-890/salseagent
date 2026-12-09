"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  LayoutDashboard, Bot, Users, Settings, Moon, Sun, Compass, Mail, MessageSquareText,
  FileText, Trophy, XCircle, CheckCircle2, AlertTriangle, Info, X, Menu, Search, Inbox,
  Eye, EyeOff, Workflow, Rows3, Table2, Columns3, Filter, BarChart3, PieChart as PieChartIcon,
  Clock, RefreshCw, ArrowUpRight, TrendingDown, Activity, Tag, MapPin, ChevronDown, type LucideIcon,
} from "lucide-react";
import {
  ResponsiveContainer, LabelList, Tooltip, BarChart as RBarChart, Bar, YAxis, PieChart, Pie, Cell, Legend,
  AreaChart, Area, CartesianGrid, XAxis,
} from "recharts";
const post = (b: any) => fetch("/api/agent", { method: "POST", body: JSON.stringify(b) }).then((r) => r.json());

const EMAIL_STATUSES = ["drafted", "followup_ready", "proposal_followup_ready", "agreement_ready"];
const EMAIL_SEND_ACTION: Record<string, string> = {
  drafted: "send", followup_ready: "send_followup", proposal_followup_ready: "send_proposal_followup", agreement_ready: "send_agreement",
};
const STATUS_META: Record<string, { label: string; tone: string }> = {
  new: { label: "New", tone: "" },
  no_email: { label: "No email", tone: "danger" },
  audited: { label: "Audited", tone: "info" },
  drafted: { label: "Draft ready", tone: "warn" },
  contacted: { label: "Contacted", tone: "" },
  followup_ready: { label: "Follow-up ready", tone: "warn" },
  interested: { label: "Interested", tone: "success" },
  proposal_draft: { label: "Proposal draft", tone: "accent" },
  proposal_sent: { label: "Proposal sent", tone: "accent" },
  proposal_followup_ready: { label: "Proposal follow-up ready", tone: "warn" },
  agreement_ready: { label: "Agreement ready", tone: "warn" },
  won: { label: "Won", tone: "success" },
  lost: { label: "Lost", tone: "danger" },
  not_interested: { label: "Not interested", tone: "" },
  unsubscribed: { label: "Unsubscribed", tone: "danger" },
  bounced: { label: "Bounced", tone: "danger" },
  skipped: { label: "Skipped", tone: "" },
  unreachable: { label: "Unreachable", tone: "danger" },
};
const TEMPERATURE_META: Record<string, { label: string; tone: string }> = {
  hot: { label: "Hot", tone: "danger" }, warm: { label: "Warm", tone: "warn" }, cold: { label: "Cold", tone: "info" },
};
const NAV: { key: string; label: string; icon: LucideIcon; adminOnly?: boolean }[] = [
  { key: "dashboard", label: "Overview", icon: LayoutDashboard },
  { key: "pipeline", label: "Pipeline", icon: Workflow },
  { key: "leads", label: "Leads", icon: Rows3 },
  { key: "autopilot", label: "Autopilot", icon: Bot },
  { key: "team", label: "Team", icon: Users, adminOnly: true },
  { key: "account", label: "Account", icon: Settings },
];
const PAGE_META: Record<string, { icon: LucideIcon; title: string; description: string }> = {
  dashboard: { icon: LayoutDashboard, title: "Overview", description: "Pipeline health at a glance - stages, status mix, and website quality." },
  pipeline: { icon: Workflow, title: "Pipeline", description: "Source new leads and move pending work through audit, draft, and send." },
  leads: { icon: Rows3, title: "Leads", description: "Every lead you've sourced, searchable and filterable by website and status." },
  autopilot: { icon: Bot, title: "Autopilot", description: "Configure what the agent sources on its own, with no manual input each time." },
  team: { icon: Users, title: "Team", description: "Manage who has dashboard access and what they're allowed to send." },
  account: { icon: Settings, title: "Account", description: "Your login details for this dashboard." },
};

function PageHeader({ tab }: { tab: string }) {
  const meta = PAGE_META[tab];
  if (!meta) return null;
  return (
    <div className="page-header">
      <div className="icon-badge"><meta.icon size={18} /></div>
      <div>
        <h1>{meta.title}</h1>
        <p>{meta.description}</p>
      </div>
    </div>
  );
}
const LEAD_TYPE_OPTIONS = [
  { value: "any", label: "Any lead" },
  { value: "no_website", label: "No website only" },
  { value: "has_website", label: "Has a website" },
  { value: "needs_improvement", label: "Has a website — needs improvement" },
];
const NICHE_SUGGESTIONS = [
  "plumber", "electrician", "dentist", "doctor", "cafe", "restaurant", "hotel", "lawyer",
  "hairdresser", "barber", "mechanic", "accountant", "gym", "vet", "bakery", "painter",
  "roofer", "carpenter", "locksmith", "builder", "landscaper", "physio", "chiropractor",
  "optometrist", "pharmacy", "massage", "spa", "beautician", "nail salon", "tattoo",
  "florist", "jeweller", "bookstore", "clothing store", "butcher", "supermarket", "bicycle",
  "hardware", "furniture", "pet grooming", "car wash", "tyres", "real estate agent",
  "insurance", "architect", "financial advisor", "travel agency", "laundry", "dry cleaner",
  "driving school", "childcare", "photographer",
];
function websiteCategory(l: any): "no_website" | "needs_improvement" | "clean" | "not_checked" {
  if (!l.website) return "no_website";
  if (l.problems) return "needs_improvement";
  if (l.lead_score !== null && l.lead_score !== undefined) return "clean";
  return "not_checked";
}
const WEBSITE_FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "All" },
  { key: "no_website", label: "No website" },
  { key: "needs_improvement", label: "Needs improvement" },
  { key: "clean", label: "Website OK" },
  { key: "not_checked", label: "Not checked yet" },
];
const STAT_DEFS: { key: string; label: string; icon: LucideIcon; suffix?: (s: any) => string }[] = [
  { key: "found", label: "Leads found", icon: Compass },
  { key: "firstEmailsSent", label: "Emails sent", icon: Mail },
  { key: "replied", label: "Replied", icon: MessageSquareText, suffix: (s) => ` (${s.replyRate ?? 0}%)` },
  { key: "proposalsSent", label: "Proposals sent", icon: FileText },
  { key: "won", label: "Won", icon: Trophy },
  { key: "lost", label: "Lost", icon: XCircle },
];
// Fixed status colors (not themed) - same hex in light/dark, always paired with a text label.
const WEBSITE_CHART_COLORS: Record<string, string> = {
  no_website: "#d03b3b", needs_improvement: "#fab219", clean: "#0ca30c",
};

// Resolves CSS custom properties to their actual computed color so SVG charts (which don't all
// reliably accept var(...) in `fill`) stay in sync with the light/dark theme toggle.
function useThemeColors(names: string[]) {
  const key = names.join(",");
  const [colors, setColors] = useState<Record<string, string>>({});
  useEffect(() => {
    function read() {
      const cs = getComputedStyle(document.documentElement);
      const next: Record<string, string> = {};
      names.forEach((n) => { next[n] = cs.getPropertyValue(n).trim(); });
      setColors(next);
    }
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", read);
    return () => { observer.disconnect(); mq.removeEventListener("change", read); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return colors;
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      {label && <div className="chart-tooltip-title">{label}</div>}
      {payload.map((p: any, i: number) => (
        <div className="chart-tooltip-row" key={i}>
          <span className="chart-tooltip-dot" style={{ background: p.payload?.fill || p.color }} />
          <span>{p.name || p.payload?.name || p.payload?.label}</span>
          <strong>{p.value}</strong>
        </div>
      ))}
    </div>
  );
}

// How far each status implies a lead has progressed through the pipeline. "lost" is pinned to
// stage 3 because the UI only offers "Lost" from proposal_sent - every lost lead got that far.
const FUNNEL_RANK: Record<string, number> = {
  new: 0, no_email: 0, audited: 0, drafted: 0, skipped: 0, unreachable: 0,
  contacted: 1, followup_ready: 1, bounced: 1, unsubscribed: 1, not_interested: 1,
  interested: 2, proposal_draft: 2,
  proposal_sent: 3, proposal_followup_ready: 3, agreement_ready: 3, lost: 3,
  won: 4,
};
const FUNNEL_STAGES = ["Found", "Contacted", "Interested", "Proposal sent", "Won"];

// Hand-built so every pixel (rounded tracks, drop-off %, spacing) is under our control -
// recharts' FunnelChart renders blocky trapezoids that are hard to make feel premium.
function PipelineFunnelChart({ leads }: { leads: any[] }) {
  const colors = useThemeColors(["--funnel-1", "--funnel-2", "--funnel-3", "--funnel-4", "--funnel-5"]);
  const fallback = ["#e3a865", "#d48f45", "#c2762e", "#a8551c", "#7e3410"];
  const data = FUNNEL_STAGES.map((name, i) => ({
    name, value: leads.filter((l) => (FUNNEL_RANK[l.status] ?? 0) >= i).length,
    fill: colors[`--funnel-${i + 1}`] || fallback[i],
  }));
  if (!leads.length) return <p className="hint">No data yet.</p>;
  const top = Math.max(1, data[0].value);
  return (
    <div className="funnel">
      {data.map((d, i) => {
        const pct = Math.round((d.value / top) * 100);
        const prev = i > 0 ? data[i - 1].value : null;
        const dropoff = prev && prev > 0 ? Math.round((1 - d.value / prev) * 100) : null;
        return (
          <motion.div className="funnel-stage" key={d.name}
            initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25, delay: i * 0.05, ease: [0.22, 0.9, 0.3, 1] }}>
            <div className="funnel-row">
              <span className="funnel-label">{d.name}</span>
              <span className="funnel-count">{d.value}<span className="funnel-pct">{i === 0 ? "" : ` · ${pct}%`}</span></span>
            </div>
            <div className="funnel-track">
              <div className="funnel-fill" style={{ width: `${Math.max(6, pct)}%`, background: d.fill }} />
            </div>
            {dropoff !== null && dropoff > 0 && (
              <div className="funnel-dropoff"><TrendingDown size={11} /> {dropoff}% drop-off from {data[i - 1].name}</div>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

function StatusBarChart({ data }: { data: { label: string; value: number }[] }) {
  const colors = useThemeColors(["--primary", "--text", "--text-muted", "--surface-2", "--border"]);
  if (!data.length) return <p className="hint">No data yet.</p>;
  return (
    <ResponsiveContainer width="100%" height={300}>
      <RBarChart data={data} margin={{ left: 0, right: 4, top: 20, bottom: data.length > 5 ? 56 : 8 }} barCategoryGap={18}>
        <CartesianGrid vertical={false} stroke={colors["--border"] || "#e0dace"} />
        <XAxis dataKey="label" tick={{ fill: colors["--text-muted"] || "#746b5c", fontSize: 11 }} axisLine={false} tickLine={false}
          interval={0} angle={data.length > 5 ? -35 : 0} textAnchor={data.length > 5 ? "end" : "middle"} height={data.length > 5 ? 70 : 24} />
        <YAxis hide domain={[0, "dataMax"]} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: colors["--surface-2"] || "#efebe3" }} />
        <Bar dataKey="value" fill={colors["--primary"] || "#9a3f12"} radius={[4, 4, 0, 0]} isAnimationActive animationDuration={500} maxBarSize={40}>
          <LabelList dataKey="value" position="top" fill={colors["--text"] || "#19160f"} fontSize={12} fontWeight={700} />
        </Bar>
      </RBarChart>
    </ResponsiveContainer>
  );
}

function WebsiteDonutChart({ data }: { data: { label: string; value: number; color: string }[] }) {
  const colors = useThemeColors(["--text-muted", "--surface"]);
  const total = data.reduce((sum, d) => sum + d.value, 0);
  if (!total) return <p className="hint">No data yet.</p>;
  return (
    <div className="donut-wrap">
      <ResponsiveContainer width="100%" height={280} minWidth={220} minHeight={280}>
        <PieChart>
          <Tooltip content={<ChartTooltip />} />
          <Legend verticalAlign="bottom" height={44} iconType="circle" iconSize={9}
            formatter={(value: string) => <span style={{ color: colors["--text-muted"] || "#746b5c", fontSize: 12 }}>{value}</span>} />
          <Pie data={data} dataKey="value" nameKey="label" innerRadius={64} outerRadius={92} paddingAngle={3} isAnimationActive={false}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.color === "neutral" ? (colors["--text-muted"] || "#746b5c") : d.color} stroke={colors["--surface"] || "#fff"} strokeWidth={2} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="donut-center">
        <span className="n">{total}</span>
        <span className="l">leads</span>
      </div>
    </div>
  );
}

// Real activity over the last 14 days, derived from each lead's own contact timestamps -
// no synthetic data. One series, one hue wash under a 2px line, per the dataviz area-fill spec.
function ActivityTrendChart({ leads }: { leads: any[] }) {
  const colors = useThemeColors(["--primary", "--text-muted", "--border", "--surface"]);
  const days = 14;
  const now = Date.now() / 1000;
  const dayStart = (ts: number) => Math.floor(ts / 86400);
  const todayIdx = dayStart(now);
  const buckets = Array.from({ length: days }, (_, i) => {
    const idx = todayIdx - (days - 1 - i);
    const date = new Date(idx * 86400 * 1000);
    return { idx, label: date.toLocaleDateString(undefined, { month: "short", day: "numeric" }), count: 0 };
  });
  const byIdx = new Map(buckets.map((b) => [b.idx, b]));
  for (const l of leads) {
    for (const ts of [l.first_contacted, l.last_contacted, l.proposal_sent_at]) {
      if (ts && ts > 0) { const b = byIdx.get(dayStart(ts)); if (b) b.count++; }
    }
  }
  const total = buckets.reduce((s, b) => s + b.count, 0);
  if (!total) return <p className="hint">No contact activity in the last {days} days yet.</p>;
  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={buckets} margin={{ left: 4, right: 16, top: 10, bottom: 0 }}>
        <defs>
          <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors["--primary"] || "#9a3f12"} stopOpacity={0.28} />
            <stop offset="100%" stopColor={colors["--primary"] || "#9a3f12"} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={colors["--border"] || "#e0dace"} strokeDasharray="0" />
        <XAxis dataKey="label" tick={{ fill: colors["--text-muted"] || "#746b5c", fontSize: 11 }} axisLine={false} tickLine={false}
          interval={2} />
        <YAxis width={28} allowDecimals={false} domain={[0, maxCount + 1]}
          tick={{ fill: colors["--text-muted"] || "#746b5c", fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: colors["--border"] || "#e0dace" }} />
        <Area type="monotone" dataKey="count" name="Contacts" stroke={colors["--primary"] || "#9a3f12"} strokeWidth={2}
          fill="url(#activityFill)" isAnimationActive={false}
          dot={{ r: 4, strokeWidth: 2, stroke: colors["--surface"] || "#fff", fill: colors["--primary"] || "#9a3f12" }}
          activeDot={{ r: 5, strokeWidth: 2, stroke: colors["--surface"] || "#fff" }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function timeAgo(seconds: number) {
  const diff = Date.now() / 1000 - seconds;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function RecentActivity({ leads }: { leads: any[] }) {
  const recent = leads
    .map((l) => ({ lead: l, at: Math.max(l.last_contacted || 0, l.first_contacted || 0, l.proposal_sent_at || 0) }))
    .filter((r) => r.at > 0)
    .sort((a, b) => b.at - a.at)
    .slice(0, 6);
  if (!recent.length) return <p className="hint">No activity yet - run Find or Autopilot to get started.</p>;
  return (
    <div className="activity-list">
      {recent.map(({ lead, at }) => (
        <div className="activity-row" key={lead.id}>
          <div className="activity-dot" />
          <div className="activity-main">
            <span className="activity-name">{lead.name}</span>
            <StatusBadge status={lead.status} />
          </div>
          <span className="activity-time">{timeAgo(at)}</span>
        </div>
      ))}
    </div>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const current = document.documentElement.getAttribute("data-theme") as "light" | "dark" | null;
    setTheme(current || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  }, []);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("theme", next);
  }
  return <button className="ghost" onClick={toggle} title="Toggle theme">{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>;
}

function StatusBadge({ status, reason }: { status: string; reason?: string | null }) {
  const m = STATUS_META[status] || { label: status, tone: "" };
  return <span className={`badge ${m.tone}`} title={reason || undefined}>{m.label}{reason ? ` - ${reason}` : ""}</span>;
}

function ScorePill({ score }: { score: number | null }) {
  if (score === null || score === undefined) return <span className="hint">-</span>;
  const cls = score >= 7 ? "hi" : score >= 4 ? "mid" : "lo";
  return <span className={`score-pill ${cls}`}>{score}</span>;
}

function TemperaturePill({ temperature }: { temperature: string | null }) {
  if (!temperature || !TEMPERATURE_META[temperature]) return null;
  const m = TEMPERATURE_META[temperature];
  return <span className={`badge ${m.tone}`}>{m.label}</span>;
}

// A pill-styled dropdown matching the chip filters next to it, instead of the browser's bare
// default <select> - a leading icon, custom chevron, and an "active" tint once it's not on "all".
function FilterSelect({
  icon: Icon, value, onChange, active, children,
}: { icon: LucideIcon; value: string; onChange: (v: string) => void; active: boolean; children: React.ReactNode }) {
  return (
    <div className={`select-pill ${active ? "active" : ""}`}>
      <Icon size={14} />
      <select value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
      <ChevronDown size={14} className="chev" />
    </div>
  );
}

function ToastStack({ toasts, dismiss }: { toasts: { id: number; type: string; text: string }[]; dismiss: (id: number) => void }) {
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          <span>{t.type === "success" ? <CheckCircle2 size={16} /> : t.type === "error" ? <AlertTriangle size={16} /> : <Info size={16} />}</span>
          <span>{t.text}</span>
          <button className="close" onClick={() => dismiss(t.id)}><X size={13} /></button>
        </div>
      ))}
    </div>
  );
}

const LOST_REASONS = ["Too expensive", "No reply", "Not interested", "Went with someone else", "Bad timing", "Other"];

// A reason per lost deal, captured at the one moment it's easy to get - right when you mark it
// lost - so patterns (which pitch keeps losing on price vs. silence) show up later instead of
// every lost lead just saying "lost" with no context.
function LostReasonModal({
  lead, busy, onConfirm, onCancel,
}: { lead: { id: number; name: string } | null; busy: boolean; onConfirm: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState(LOST_REASONS[0]);
  if (!lead) return null;
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3>Mark as lost?</h3>
        <p className="hint">{lead.name} will be moved to the Lost status.</p>
        <div className="field">
          <label>Reason (helps spot patterns later)</label>
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            {LOST_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div className="modal-actions">
          <button className="alt" onClick={onCancel}>Cancel</button>
          <button className="danger" disabled={busy} onClick={() => onConfirm(reason)}>{busy && <span className="spinner" />}Confirm</button>
        </div>
      </div>
    </div>
  );
}

function ConfirmModal({ confirm, onCancel }: { confirm: { title: string; body: string; onConfirm: () => void } | null; onCancel: () => void }) {
  if (!confirm) return null;
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3>{confirm.title}</h3>
        <p className="hint">{confirm.body}</p>
        <div className="modal-actions">
          <button className="alt" onClick={onCancel}>Cancel</button>
          <button className="danger" onClick={() => { confirm.onConfirm(); onCancel(); }}>Confirm</button>
        </div>
      </div>
    </div>
  );
}

// Dedicated step-by-step flow for one lead: run its live website audit, see the exact issues
// found, then draft (and review/send) the outreach email - instead of hunting for the right
// bulk action and a collapsed "Review & send" card for each stage.
function AuditDraftModal({
  lead, isAdmin, busy, go, ed, get, onClose,
}: {
  lead: any; isAdmin: boolean; busy: boolean;
  go: (label: string, body: any) => Promise<void>;
  ed: (id: number, k: string, v: string) => void; get: (id: number, k: string, fallback: any) => any;
  onClose: () => void;
}) {
  const [confirmMockup, setConfirmMockup] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!lead) return null;
  const audited = lead.lead_score !== null && lead.lead_score !== undefined;
  let audit: any = null;
  try { audit = lead.audit_json ? JSON.parse(lead.audit_json) : null; } catch {}
  const problems: { issue: string; impact: string; fix: string }[] = audit?.problems || [];
  const social = audit?.tech?.social;
  // Computed from the lead's own website rather than read off stored audit_json - a lead
  // audited before this screenshot field existed would otherwise never show one.
  const screenshot = lead.website ? `https://image.thum.io/get/width/1000/noanimate/${lead.website}` : null;
  const drafted = !!lead.draft_subject || !!lead.draft_body;
  const sendAction = EMAIL_SEND_ACTION[lead.status] || "send";
  const emailStepNum = lead.website ? 2 : 3;

  async function copyDraft() {
    const text = `${get(lead.id, "subject", lead.draft_subject)}\n\n${get(lead.id, "body", lead.draft_body)}`;
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 560, maxHeight: "85vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div>
            <h3 style={{ marginBottom: 2 }}>{lead.name}</h3>
            <p className="hint" style={{ margin: 0 }}>
              {lead.city}{lead.website ? <> · <a href={lead.website} target="_blank" rel="noreferrer">{lead.website.replace(/^https?:\/\//, "")}</a></> : " · no website"}
            </p>
            <p className="hint" style={{ margin: "2px 0 0" }}>
              {lead.phone && <>{lead.phone}</>}
              {lead.phone && lead.address && " · "}
              {lead.address}
              {(lead.phone || lead.address) && (lead.facebook || lead.instagram) && " · "}
              {lead.facebook && <a href={lead.facebook} target="_blank" rel="noreferrer">Facebook</a>}
              {lead.facebook && lead.instagram && " · "}
              {lead.instagram && <a href={lead.instagram} target="_blank" rel="noreferrer">Instagram</a>}
            </p>
          </div>
          <button className="ghost" onClick={onClose} style={{ padding: 6 }}><X size={16} /></button>
        </div>

        {(lead.temperature || lead.est_price || lead.what_to_offer) && (
          <div className="row" style={{ margin: "10px 0 0", gap: 6 }}>
            <TemperaturePill temperature={lead.temperature} />
            {lead.est_price && <span className="badge">{lead.est_price}</span>}
            {lead.email_verified === 1 && <span className="badge success" title="The email's domain has a working mail server">Email verified</span>}
            {lead.email_verified === 0 && <span className="badge danger" title="This domain has no mail server right now - sending here will likely bounce">Email may bounce</span>}
            {lead.abn && (
              <a href={`https://abr.business.gov.au/ABN/View?abn=${lead.abn}`} target="_blank" rel="noreferrer">
                <span className={`badge ${lead.abn_status === "Cancelled" ? "danger" : "success"}`} title={lead.abn_name || ""}>
                  ABN {lead.abn}{lead.abn_status ? ` · ${lead.abn_status}` : ""}
                </span>
              </a>
            )}
          </div>
        )}
        {lead.what_to_offer && <p className="hint" style={{ margin: "6px 0 0" }}>What to offer: {lead.what_to_offer}</p>}
        {lead.sources && (
          <p className="hint" style={{ margin: "4px 0 0" }}>
            Sources: {String(lead.sources).split(",").map((s: string, i: number) => {
              const text = s.trim();
              if (!text) return null;
              const isUrl = /^https?:\/\//i.test(text);
              return <span key={i}>{i > 0 && ", "}{isUrl ? <a href={text} target="_blank" rel="noreferrer">{text.replace(/^https?:\/\//, "")}</a> : text}</span>;
            })}
          </p>
        )}

        <div className="action-card" style={{ marginTop: 14 }}>
          <strong style={{ fontSize: 12.5 }}>1. Website audit</strong>
          {!audited ? (
            <>
              <p className="hint" style={{ margin: "4px 0 2px" }}>Fetches the live site and checks HTTPS, speed, mobile setup, SEO basics and more - with a screenshot and the issues worth raising with the client.</p>
              <button disabled={busy} onClick={() => go("Auditing", { action: "audit", id: lead.id })}>
                {busy && <span className="spinner" />}Run live audit
              </button>
            </>
          ) : (
            <>
              <div className="row" style={{ margin: "2px 0" }}>
                <ScorePill score={lead.lead_score} /><span className="hint">lead score</span>
              </div>
              {audit?.tech?.social && (!audit.tech.social.facebook && !audit.tech.social.instagram ? (
                !lead.website && <p className="hint" style={{ margin: "2px 0 8px" }}>Online presence: none found (no Facebook/Instagram)</p>
              ) : (
                <p className="hint" style={{ margin: "2px 0 8px" }}>
                  {lead.website ? "Social links found on their site" : "Online presence"}: {
                    [audit.tech.social.facebook && <>Facebook (<a href={audit.tech.social.facebook} target="_blank" rel="noreferrer">page</a>)</>,
                      audit.tech.social.instagram && <>Instagram (<a href={audit.tech.social.instagram} target="_blank" rel="noreferrer">page</a>)</>]
                      .filter(Boolean)
                      .map((el, i) => <span key={i}>{i > 0 && ", "}{el}</span>)
                  }
                </p>
              ))}
              {screenshot && (
                <img src={screenshot} alt={`Live screenshot of ${lead.website}`} referrerPolicy="no-referrer"
                  style={{ width: "100%", borderRadius: 8, border: "1px solid var(--border)", margin: "6px 0 10px", display: "block", background: "var(--surface-2)", minHeight: 120 }}
                  onError={(e) => {
                    const img = e.target as HTMLImageElement;
                    img.onerror = null;
                    img.replaceWith(Object.assign(document.createElement("p"), { className: "hint", textContent: "Screenshot unavailable right now - the preview service may be rate-limited or down.", style: "margin: 6px 0 10px" }));
                  }} />
              )}
              {problems.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "4px 0 2px" }}>
                  {problems.map((p, i) => (
                    <div key={i} style={{ background: "var(--surface-2)", borderRadius: 8, padding: "8px 10px", display: "flex", gap: 8 }}>
                      <AlertTriangle size={14} style={{ color: "var(--tone-warning-text)", flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{p.issue}</div>
                        <p className="hint" style={{ margin: "2px 0 0" }}>Why it matters: {p.impact}</p>
                        <p className="hint" style={{ margin: "2px 0 0" }}>Recommended fix: {p.fix}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="hint">No issues found on the quick automated check.</p>}
              <button className="ghost" disabled={busy} onClick={() => go("Re-auditing", { action: "audit", id: lead.id })} style={{ marginTop: 8 }}>
                {busy && <span className="spinner" />}Re-run audit
              </button>
            </>
          )}
        </div>

        {audited && !lead.website && (
          <div className="action-card" style={{ marginTop: 10 }}>
            <strong style={{ fontSize: 12.5 }}>2. Branding mockup</strong>
            <p className="hint" style={{ margin: "4px 0 2px" }}>
              A full homepage concept - hero, services, reviews, gallery, CTA - with a shareable preview link and image. Generated only when you ask for it, nothing runs on its own.
            </p>
            {lead.mockup_token && (
              <>
                {lead.mockup_image ? (
                  <a href={lead.mockup_image} target="_blank" rel="noreferrer">
                    <img src={lead.mockup_image} alt={`Homepage concept for ${lead.name}`}
                      style={{ width: "100%", borderRadius: 8, border: "1px solid var(--border)", margin: "6px 0 8px", display: "block", background: "var(--surface-2)" }} />
                  </a>
                ) : (
                  <p className="hint" style={{ margin: "6px 0" }}>Set APP_URL in .env to get a downloadable image here too - the live page below still works.</p>
                )}
                <p style={{ margin: "0 0 6px" }}>
                  <a href={`/api/mockup/${lead.mockup_token}`} target="_blank" rel="noreferrer">
                    <button type="button" className="ghost"><Eye size={14} />Open live page</button>
                  </a>
                </p>
                {lead.mockup_views > 0 && (
                  <p className="hint" style={{ margin: "0 0 6px" }}>
                    Opened {lead.mockup_views}x{lead.mockup_last_viewed ? `, last seen ${timeAgo(lead.mockup_last_viewed)}` : ""}
                    {lead.mockup_image && " (the thum.io screenshot's own fetch counts as one open, so this starts at 1 even before the lead ever looks at it)"}
                  </p>
                )}
              </>
            )}
            {!confirmMockup ? (
              <button className={lead.mockup_token ? "ghost" : ""} disabled={busy} onClick={() => setConfirmMockup(true)}>
                {busy && <span className="spinner" />}{lead.mockup_token ? "Regenerate mockup" : "Generate mockup"}
              </button>
            ) : (
              <div className="row" style={{ margin: "4px 0 0" }}>
                <span className="hint">Generate a homepage concept for {lead.name}?</span>
                <button disabled={busy} onClick={async () => { setConfirmMockup(false); await go("Generating mockup", { action: "generate_mockup", id: lead.id }); }}>
                  {busy && <span className="spinner" />}Yes, generate
                </button>
                <button className="alt" disabled={busy} onClick={() => setConfirmMockup(false)}>Cancel</button>
              </div>
            )}
          </div>
        )}

        {audited && (
          <div className="action-card" style={{ marginTop: 10 }}>
            <strong style={{ fontSize: 12.5 }}>{emailStepNum}. Email draft</strong>
            {!drafted ? (
              <button disabled={busy} onClick={() => go("Drafting", { action: "draft", id: lead.id })}>
                {busy && <span className="spinner" />}Draft email
              </button>
            ) : (
              <>
                <input defaultValue={lead.draft_subject} onChange={(e) => ed(lead.id, "subject", e.target.value)} />
                <textarea rows={8} defaultValue={lead.draft_body} onChange={(e) => ed(lead.id, "body", e.target.value)} />
                <div className="row">
                  <button className="ghost" disabled={busy} onClick={() => go("Drafting", { action: "draft", id: lead.id })}>Regenerate</button>
                  {lead.email ? (
                    <button disabled={!isAdmin || busy} title={isAdmin ? "" : "Only an admin can send"}
                      onClick={async () => { await go("Sending", { action: sendAction, id: lead.id, subject: get(lead.id, "subject", lead.draft_subject), body: get(lead.id, "body", lead.draft_body) }); onClose(); }}>
                      {busy && <span className="spinner" />}Send
                    </button>
                  ) : (
                    <button className="ghost" onClick={copyDraft}>{copied ? "Copied" : "Copy proposal text"}</button>
                  )}
                </div>
                {!lead.email && (
                  <p className="hint" style={{ margin: "6px 0 0" }}>
                    No resolved email - copy the text above and send it yourself{social?.facebook || social?.instagram ? " via their " : ""}
                    {social?.facebook && <> <a href={social.facebook} target="_blank" rel="noreferrer">Facebook</a></>}
                    {social?.facebook && social?.instagram && " or "}
                    {social?.instagram && <> <a href={social.instagram} target="_blank" rel="noreferrer">Instagram</a></>}
                    {!social?.facebook && !social?.instagram ? " wherever you can reach them." : "."}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PasswordField({ label, value, onChange, minLength }: { label: string; value: string; onChange: (v: string) => void; minLength?: number }) {
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label>{label}</label>
      <div className="password-field">
        <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} minLength={minLength} required />
        <button type="button" className="toggle-visibility" tabIndex={-1} onClick={() => setShow((s) => !s)} title={show ? "Hide" : "Show"}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

function AccountPanel({ me, onToast }: { me: { email: string; role: string } | null; onToast: (type: string, text: string) => void }) {
  const [current, setCurrent] = useState(""), [next, setNext] = useState(""), [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== confirm) { setMsg("Error: new passwords don't match"); return onToast("error", "New passwords don't match"); }
    setBusy(true); setMsg("");
    const r = await fetch("/api/auth/password", { method: "POST", body: JSON.stringify({ currentPassword: current, newPassword: next }) });
    const d = await r.json();
    setBusy(false);
    if (r.ok) {
      setMsg("Password updated."); setCurrent(""); setNext(""); setConfirm("");
      onToast("success", "Password updated");
    } else {
      setMsg("Error: " + d.error);
      onToast("error", d.error);
    }
  }

  return (
    <div className="panel" style={{ maxWidth: 420 }}>
      <p className="hint">{me?.email} · <span className="badge">{me?.role}</span></p>
      <form onSubmit={submit}>
        <PasswordField label="Current password" value={current} onChange={setCurrent} />
        <PasswordField label="New password" value={next} onChange={setNext} minLength={8} />
        <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} />
        {msg && <p className={msg.startsWith("Error") ? "error-text" : "hint"}>{msg}</p>}
        <button type="submit" disabled={busy} style={{ marginTop: 6 }}>
          {busy && <span className="spinner" />}{busy ? "Updating..." : "Update password"}
        </button>
      </form>
    </div>
  );
}

export default function Home() {
  const [leads, setLeads] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({});
  const [settings, setSettings] = useState<any>({});
  const [me, setMe] = useState<{ email: string; role: string } | null>(null);
  const [team, setTeam] = useState<any[]>([]);
  const [invites, setInvites] = useState<any[]>([]);
  const [inviteRole, setInviteRole] = useState("staff");
  const [copiedInvite, setCopiedInvite] = useState<number | null>(null);
  const [niche, setNiche] = useState(""), [city, setCity] = useState(""), [msg, setMsg] = useState("");
  const [howMany, setHowMany] = useState(10), [leadType, setLeadType] = useState("any");
  const [highQuality, setHighQuality] = useState(true);
  const [edits, setEdits] = useState<Record<number, any>>({});
  const [tab, setTab] = useState("dashboard");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [websiteFilter, setWebsiteFilter] = useState("all");
  const [nicheFilter, setNicheFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [tempFilter, setTempFilter] = useState("all");
  const [leadsView, setLeadsView] = useState<"list" | "board">("list");
  const [page, setPage] = useState(1);
  const LEADS_PER_PAGE = 10;
  const [toasts, setToasts] = useState<{ id: number; type: string; text: string }[]>([]);
  const [confirm, setConfirm] = useState<{ title: string; body: string; onConfirm: () => void } | null>(null);
  const [lostFor, setLostFor] = useState<{ id: number; name: string } | null>(null);
  const [inspectId, setInspectId] = useState<number | null>(null);
  const [showAllLeads, setShowAllLeads] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkField, setBulkField] = useState("status");
  const [bulkValue, setBulkValue] = useState("");

  function toast(type: string, text: string) {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }
  function dismissToast(id: number) { setToasts((t) => t.filter((x) => x.id !== id)); }

  const load = async () => {
    const d = await (await fetch("/api/agent")).json();
    setLeads(d.leads || []); setStats(d.stats || {}); setSettings(d.settings || {});
  };
  const loadTeam = async () => {
    const r = await fetch("/api/users");
    if (r.ok) setTeam((await r.json()).users || []);
  };
  const loadInvites = async () => {
    const r = await fetch("/api/invites");
    if (r.ok) setInvites((await r.json()).invites || []);
  };
  async function generateInvite() {
    const r = await fetch("/api/invites", { method: "POST", body: JSON.stringify({ role: inviteRole }) });
    const d = await r.json();
    if (r.ok) { toast("success", "Invite link created"); loadInvites(); } else toast("error", d.error);
  }
  async function copyInvite(id: number, code: string) {
    const link = `${window.location.origin}/signup?code=${code}`;
    try { await navigator.clipboard.writeText(link); setCopiedInvite(id); setTimeout(() => setCopiedInvite(null), 2000); } catch {}
  }
  async function revokeInvite(id: number) {
    const r = await fetch("/api/invites", { method: "DELETE", body: JSON.stringify({ id }) });
    if (r.ok) { toast("success", "Invite revoked"); loadInvites(); }
  }
  useEffect(() => {
    (async () => {
      await load();
      setLoading(false);
    })();
    fetch("/api/auth").then((r) => r.json()).then((d) => { setMe(d.user || null); if (d.user?.role === "admin") { loadTeam(); loadInvites(); } });
  }, []);
  const isAdmin = me?.role === "admin";
  useEffect(() => { setPage(1); }, [search, statusFilter, websiteFilter, nicheFilter, cityFilter, tempFilter, leadsView]);

  // "find" and "import" return {added, duplicates, matched?, found?} - spell out why the
  // added count can land below what was requested instead of dumping raw JSON on the user.
  function describeLeadResult(r: any): string {
    const parts = [`Added ${r.added} new lead${r.added === 1 ? "" : "s"}`];
    if (r.duplicates > 0) parts.push(`${r.duplicates} already in your list`);
    if (typeof r.found === "number" && r.matched < r.found) parts.push(`${r.found} businesses found nearby, ${r.matched} matched your filters`);
    return parts.join(" - ");
  }

  async function go(label: string, body: any, loop = false) {
    setBusy(true); setMsg(label + "...");
    try {
      let r: any;
      do {
        r = await post(body);
        if (r.error) { setMsg("Error: " + r.error); toast("error", r.error); return; }
        await load();
      } while (loop && r.done > 0);
      if ((body.action === "find" || body.action === "import") && typeof r.added === "number") {
        setMsg(describeLeadResult(r));
        toast(r.added > 0 ? "success" : "info", describeLeadResult(r));
      } else {
        setMsg(label + " done " + JSON.stringify(r));
        toast("success", label + " complete");
      }
    } finally {
      setBusy(false);
    }
  }
  const ed = (id: number, k: string, v: string) => setEdits({ ...edits, [id]: { ...edits[id], [k]: v } });
  const get = (id: number, k: string, fallback: any) => (edits[id]?.[k] !== undefined ? edits[id][k] : fallback);

  async function logout() {
    await fetch("/api/auth", { method: "DELETE" });
    window.location.href = "/login";
  }
  async function addTeamMember() {
    const email = get(-2, "email", ""), password = get(-2, "password", "");
    if (!email || !password) return toast("error", "Email and password are required");
    const r = await fetch("/api/users", {
      method: "POST",
      body: JSON.stringify({ email, password, role: get(-2, "role", "staff") }),
    });
    const d = await r.json();
    if (r.ok) { setMsg("Team member added"); toast("success", "Team member added"); setEdits({ ...edits, [-2]: {} }); loadTeam(); }
    else { setMsg("Error: " + d.error); toast("error", d.error); }
  }
  function toggleSelect(id: number) {
    setSelectedIds((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  function toggleSelectAllOnPage() {
    const pageIds = pagedLeads.map((l) => l.id);
    const allSelected = pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((s) => {
      const next = new Set(s);
      pageIds.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  }
  function confirmBulkDelete() {
    const n = selectedIds.size;
    setConfirm({
      title: `Delete ${n} lead${n === 1 ? "" : "s"}?`,
      body: "Permanently removes them and their send history everywhere in the app. This can't be undone.",
      onConfirm: async () => {
        await go("Deleting", { action: "bulk_delete", ids: Array.from(selectedIds) });
        setSelectedIds(new Set());
      },
    });
  }
  async function applyBulkEdit() {
    if (!bulkValue.trim() && bulkField !== "notes") return toast("error", "Enter a value to apply");
    await go("Updating", { action: "bulk_update", ids: Array.from(selectedIds), field: bulkField, value: bulkValue });
    setSelectedIds(new Set());
    setBulkValue("");
  }
  function confirmDeleteLead(l: any) {
    setConfirm({
      title: "Delete this lead?",
      body: `Permanently removes ${l.name} and its send history everywhere in the app. This can't be undone.`,
      onConfirm: () => go("Deleting", { action: "delete", id: l.id }),
    });
  }
  function confirmRemoveTeamMember(u: any) {
    setConfirm({
      title: "Remove team member?",
      body: `This immediately revokes dashboard access for ${u.email}.`,
      onConfirm: async () => {
        const r = await fetch("/api/users", { method: "DELETE", body: JSON.stringify({ id: u.id }) });
        const d = await r.json();
        if (r.ok) { toast("success", "Removed " + u.email); loadTeam(); }
        else toast("error", d.error);
      },
    });
  }

  const paused = settings.manual_pause === "1" || (Number(settings.paused_until) > Date.now() / 1000);

  function go_to(key: string) { setTab(key); setDrawerOpen(false); }

  function openInList(l: any) {
    setLeadsView("list");
    setStatusFilter("all");
    setNicheFilter("all");
    setCityFilter("all");
    setTempFilter("all");
    setSearch(l.name);
  }

  const matchesSearch = (l: any) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (l.name || "").toLowerCase().includes(q) || (l.email || "").toLowerCase().includes(q) || (l.city || "").toLowerCase().includes(q);
  };
  const matchesNiche = (l: any) => nicheFilter === "all" || l.niche === nicheFilter;
  const matchesCity = (l: any) => cityFilter === "all" || l.city === cityFilter;
  const matchesTemp = (l: any) => tempFilter === "all" || l.temperature === tempFilter;
  const visibleLeads = leads.filter((l) => {
    if (statusFilter !== "all" && l.status !== statusFilter) return false;
    if (websiteFilter !== "all" && websiteCategory(l) !== websiteFilter) return false;
    if (!matchesNiche(l) || !matchesCity(l) || !matchesTemp(l)) return false;
    return matchesSearch(l);
  });
  // Board view groups by status itself, so it only applies the website/niche/city/temperature + search filters.
  const boardLeads = leads.filter((l) =>
    (websiteFilter === "all" || websiteCategory(l) === websiteFilter) && matchesNiche(l) && matchesCity(l) && matchesTemp(l) && matchesSearch(l));
  const statusChips = ["all", ...Array.from(new Set(leads.map((l) => l.status))).filter(Boolean)];
  const nicheChips = ["all", ...Array.from(new Set(leads.map((l) => l.niche))).filter(Boolean).sort()];
  const cityChips = ["all", ...Array.from(new Set(leads.map((l) => l.city))).filter(Boolean).sort()];
  const tempChips = ["all", ...["hot", "warm", "cold"].filter((t) => leads.some((l) => l.temperature === t))];
  const boardColumns = Object.keys(STATUS_META).filter((s) => boardLeads.some((l) => l.status === s));
  const totalPages = Math.max(1, Math.ceil(visibleLeads.length / LEADS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pagedLeads = showAllLeads ? visibleLeads : visibleLeads.slice((currentPage - 1) * LEADS_PER_PAGE, currentPage * LEADS_PER_PAGE);

  const statusChartData = statusChips.filter((s) => s !== "all")
    .map((s) => ({ label: STATUS_META[s]?.label || s, value: leads.filter((l) => l.status === s).length }))
    .sort((a, b) => b.value - a.value);
  const websiteChartData = WEBSITE_FILTERS.filter((f) => f.key !== "all")
    .map((f) => ({ label: f.label, value: leads.filter((l) => websiteCategory(l) === f.key).length, color: WEBSITE_CHART_COLORS[f.key] || "neutral" }));

  function renderActions(l: any) {
    return (
      <>
        {EMAIL_STATUSES.includes(l.status) && (
          <details className="action-card"><summary>Review &amp; send</summary>
            <input defaultValue={l.draft_subject} onChange={(e) => ed(l.id, "subject", e.target.value)} />
            <textarea rows={9} defaultValue={l.draft_body} onChange={(e) => ed(l.id, "body", e.target.value)} />
            <div className="row">
              <button disabled={!isAdmin || busy} title={isAdmin ? "" : "Only an admin can send"}
                onClick={() => go("Sending", { action: EMAIL_SEND_ACTION[l.status], id: l.id, subject: get(l.id, "subject", l.draft_subject), body: get(l.id, "body", l.draft_body) })}>
                {busy && <span className="spinner" />}Send
              </button>
              <button className="alt" disabled={busy} onClick={() => go("Skipping", { action: "skip", id: l.id })}>Skip</button>
            </div></details>
        )}

        {l.status === "interested" && (
          <details className="action-card"><summary>Collect needs &amp; draft proposal</summary>
            <input placeholder="Pages (e.g. Home, About, Contact)" onChange={(e) => ed(l.id, "pages", e.target.value)} />
            <input placeholder="Features (e.g. booking form, gallery)" onChange={(e) => ed(l.id, "features", e.target.value)} />
            <input placeholder="Budget range" onChange={(e) => ed(l.id, "budget", e.target.value)} />
            <input placeholder="Timeline" onChange={(e) => ed(l.id, "timeline", e.target.value)} />
            <button disabled={busy} onClick={() => go("Drafting proposal", { action: "draft_proposal", id: l.id, ...edits[l.id] })}>
              {busy && <span className="spinner" />}Draft proposal
            </button>
          </details>
        )}

        {l.status === "proposal_draft" && (
          <div className="action-card">
            <input defaultValue={l.proposal_price} onChange={(e) => ed(l.id, "price", e.target.value)} placeholder="Price" />
            <textarea rows={9} defaultValue={l.proposal_text} onChange={(e) => ed(l.id, "text", e.target.value)} />
            <button disabled={!isAdmin || busy} title={isAdmin ? "" : "Only an admin can send"}
              onClick={() => go("Sending proposal", { action: "send_proposal", id: l.id, text: get(l.id, "text", l.proposal_text), price: get(l.id, "price", l.proposal_price) })}>
              {busy && <span className="spinner" />}Send proposal
            </button>
          </div>
        )}

        {l.status === "proposal_sent" && (
          <div className="row">
            <button disabled={busy} onClick={() => go("Marking won", { action: "won", id: l.id })}>Won</button>
            <button className="alt" disabled={busy} onClick={() => setLostFor({ id: l.id, name: l.name })}>Lost</button>
          </div>
        )}

        {isAdmin && (
          <div className="row">
            <button className="alt" disabled={busy} onClick={() => confirmDeleteLead(l)}>Delete lead</button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${drawerOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-badge">IR</div>
          <div className="brand-text"><h1>IT Reliable</h1><span className="sub">Sales Agent</span></div>
        </div>
        <nav>
          {NAV.filter((n) => !n.adminOnly || isAdmin).map((n) => (
            <button key={n.key} className={`nav-item ${tab === n.key ? "active" : ""}`} onClick={() => go_to(n.key)}>
              {tab === n.key && <motion.span className="nav-item-pill" layoutId="nav-item-pill" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <n.icon size={16} /><span>{n.label}{n.key === "leads" && leads.length > 0 && ` (${leads.length})`}</span>
            </button>
          ))}
        </nav>
        {!loading && leads.length > 0 && (
          <div className="sidebar-stats">
            <div className="sidebar-stat"><span className="n">{leads.length}</span><span className="l">Leads</span></div>
            <div className="sidebar-stat"><span className="n">{stats.won ?? 0}</span><span className="l">Won</span></div>
            <div className="sidebar-stat"><span className="n">{Math.max(0, leads.length - (stats.won ?? 0) - (stats.lost ?? 0))}</span><span className="l">Pending</span></div>
          </div>
        )}
        <div className="sidebar-footer">
          {me && <p className="hint">{me.email}<br /><span className="badge">{me.role}</span>{paused && <span className="badge danger" style={{ marginLeft: 6 }}>PAUSED</span>}</p>}
          <button className="alt" style={{ width: "100%" }} onClick={logout}>Logout</button>
        </div>
      </aside>
      {drawerOpen && <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />}

      <div className="main-col">
        <div className="topbar">
          <button className="hamburger" onClick={() => setDrawerOpen(true)}><Menu size={18} /></button>
          <div style={{ flex: 1 }} />
          {paused && <span className="badge danger">PAUSED</span>}
          <ThemeToggle />
        </div>

        <div className="wrap">
          <PageHeader tab={tab} />
          <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16, ease: [0.22, 0.9, 0.3, 1] }}>
          {(tab === "dashboard" || tab === "pipeline" || tab === "leads") && loading && (
            <>
              <div className="stat-grid">
                {STAT_DEFS.map((s) => <div className="stat-card skeleton skeleton-stat" key={s.key} />)}
              </div>
              <div className="panel skeleton" style={{ height: 120 }} />
              <div className="card" style={{ padding: 16 }}>
                {[1, 2, 3, 4].map((i) => <div className="skeleton skeleton-row" key={i} />)}
              </div>
            </>
          )}

          {tab === "dashboard" && !loading && (<>
                <motion.div className="stat-grid" initial="hidden" animate="show"
                  variants={{ hidden: {}, show: { transition: { staggerChildren: 0.045 } } }}>
                  {STAT_DEFS.map((s) => (
                    <motion.div className="stat-card" key={s.key}
                      variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                      transition={{ duration: 0.22, ease: [0.22, 0.9, 0.3, 1] }}>
                      <div className="icon"><s.icon size={18} /></div>
                      <div className="meta">
                        <div className="n">{stats[s.key] ?? 0}</div>
                        <div className="l">{s.label}{s.suffix ? s.suffix(stats) : ""}</div>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>

                <div className="dash-grid">
                  <div className="panel">
                    <h3><Filter size={15} />Pipeline funnel</h3>
                    <PipelineFunnelChart leads={leads} />
                    <p className="hint" style={{ marginTop: 10 }}>Based on each lead's current status - "Lost" leads are counted through Proposal sent, since that's the only stage the app lets you mark a lead Lost from.</p>
                  </div>
                  <div className="panel">
                    <h3><Clock size={15} />Recent activity</h3>
                    <RecentActivity leads={leads} />
                  </div>
                </div>

                <div className="panel">
                  <h3><Activity size={15} />Contact activity, last 14 days</h3>
                  <ActivityTrendChart leads={leads} />
                </div>

                <div className="chart-grid">
                  <div className="panel">
                    <h3><BarChart3 size={15} />Leads by status</h3>
                    <StatusBarChart data={statusChartData} />
                  </div>
                  <div className="panel">
                    <h3><PieChartIcon size={15} />Website quality breakdown</h3>
                    <WebsiteDonutChart data={websiteChartData} />
                  </div>
                </div>
              </>)}

          {tab === "pipeline" && !loading && (
                <div className="panel">
                  <h3><Search size={15} />Find leads</h3>
                  <div className="row">
                    <input list="niche-suggestions" placeholder="Niche (e.g. plumber)" value={niche} onChange={(e) => setNiche(e.target.value)} />
                    <datalist id="niche-suggestions">
                      {NICHE_SUGGESTIONS.map((n) => <option key={n} value={n} />)}
                    </datalist>
                    <input placeholder="City (e.g. Sydney)" value={city} onChange={(e) => setCity(e.target.value)} />
                    <input type="number" min={1} max={20} placeholder="How many" value={howMany}
                      onChange={(e) => setHowMany(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                      style={{ maxWidth: 100 }} title="How many leads to fetch" />
                    <select value={leadType} onChange={(e) => setLeadType(e.target.value)} style={{ maxWidth: 260 }} title="What kind of lead to look for">
                      {LEAD_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      <input type="checkbox" style={{ width: "auto", margin: 0 }} checked={highQuality} onChange={(e) => setHighQuality(e.target.checked)} />
                      High quality only
                    </label>
                    <button disabled={busy} onClick={() => go("Finding leads", { action: "find", niche, city, limit: howMany, leadType, highQuality })}>
                      {busy && <span className="spinner" />}Find (manual)
                    </button>
                    <button disabled={busy} onClick={() => go("Running autopilot", { action: "autopilot" })}>
                      {busy && <span className="spinner" />}Run autopilot now
                    </button>
                  </div>
                  <p className="hint">"Needs improvement" audits each candidate site on the fly and only keeps the ones with real issues. "High quality only" additionally requires a resolved email (so it can actually be contacted) and a strong score - phone/reviews boost the score when present but aren't required. No filter can guarantee a sale, but this narrows it to the most contactable, promising matches. Both can take a little longer than a plain search.</p>

                  <h3 style={{ marginTop: 18 }}><RefreshCw size={15} />Process pending leads</h3>
                  <div className="row">
                    <button className="alt" disabled={busy} onClick={() => go("Auditing", { action: "audit" }, true)}>Audit pending</button>
                    <button className="alt" disabled={busy} onClick={() => go("Drafting", { action: "draft" }, true)}>Draft pending</button>
                    <button className="alt" disabled={busy} onClick={() => go("Checking replies", { action: "replies" })}>Check replies</button>
                    {paused
                      ? <button disabled={busy} onClick={() => go("Resuming", { action: "resume" })}>Resume sending</button>
                      : <button className="alt" disabled={busy} onClick={() => go("Pausing", { action: "pause" })}>Pause sending</button>}
                    <a href="/api/export"><button className="alt" type="button">Export CRM CSV</button></a>
                  </div>
                  <details className="action-card">
                    <summary>Import leads from CSV</summary>
                    <p className="hint">For leads you collected by hand (e.g. browsing Google Maps). Columns required: name, website, email, phone, city, niche.</p>
                    <textarea rows={6} placeholder="name,website,email,phone,city,niche" onChange={(e) => ed(-3, "csv", e.target.value)} />
                    <button disabled={busy} onClick={() => go("Importing CSV", { action: "import", csv: get(-3, "csv", "") })}>Import</button>
                  </details>
                  <p className="msg">{busy && <span className="spinner" style={{ marginRight: 6 }} />}{msg}</p>
                </div>
              )}

          {tab === "leads" && !loading && (<>
              <div className="toolbar">
                <div className="search-input">
                  <span className="icn"><Search size={14} /></span>
                  <input placeholder="Search by name, email or city…" value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
                <div className="view-toggle">
                  <button className={leadsView === "list" ? "active" : ""} onClick={() => setLeadsView("list")}><Table2 size={14} />List</button>
                  <button className={leadsView === "board" ? "active" : ""} onClick={() => setLeadsView("board")}><Columns3 size={14} />Board</button>
                </div>
                <a href={`/api/export?${new URLSearchParams({
                  status: statusFilter, website: websiteFilter, niche: nicheFilter, city: cityFilter, temperature: tempFilter, search,
                })}`}>
                  <button className="alt" type="button" title="Exports only the leads matching the filters currently applied below">
                    Export filtered CSV
                  </button>
                </a>
              </div>
              <div className="toolbar">
                <span className="hint" style={{ minWidth: 68 }}>Website:</span>
                <div className="chip-group">
                  {WEBSITE_FILTERS.map((f) => (
                    <button key={f.key} className={`chip ${websiteFilter === f.key ? "active" : ""}`} onClick={() => setWebsiteFilter(f.key)}>
                      {f.label}
                      {f.key !== "all" && ` (${leads.filter((x) => websiteCategory(x) === f.key).length})`}
                    </button>
                  ))}
                </div>
              </div>
              {tempChips.length > 2 && (
                <div className="toolbar">
                  <span className="hint" style={{ minWidth: 68 }}>Priority:</span>
                  <div className="chip-group">
                    {tempChips.map((t) => (
                      <button key={t} className={`chip ${tempFilter === t ? "active" : ""}`} onClick={() => setTempFilter(t)}>
                        {t === "all" ? "All" : TEMPERATURE_META[t]?.label || t}
                        {t !== "all" && ` (${leads.filter((x) => x.temperature === t).length})`}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(nicheChips.length > 2 || cityChips.length > 2) && (
                <div className="toolbar">
                  {nicheChips.length > 2 && (
                    <FilterSelect icon={Tag} value={nicheFilter} onChange={setNicheFilter} active={nicheFilter !== "all"}>
                      {nicheChips.map((n) => (
                        <option key={n} value={n}>
                          {n === "all" ? "All categories" : n}
                          {n !== "all" ? ` (${leads.filter((x) => x.niche === n).length})` : ""}
                        </option>
                      ))}
                    </FilterSelect>
                  )}
                  {cityChips.length > 2 && (
                    <FilterSelect icon={MapPin} value={cityFilter} onChange={setCityFilter} active={cityFilter !== "all"}>
                      {cityChips.map((c) => (
                        <option key={c} value={c}>
                          {c === "all" ? "All cities" : c}
                          {c !== "all" ? ` (${leads.filter((x) => x.city === c).length})` : ""}
                        </option>
                      ))}
                    </FilterSelect>
                  )}
                </div>
              )}
              {leadsView === "list" && (
                <div className="toolbar">
                  <span className="hint" style={{ minWidth: 68 }}>Status:</span>
                  <div className="chip-group">
                    {statusChips.map((s) => (
                      <button key={s} className={`chip ${statusFilter === s ? "active" : ""}`} onClick={() => setStatusFilter(s)}>
                        {s === "all" ? "All" : (STATUS_META[s]?.label || s)}
                        {s !== "all" && ` (${leads.filter((x) => x.status === s).length})`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {leadsView === "board" ? (
                boardColumns.length === 0 ? (
                  <div className="card">
                    <div className="empty-state">
                      <div className="icon"><Inbox size={32} /></div>
                      <p>{leads.length === 0
                        ? <>No leads yet — try <b>Find (manual)</b> or <b>Run autopilot now</b> on the Pipeline tab to get started.</>
                        : "No leads match your search or filter."}</p>
                    </div>
                  </div>
                ) : (
                  <div className="board">
                    {boardColumns.map((s) => {
                      const colLeads = boardLeads.filter((l) => l.status === s);
                      const tone = STATUS_META[s]?.tone || "";
                      const toneVar = tone === "success" ? "--tone-success-text" : tone === "warn" ? "--tone-warning-text"
                        : tone === "danger" ? "--tone-danger-text" : tone === "info" ? "--tone-info-text"
                        : tone === "accent" ? "--tone-accent-text" : "--tone-neutral-text";
                      return (
                        <div className="board-col" key={s}>
                          <div className="board-col-head">
                            <span className="board-col-title"><span className="board-col-dot" style={{ background: `var(${toneVar})` }} />{STATUS_META[s]?.label || s}</span>
                            <span className="board-col-count">{colLeads.length}</span>
                          </div>
                          <div className="board-col-body">
                            {colLeads.map((l) => (
                              <div className="board-card" key={l.id}>
                                <div className="board-card-top">
                                  <span className="board-card-name">{l.name}</span>
                                  <ScorePill score={l.lead_score} />
                                </div>
                                <div className="board-card-meta">{l.city}{l.rating ? ` · ★${l.rating}` : ""} <TemperaturePill temperature={l.temperature} /></div>
                                {l.email && <div className="board-card-email"><Mail size={11} />{l.email}</div>}
                                <button className="board-card-action" onClick={() => openInList(l)}>
                                  Open <ArrowUpRight size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : visibleLeads.length === 0 ? (
                <div className="card">
                  <div className="empty-state">
                    <div className="icon"><Inbox size={32} /></div>
                    <p>{leads.length === 0
                      ? <>No leads yet — try <b>Find (manual)</b> or <b>Run autopilot now</b> on the Pipeline tab to get started.</>
                      : "No leads match your search or filter."}</p>
                  </div>
                </div>
              ) : (<>
                {selectedIds.size > 0 && (
                  <div className="toolbar bulk-toolbar">
                    <span className="hint">{selectedIds.size} selected</span>
                    <select style={{ width: "auto" }} value={bulkField} onChange={(e) => { setBulkField(e.target.value); setBulkValue(""); }}>
                      <option value="status">Status</option>
                      <option value="niche">Niche</option>
                      <option value="city">City</option>
                      <option value="temperature">Priority</option>
                      <option value="notes">Notes</option>
                    </select>
                    {bulkField === "status" ? (
                      <select style={{ width: "auto" }} value={bulkValue} onChange={(e) => setBulkValue(e.target.value)}>
                        <option value="">Choose...</option>
                        {Object.keys(STATUS_META).map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                      </select>
                    ) : bulkField === "temperature" ? (
                      <select style={{ width: "auto" }} value={bulkValue} onChange={(e) => setBulkValue(e.target.value)}>
                        <option value="">Choose...</option>
                        <option value="hot">Hot</option>
                        <option value="warm">Warm</option>
                        <option value="cold">Cold</option>
                      </select>
                    ) : (
                      <input style={{ width: "auto", minWidth: 150 }} value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} placeholder={`New ${bulkField}`} />
                    )}
                    <button disabled={busy} onClick={applyBulkEdit}>Apply to {selectedIds.size}</button>
                    {isAdmin && <button className="alt" disabled={busy} onClick={confirmBulkDelete}>Delete {selectedIds.size}</button>}
                    <button className="ghost" disabled={busy} onClick={() => setSelectedIds(new Set())}>Clear</button>
                  </div>
                )}
                <div className="table-wrap card">
                  <table><thead><tr>
                    <th><input type="checkbox" style={{ width: "auto", margin: 0 }} checked={pagedLeads.length > 0 && pagedLeads.every((l) => selectedIds.has(l.id))} onChange={toggleSelectAllOnPage} /></th>
                    <th>Business</th><th>Email</th><th>Phone</th><th>Score</th><th>Priority</th><th>Status</th><th>Next action</th><th></th></tr></thead><tbody>
                    {pagedLeads.map((l) => (<tr key={l.id}>
                      <td><input type="checkbox" style={{ width: "auto", margin: 0 }} checked={selectedIds.has(l.id)} onChange={() => toggleSelect(l.id)} /></td>
                      <td>{l.name}<br /><small className="hint">{l.city} {l.rating ? "★" + l.rating : ""}</small></td>
                      <td>{l.email || "-"}</td>
                      <td>{l.phone || "-"}</td>
                      <td><ScorePill score={l.lead_score} /></td>
                      <td><TemperaturePill temperature={l.temperature} /></td>
                      <td><StatusBadge status={l.status} reason={l.lost_reason} /></td>
                      <td><small className="hint">{l.next_action || ""}</small></td>
                      <td>
                        <button className="ghost" title="Audit website & draft email" onClick={() => setInspectId(l.id)} style={{ marginBottom: 6 }}>
                          <Eye size={14} />Audit &amp; draft
                        </button>
                        {renderActions(l)}
                      </td>
                    </tr>))}
                  </tbody></table>
                </div>

                <div className="lead-cards">
                  {pagedLeads.map((l) => (
                    <div className="lead-card" key={l.id}>
                      <div className="lc-top">
                        <input type="checkbox" checked={selectedIds.has(l.id)} onChange={() => toggleSelect(l.id)} style={{ width: "auto", margin: 0, marginRight: 8 }} />
                        <div>
                          <div className="lc-name">{l.name}</div>
                          <div className="lc-meta">{l.city} {l.rating ? "★" + l.rating : ""}</div>
                        </div>
                        <ScorePill score={l.lead_score} />
                      </div>
                      <div className="lc-row"><span className="hint">Email</span><span>{l.email || "-"}</span></div>
                      {l.phone && <div className="lc-row"><span className="hint">Phone</span><span>{l.phone}</span></div>}
                      {l.address && <div className="lc-row"><span className="hint">Address</span><span>{l.address}</span></div>}
                      {(l.facebook || l.instagram) && (
                        <div className="lc-row"><span className="hint">Social</span><span>
                          {l.facebook && <a href={l.facebook} target="_blank" rel="noreferrer">Facebook</a>}
                          {l.facebook && l.instagram && " · "}
                          {l.instagram && <a href={l.instagram} target="_blank" rel="noreferrer">Instagram</a>}
                        </span></div>
                      )}
                      {l.temperature && <div className="lc-row"><span className="hint">Priority</span><TemperaturePill temperature={l.temperature} /></div>}
                      <div className="lc-row"><span className="hint">Status</span><StatusBadge status={l.status} reason={l.lost_reason} /></div>
                      {l.next_action && <div className="lc-row"><span className="hint">Next</span><span>{l.next_action}</span></div>}
                      <div style={{ marginTop: 8 }}>
                        <button className="ghost" title="Audit website & draft email" onClick={() => setInspectId(l.id)} style={{ marginBottom: 6 }}>
                          <Eye size={14} />Audit &amp; draft
                        </button>
                        {renderActions(l)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span className="hint">
                    {showAllLeads ? `All ${visibleLeads.length}` : `${(currentPage - 1) * LEADS_PER_PAGE + 1}-${Math.min(currentPage * LEADS_PER_PAGE, visibleLeads.length)} of ${visibleLeads.length}`} leads
                  </span>
                  <div className="row" style={{ margin: 0 }}>
                    {!showAllLeads && totalPages > 1 && (<>
                      <button className="ghost" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
                      <span className="hint">Page {currentPage} of {totalPages}</span>
                      <button className="ghost" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</button>
                    </>)}
                    <button className="ghost" onClick={() => { setShowAllLeads((v) => !v); setPage(1); }}>
                      {showAllLeads ? "Paginate again" : "Show all on one page"}
                    </button>
                  </div>
                </div>
              </>)}
          </>)}

          {tab === "autopilot" && (
            <div className="panel" style={{ maxWidth: 480 }}>
              <h3><Bot size={15} />Autopilot settings</h3>
              <div className="field">
                <label>Niches (comma-separated)</label>
                <input defaultValue={settings.autopilot_niches} onChange={(e) => ed(-1, "niches", e.target.value)} />
              </div>
              <div className="field">
                <label>Cities (comma-separated)</label>
                <input defaultValue={settings.autopilot_cities} onChange={(e) => ed(-1, "cities", e.target.value)} />
              </div>
              <div className="field">
                <label>Leads per run</label>
                <input type="number" min={1} max={20} defaultValue={settings.autopilot_limit || 10} onChange={(e) => ed(-1, "limit", e.target.value)} />
              </div>
              <div className="field">
                <label>Lead type</label>
                <select defaultValue={settings.autopilot_lead_type || "any"} onChange={(e) => ed(-1, "leadType", e.target.value)}>
                  {LEAD_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0", fontSize: 13.5, fontWeight: 600 }}>
                <input type="checkbox" style={{ width: "auto", margin: 0 }} defaultChecked={settings.autopilot_quality === "1"} onChange={(e) => ed(-1, "highQuality", e.target.checked ? "1" : "")} />
                High quality only (needs a resolved email + strong score)
              </label>
              <button disabled={busy} onClick={() => {
                go("Saving settings", {
                  action: "save_settings",
                  niches: get(-1, "niches", settings.autopilot_niches),
                  cities: get(-1, "cities", settings.autopilot_cities),
                  limit: get(-1, "limit", settings.autopilot_limit || 10),
                  leadType: get(-1, "leadType", settings.autopilot_lead_type || "any"),
                  highQuality: get(-1, "highQuality", settings.autopilot_quality === "1" ? "1" : "") === "1",
                });
                toast("success", "Autopilot settings saved");
              }}>
                {busy && <span className="spinner" />}Save
              </button>
              <p className="hint">The agent cycles through every niche x city pair on its own via "Run autopilot now" (Dashboard) and the daily cron - no need to type a niche/city each time.</p>
              <p className="msg">{msg}</p>
            </div>
          )}

          {tab === "team" && isAdmin && (
            <div className="panel">
              {team.length === 0 ? (
                <p className="hint">No team members yet — add one below.</p>
              ) : (
                <table><thead><tr><th>Email</th><th>Role</th><th></th></tr></thead><tbody>
                  {team.map((u) => (<tr key={u.id}>
                    <td>{u.email}</td>
                    <td><span className="badge">{u.role}</span></td>
                    <td>{u.email !== me?.email && <button className="alt" onClick={() => confirmRemoveTeamMember(u)}>Remove</button>}</td>
                  </tr>))}
                </tbody></table>
              )}
              <div className="row" style={{ marginTop: 12 }}>
                <input placeholder="Email" onChange={(e) => ed(-2, "email", e.target.value)} />
                <input placeholder="Password" type="password" onChange={(e) => ed(-2, "password", e.target.value)} />
                <select defaultValue="staff" onChange={(e) => ed(-2, "role", e.target.value)}>
                  <option value="staff">Staff (can't send)</option>
                  <option value="admin">Admin (full access)</option>
                </select>
                <button onClick={addTeamMember}>Add team member</button>
              </div>
              <p className="hint">Staff can research, audit, draft and prepare proposals, but only an Admin can click Send on an email, follow-up, proposal or agreement.</p>
              <p className="msg">{msg}</p>

              <h3 style={{ marginTop: 22 }}><Mail size={15} />Invite by link</h3>
              <p className="hint" style={{ marginTop: 0 }}>Share a link instead of setting a password for them yourself - each link works once, for the role you pick.</p>
              <div className="row">
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                  <option value="staff">Staff (can't send)</option>
                  <option value="admin">Admin (full access)</option>
                </select>
                <button onClick={generateInvite}>Generate invite link</button>
              </div>
              {invites.length > 0 && (
                <table style={{ marginTop: 8 }}><thead><tr><th>Role</th><th>Created</th><th></th></tr></thead><tbody>
                  {invites.map((inv) => (<tr key={inv.id}>
                    <td><span className="badge">{inv.role}</span></td>
                    <td><small className="hint">{timeAgo(inv.created_at)}</small></td>
                    <td>
                      <button className="ghost" onClick={() => copyInvite(inv.id, inv.code)}>{copiedInvite === inv.id ? "Copied" : "Copy link"}</button>
                      <button className="alt" onClick={() => revokeInvite(inv.id)}>Revoke</button>
                    </td>
                  </tr>))}
                </tbody></table>
              )}
            </div>
          )}

          {tab === "account" && <AccountPanel me={me} onToast={toast} />}
          </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <ToastStack toasts={toasts} dismiss={dismissToast} />
      <ConfirmModal confirm={confirm} onCancel={() => setConfirm(null)} />
      <LostReasonModal
        lead={lostFor} busy={busy}
        onConfirm={async (reason) => { const target = lostFor!; setLostFor(null); await go("Marking lost", { action: "lost", id: target.id, reason }); }}
        onCancel={() => setLostFor(null)}
      />
      <AuditDraftModal
        lead={inspectId != null ? leads.find((l) => l.id === inspectId) : null}
        isAdmin={isAdmin} busy={busy} go={go} ed={ed} get={get}
        onClose={() => setInspectId(null)}
      />
    </div>
  );
}
