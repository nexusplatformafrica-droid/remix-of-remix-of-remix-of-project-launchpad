import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Activity, BarChart3, BookOpen, Building2, Check, ChevronLeft, ChevronRight, CircleAlert, Clock3, Copy, CreditCard, FileCode2, Gauge, KeyRound, LayoutDashboard, Loader2, LogOut, Mail, Menu, MessageCircle, Moon, Plus, ReceiptText, ShieldCheck, Sun, Trash2, UserPlus, Users, X, Zap } from "lucide-react";
import { toast } from "sonner";
import logoSrc from "@/assets/moviemax-logo.png";
import { SubscribeModal, type CustomPayPlan } from "@/components/auth/SubscribeModal";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useDevTheme } from "@/hooks/useDevTheme";
import { getFbAuth } from "@/lib/firebase";
import { createDeveloperKey, getDeveloperOverview, refreshDeveloperPlan, revokeDeveloperKey, type DevKeyRow } from "@/lib/developer.functions";
import { changeTeamRole, getCompanyTeam, inviteTeamMember, removeTeamMember } from "@/lib/developer-team.functions";
import { DEV_CONTACT, DEV_PLANS, billingDays, devPlan, planPriceUsd, yearlySavingPercent, type Billing, type DevPlan } from "@/lib/developer-plans";

export const Route = createFileRoute("/developer")({
  head: () => ({ meta: [
    { title: "Developer Workspace & API Plans — MOVIE MAX" },
    { name: "description", content: "Manage your company, team, API keys, protected media access, usage and developer subscription in one MOVIE MAX workspace." },
    { property: "og:title", content: "Developer Workspace & API Plans — MOVIE MAX" },
    { property: "og:description", content: "A modern company workspace for MOVIE MAX API keys, teams, usage, billing and documentation." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: DeveloperPage,
});

type Overview = Awaited<ReturnType<typeof getDeveloperOverview>>;
type Team = Awaited<ReturnType<typeof getCompanyTeam>>;
type View = "overview" | "keys" | "usage" | "team" | "billing" | "company" | "docs";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number) => n.toLocaleString("en-US");
async function idToken() {
  const user = getFbAuth().currentUser;
  if (!user) throw new Error("Please sign in");
  return user.getIdToken();
}

const NAV: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "keys", label: "API keys", icon: KeyRound },
  { id: "usage", label: "Usage & analytics", icon: BarChart3 },
  { id: "team", label: "Team & roles", icon: Users },
  { id: "billing", label: "Plans & billing", icon: CreditCard },
  { id: "company", label: "Company profile", icon: Building2 },
  { id: "docs", label: "API documentation", icon: BookOpen },
];

function DeveloperPage() {
  const { theme, toggle } = useDevTheme();
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const overviewFn = useServerFn(getDeveloperOverview);
  const createFn = useServerFn(createDeveloperKey);
  const revokeFn = useServerFn(revokeDeveloperKey);
  const refreshFn = useServerFn(refreshDeveloperPlan);
  const teamFn = useServerFn(getCompanyTeam);
  const inviteFn = useServerFn(inviteTeamMember);
  const roleFn = useServerFn(changeTeamRole);
  const removeFn = useServerFn(removeTeamMember);
  const [view, setView] = useState<View>("overview");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [billing, setBilling] = useState<Billing>("monthly");
  const [data, setData] = useState<Overview | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [buying, setBuying] = useState<CustomPayPlan | null>(null);
  const [keyName, setKeyName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [team, setTeam] = useState<Team | null>(null);
  const [teamLoading, setTeamLoading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"developer" | "billing" | "viewer">("developer");
  const [origin, setOrigin] = useState("https://luofilm.site");

  useEffect(() => setOrigin(window.location.origin), []);
  const load = useCallback(async () => {
    if (!getFbAuth().currentUser) return;
    setLoadingData(true);
    try { setData(await overviewFn({ data: { idToken: await idToken() } })); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not load your dashboard"); }
    finally { setLoadingData(false); }
  }, [overviewFn]);
  const loadTeam = useCallback(async () => {
    if (!getFbAuth().currentUser) return;
    setTeamLoading(true);
    try { setTeam(await teamFn({ data: { idToken: await idToken() } })); }
    catch (error) { if (!String(error).includes("Register a company")) toast.error(error instanceof Error ? error.message : "Could not load team"); }
    finally { setTeamLoading(false); }
  }, [teamFn]);
  useEffect(() => { if (user) void load(); else setData(null); }, [user, load]);
  useEffect(() => { if (user && view === "team") void loadTeam(); }, [user, view, loadTeam]);

  const active = data?.plan ? devPlan(data.plan.id) : null;
  const quota = active?.monthlyRequests ?? null;
  const used = data?.used ?? 0;
  const pct = quota ? Math.min(100, (used / quota) * 100) : 0;
  const keyCount = data?.keys.length ?? 0;
  const canCreate = !!active && ["owner", "developer"].includes(data?.role ?? "") && (active.keys == null || keyCount < active.keys);
  const isTrial = active?.id === "api_trial";
  const daysLeft = data?.plan?.expiresAt ? Math.max(0, Math.ceil((Date.parse(data.plan.expiresAt) - Date.now()) / 86_400_000)) : null;

  const signIn = () => navigate({ to: "/developer/login", search: { redirect: "/developer" } });
  useEffect(() => { if (!loading && !user) void navigate({ to: "/developer/login", search: { redirect: "/developer" }, replace: true }); }, [loading, user, navigate]);
  const buy = (plan: DevPlan) => {
    if (!user) return void signIn();
    setBuying({ id: `${plan.id}_${billing}`, tier: plan.id, name: `${plan.name} API plan (${billing === "yearly" ? "yearly" : "monthly"})`, usd: planPriceUsd(plan, billing), days: billingDays(billing), blurb: `${plan.monthlyRequests == null ? "Unlimited" : num(plan.monthlyRequests)} requests/month · ${plan.perSecond} requests/second` });
  };
  const onPaid = async () => {
    try { await refreshFn({ data: { idToken: await idToken() } }); } catch { /* reload below */ }
    setTimeout(() => void load(), 1200);
    setView("overview");
  };
  const create = async () => {
    setCreating(true);
    try {
      const result = await createFn({ data: { idToken: await idToken(), name: keyName.trim() || "Company production key" } });
      if (!result.ok) { toast.error(result.error); return; }
      setNewKey(result.token); setKeyName(""); void load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not create the key"); }
    finally { setCreating(false); }
  };
  const revoke = async (key: DevKeyRow) => {
    if (!confirm(`Delete “${key.name}”? Every app using it will stop working.`)) return;
    try {
      const result = await revokeFn({ data: { idToken: await idToken(), hash: key.hash } });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Key deleted"); void load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not delete key"); }
  };
  const invite = async (event: React.FormEvent) => {
    event.preventDefault(); setTeamLoading(true);
    try {
      await inviteFn({ data: { idToken: await idToken(), email: inviteEmail, role: inviteRole } });
      toast.success("Invitation saved. It activates when that email signs in."); setInviteEmail(""); await loadTeam();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not invite teammate"); }
    finally { setTeamLoading(false); }
  };
  const updateRole = async (memberId: string, role: "developer" | "billing" | "viewer") => {
    try { await roleFn({ data: { idToken: await idToken(), memberId, role } }); toast.success("Role updated"); await loadTeam(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not change role"); }
  };
  const remove = async (memberId: string, invitation = false) => {
    if (!confirm("Remove this team access?")) return;
    try { await removeFn({ data: { idToken: await idToken(), memberId, invitation } }); toast.success("Team access removed"); await loadTeam(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not remove access"); }
  };
  const go = (next: View) => { setView(next); setMobileOpen(false); };
  const field = "h-11 rounded-xl border border-border bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus:border-brand focus:ring-4 focus:ring-brand/10";
  const apiExample = `curl ${origin}/api/public/v1/moviebox/trending \\\n  -H "Authorization: Bearer YOUR_API_KEY"`;

  const sidebar = <>
    <div className={`flex h-16 items-center border-b border-sidebar-border ${collapsed ? "justify-center" : "justify-between px-4"}`}>
      <Link to="/" className="flex min-w-0 items-center gap-2"><img src={logoSrc} alt="MOVIE MAX" className="h-7 w-auto" />{!collapsed && <span className="rounded-md bg-brand/10 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-brand">Developers</span>}</Link>
      {!collapsed && <button type="button" onClick={() => setMobileOpen(false)} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-sidebar-accent lg:hidden" aria-label="Close menu"><X className="size-4" /></button>}
    </div>
    <nav className="flex-1 space-y-1 overflow-y-auto p-3">{NAV.map((item) => <button key={item.id} type="button" onClick={() => go(item.id)} title={collapsed ? item.label : undefined} className={`flex h-11 w-full items-center rounded-xl text-sm font-bold transition ${collapsed ? "justify-center" : "gap-3 px-3"} ${view === item.id ? "bg-brand text-brand-foreground shadow-lg shadow-brand/15" : "text-sidebar-foreground hover:bg-sidebar-accent"}`}><item.icon className="size-[18px] shrink-0" />{!collapsed && <span>{item.label}</span>}</button>)}</nav>
    <div className="border-t border-sidebar-border p-3">
      {!collapsed && data?.company && <div className="mb-3 rounded-xl bg-sidebar-accent p-3"><p className="truncate text-xs font-black">{data.company.company_name}</p><p className="mt-1 text-[11px] capitalize text-muted-foreground">{data.role} access</p></div>}
      <button type="button" onClick={() => setCollapsed((v) => !v)} className={`hidden h-10 w-full items-center rounded-xl text-xs font-bold text-muted-foreground hover:bg-sidebar-accent lg:flex ${collapsed ? "justify-center" : "gap-2 px-3"}`} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? <ChevronRight className="size-4" /> : <><ChevronLeft className="size-4" />Collapse</>}</button>
    </div>
  </>;

  if (loading || !user) return <div className="grid min-h-screen place-items-center bg-background"><Loader2 className="size-6 animate-spin text-brand" /></div>;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] lg:flex ${collapsed ? "w-[78px]" : "w-[260px]"}`}>{sidebar}</aside>
      {mobileOpen && <><button aria-label="Close menu overlay" className="fixed inset-0 z-40 bg-background/70 lg:hidden" onClick={() => setMobileOpen(false)} /><aside className="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col bg-sidebar lg:hidden">{sidebar}</aside></>}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-xl sm:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} className="grid size-9 place-items-center rounded-lg border border-border lg:hidden" aria-label="Open dashboard menu"><Menu className="size-4" /></button>
          <div className="min-w-0"><p className="truncate text-sm font-black">{NAV.find((n) => n.id === view)?.label}</p><p className="hidden text-[11px] text-muted-foreground sm:block">Company developer workspace</p></div>
          <div className="ml-auto flex items-center gap-2">
            {active && <span className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold sm:inline-flex ${isTrial ? "bg-devnav/10 text-devnav" : "bg-brand/10 text-brand"}`}><span className="size-1.5 rounded-full bg-current" />{active.name}{daysLeft != null ? ` · ${daysLeft}d left` : ""}</span>}
            <button type="button" onClick={toggle} className="grid size-9 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-muted" aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>{theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}</button>
            {user ? <button type="button" onClick={() => void signOut().then(() => navigate({ to: "/" }))} className="grid size-9 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-muted" aria-label="Sign out"><LogOut className="size-4" /></button> : <button type="button" onClick={() => void signIn()} className="h-9 rounded-lg bg-brand px-4 text-xs font-black text-brand-foreground">Sign in</button>}
          </div>
        </header>

        <main className="mx-auto max-w-[1420px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {!user && !loading && <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand/20 bg-brand/10 p-5"><div><p className="text-sm font-black">Your company workspace starts here</p><p className="mt-1 text-xs text-muted-foreground">Sign in to register, pay the processing fee and start seven unlimited days.</p></div><div className="flex gap-2"><button type="button" onClick={() => void signIn()} className="h-10 rounded-xl bg-brand px-4 text-xs font-black text-brand-foreground">Sign in</button><Link to="/developer/register" className="h-10 rounded-xl border border-border px-4 py-2.5 text-xs font-black">Register company</Link></div></div>}
          {data?.accessStatus === "expired" && <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/25 bg-destructive/10 p-5"><div className="flex gap-3"><CircleAlert className="mt-0.5 size-5 text-destructive" /><div><p className="text-sm font-black">Your developer access has expired</p><p className="mt-1 text-xs text-muted-foreground">Every API and media response now requires a new subscription.</p></div></div><button type="button" onClick={() => go("billing")} className="h-10 rounded-xl bg-brand px-4 text-xs font-black text-brand-foreground">Subscribe now</button></div>}
          {data?.accessStatus === "suspended" && <div className="mb-6 rounded-2xl border border-destructive/25 bg-destructive/10 p-5 text-sm font-bold text-destructive">This company is deactivated. Contact the MOVIE MAX administrator.</div>}

          {view === "overview" && <div className="space-y-6">
            <section className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 sm:p-8"><div className="absolute -right-20 -top-20 size-64 rounded-full bg-brand/10 blur-3xl" /><div className="relative flex flex-wrap items-end justify-between gap-5"><div><p className="text-xs font-black uppercase tracking-[0.18em] text-brand">{data?.company?.company_name ?? "MOVIE MAX API"}</p><h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{user ? `Welcome${data?.company?.representative ? `, ${data.company.representative.split(" ")[0]}` : ""}` : "Build with MOVIE MAX"}</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Protected catalogs, video streams, downloads and subtitles—with one company workspace for your keys and team.</p></div>{!active ? <Link to="/developer/register" className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-black text-brand-foreground"><Zap className="size-4" />Start 7-day trial</Link> : <button type="button" onClick={() => go("keys")} className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-black text-brand-foreground"><KeyRound className="size-4" />Manage API key</button>}</div></section>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat icon={<Zap />} label="Current plan" value={active?.name ?? (data?.accessStatus === "expired" ? "Expired" : "No active plan")} sub={data?.plan?.expiresAt ? `Until ${new Date(data.plan.expiresAt).toLocaleDateString()}` : "Register to begin"} /><Stat icon={<Activity />} label="Requests this month" value={num(used)} sub={active ? quota == null ? "Unlimited monthly usage" : `${num(quota)} included` : "No usage yet"} /><Stat icon={<KeyRound />} label="Active keys" value={String(keyCount)} sub={active?.keys === 1 ? "One company key" : `${active?.keys ?? 0} allowed`} /><Stat icon={<Users />} label="Your access" value={data?.role ?? "Visitor"} sub={data?.company ? data.company.country : "Sign in to continue"} /></section>
            {isTrial && data?.plan?.expiresAt && <section className="rounded-2xl border border-devnav/25 bg-devnav/10 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Clock3 className="size-5 text-devnav" /><div><p className="text-sm font-black">Unlimited trial · {daysLeft} day{daysLeft === 1 ? "" : "s"} remaining</p><p className="mt-1 text-xs text-muted-foreground">Expires {new Date(data.plan.expiresAt).toLocaleString()}. Subscribe before then to avoid interrupted API calls.</p></div></div><button type="button" onClick={() => go("billing")} className="h-10 rounded-xl bg-brand px-4 text-xs font-black text-brand-foreground">Choose a paid plan</button></div></section>}
            <section className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]"><div className="rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="flex items-center justify-between"><div><p className="text-sm font-black">Quickstart</p><p className="mt-1 text-xs text-muted-foreground">Your first authenticated request</p></div><button type="button" onClick={() => void navigator.clipboard.writeText(apiExample).then(() => toast.success("Copied"))} className="grid size-8 place-items-center rounded-lg border border-border" aria-label="Copy quickstart"><Copy className="size-3.5" /></button></div><pre className="mt-4 overflow-x-auto rounded-xl bg-muted p-4 text-xs leading-6 text-foreground"><code>{apiExample}</code></pre><p className="mt-3 text-[11px] leading-5 text-muted-foreground">Media URLs returned by the API use the same required key. Never expose your secret in public browser code.</p></div><div className="rounded-2xl border border-border bg-card p-5 sm:p-6"><p className="text-sm font-black">Workspace shortcuts</p><div className="mt-4 grid gap-2">{[{ label: "Create or replace API key", icon: KeyRound, to: "keys" as View }, { label: "Invite a teammate", icon: UserPlus, to: "team" as View }, { label: "Review plan and renewal", icon: ReceiptText, to: "billing" as View }, { label: "Read API reference", icon: FileCode2, to: "docs" as View }].map((item) => <button key={item.label} type="button" onClick={() => go(item.to)} className="flex h-11 items-center gap-3 rounded-xl bg-muted px-3 text-left text-xs font-bold hover:bg-accent"><item.icon className="size-4 text-brand" />{item.label}<ChevronRight className="ml-auto size-3.5" /></button>)}</div></div></section>
          </div>}

          {view === "keys" && <section className="rounded-2xl border border-border bg-card p-5 sm:p-6"><SectionTitle icon={<KeyRound />} title="Company API keys" description="Only the key's SHA-256 hash is stored. The full key is shown once." />{!user ? <SignInPrompt onClick={() => void signIn()} /> : <><div className="mt-6 flex flex-col gap-2 sm:flex-row"><input value={keyName} onChange={(e) => setKeyName(e.target.value)} maxLength={60} placeholder="Key name, e.g. Production app" disabled={!canCreate} className={`${field} flex-1 disabled:opacity-50`} /><button type="button" onClick={() => void create()} disabled={!canCreate || creating} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-black text-brand-foreground disabled:opacity-50">{creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}Create key</button></div>{!active && <p className="mt-2 text-xs text-muted-foreground">An active trial or paid plan is required.</p>}{active && !canCreate && <p className="mt-2 text-xs text-muted-foreground">{!['owner','developer'].includes(data?.role ?? '') ? "Your role is read-only for keys." : `Your ${active.name} plan allows ${active.keys} active key${active.keys === 1 ? "" : "s"}. Delete it to create a replacement.`}</p>}<div className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border">{data?.keys.map((key) => <div key={key.hash} className="flex flex-wrap items-center gap-3 p-4"><span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand"><KeyRound className="size-4" /></span><div className="min-w-0 flex-1"><p className="text-sm font-black">{key.name}</p><p className="mt-1 font-mono text-[11px] text-muted-foreground">mmx_live_••••••••{key.last4} · {key.created_at ? new Date(key.created_at).toLocaleDateString() : "—"}</p></div><span className="text-xs font-bold text-muted-foreground">{num(key.used)} requests</span>{['owner','developer'].includes(data.role) && <button type="button" onClick={() => void revoke(key)} className="grid size-9 place-items-center rounded-lg border border-border text-muted-foreground hover:text-destructive" aria-label={`Delete ${key.name}`}><Trash2 className="size-4" /></button>}</div>)}{(!data || loadingData) && <p className="p-8 text-center text-xs text-muted-foreground">Loading keys…</p>}{data && !data.keys.length && <p className="p-8 text-center text-xs text-muted-foreground">No active keys yet.</p>}</div></>}</section>}

          {view === "usage" && <div className="space-y-6"><SectionTitle icon={<BarChart3 />} title="Usage & analytics" description="Live request totals from each company key for the current UTC month." /><section className="grid gap-4 sm:grid-cols-3"><Stat icon={<Activity />} label="Total requests" value={num(used)} sub="Current month" /><Stat icon={<Gauge />} label="Rate limit" value={active ? `${active.perSecond}/sec` : "—"} sub="Per company key" /><Stat icon={<Zap />} label="Monthly allowance" value={active ? quota == null ? "Unlimited" : num(quota) : "—"} sub={isTrial ? "Seven days only" : active?.name ?? "No plan"} /></section>{quota != null && active && <div className="rounded-2xl border border-border bg-card p-5"><div className="flex justify-between text-xs font-bold"><span>Monthly allowance used</span><span>{pct.toFixed(1)}%</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div></div>}<div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="border-b border-border p-5 text-sm font-black">Usage by key</div>{data?.keys.map((key) => <div key={key.hash} className="flex items-center justify-between gap-4 border-b border-border p-4 last:border-0"><div><p className="text-xs font-black">{key.name}</p><p className="mt-1 font-mono text-[11px] text-muted-foreground">••••{key.last4}</p></div><p className="text-lg font-black">{num(key.used)}</p></div>)}{!data?.keys.length && <p className="p-8 text-center text-xs text-muted-foreground">No key usage to show.</p>}</div></div>}

          {view === "team" && <section className="space-y-6"><SectionTitle icon={<Users />} title="Team & roles" description="Invite company teammates without sharing your password or API key." />{!user ? <SignInPrompt onClick={() => void signIn()} /> : !data?.company ? <EmptyAction title="Register your company first" text="Company roles become available after registration." /> : <><div className="grid gap-3 sm:grid-cols-3">{[{ role: "Developer", text: "Create keys, call the API and view usage" }, { role: "Billing", text: "Review company plan, renewal and invoices" }, { role: "Viewer", text: "Read usage, company details and documentation" }].map((item) => <div key={item.role} className="rounded-2xl border border-border bg-card p-4"><p className="text-sm font-black">{item.role}</p><p className="mt-2 text-xs leading-5 text-muted-foreground">{item.text}</p></div>)}</div>{data.role === "owner" && <form onSubmit={invite} className="rounded-2xl border border-border bg-card p-5"><p className="text-sm font-black">Invite a teammate</p><div className="mt-4 grid gap-2 md:grid-cols-[1fr_180px_auto]"><input required type="email" maxLength={254} placeholder="teammate@company.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className={field} /><select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)} className={field}><option value="developer">Developer</option><option value="billing">Billing</option><option value="viewer">Viewer</option></select><button disabled={teamLoading} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-xs font-black text-brand-foreground disabled:opacity-50"><UserPlus className="size-4" />Add user</button></div><p className="mt-2 text-[11px] text-muted-foreground">Access activates when the invited email signs in to MOVIE MAX.</p></form>}<div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="border-b border-border p-5 text-sm font-black">People with access</div>{teamLoading && !team ? <p className="p-8 text-center text-xs text-muted-foreground">Loading team…</p> : <><TeamRow name={team?.owner.email || data.company.representative} detail="Company owner" role="owner" />{team?.members.map((member) => <div key={member.id} className="flex flex-wrap items-center gap-3 border-b border-border p-4 last:border-0"><span className="grid size-9 place-items-center rounded-full bg-brand/10 text-xs font-black text-brand">{member.email.slice(0, 2).toUpperCase()}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-black">{member.email}</p><p className="mt-1 text-[11px] text-muted-foreground">Joined {member.accepted_at ? new Date(member.accepted_at).toLocaleDateString() : "—"}</p></div>{data.role === "owner" ? <><select aria-label={`Role for ${member.email}`} value={member.role} onChange={(e) => void updateRole(member.id, e.target.value as "developer" | "billing" | "viewer")} className="h-9 rounded-lg border border-border bg-background px-2 text-xs font-bold"><option value="developer">Developer</option><option value="billing">Billing</option><option value="viewer">Viewer</option></select><button type="button" onClick={() => void remove(member.id)} className="grid size-9 place-items-center rounded-lg border border-border text-muted-foreground hover:text-destructive" aria-label={`Remove ${member.email}`}><Trash2 className="size-4" /></button></> : <RoleBadge role={member.role} />}</div>)}{team?.invitations.map((invite) => <div key={invite.id} className="flex flex-wrap items-center gap-3 border-b border-border p-4 last:border-0"><span className="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground"><Mail className="size-4" /></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-black">{invite.email}</p><p className="mt-1 text-[11px] text-muted-foreground">Invitation pending</p></div><RoleBadge role={invite.role} />{data.role === "owner" && <button type="button" onClick={() => void remove(invite.id, true)} className="grid size-9 place-items-center rounded-lg border border-border" aria-label={`Cancel invitation for ${invite.email}`}><X className="size-4" /></button>}</div>)}</>}</div></>}</section>}

          {view === "billing" && <section><div className="flex flex-wrap items-end justify-between gap-4"><SectionTitle icon={<CreditCard />} title="Plans & billing" description="Renew or change your company plan with any available payment method." /><label className="inline-flex items-center gap-3 rounded-full border border-border bg-card px-4 py-2"><span className="text-xs font-bold">Monthly</span><Switch checked={billing === "yearly"} onCheckedChange={(v) => setBilling(v ? "yearly" : "monthly")} aria-label="Yearly billing" /><span className="text-xs font-bold">Yearly</span><span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-black text-brand">Save {yearlySavingPercent()}%</span></label></div>{!data?.company && user && <Link to="/developer/register" className="mt-5 flex items-center justify-between rounded-2xl border border-brand/20 bg-brand/10 p-4 text-xs font-bold"><span>New company? Pay $2.34 once and receive seven unlimited days.</span><ChevronRight className="size-4" /></Link>}<div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{DEV_PLANS.map((plan) => { const price = planPriceUsd(plan, billing); const current = active?.id === plan.id; return <article key={plan.id} className={`relative flex flex-col rounded-2xl border bg-card p-5 ${plan.popular ? "border-brand ring-2 ring-brand/15" : "border-border"}`}>{plan.popular && <span className="absolute -top-3 left-5 rounded-full bg-brand px-2.5 py-1 text-[10px] font-black text-brand-foreground">Most popular</span>}<p className="text-base font-black">{plan.name}</p><p className="mt-4 text-3xl font-black tracking-tight">{usd(price)}<span className="text-xs font-bold text-muted-foreground"> /{billing === "yearly" ? "year" : "month"}</span></p><ul className="mt-5 flex-1 space-y-2">{plan.features.map((feature) => <li key={feature} className="flex gap-2 text-xs leading-5 text-muted-foreground"><Check className="mt-0.5 size-3.5 shrink-0 text-brand" />{feature}</li>)}</ul><button type="button" onClick={() => buy(plan)} className={`mt-6 h-11 rounded-xl text-xs font-black ${plan.popular ? "bg-brand text-brand-foreground" : "border border-border bg-muted"}`}>{current ? "Renew plan" : active ? "Switch plan" : "Choose plan"}</button></article>; })}</div><div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5"><div><p className="text-sm font-black">Need custom volume or resale?</p><p className="mt-1 text-xs text-muted-foreground">Talk to us about dedicated limits and commercial terms.</p></div><div className="flex gap-2"><a href={`mailto:${DEV_CONTACT.email}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-xs font-bold"><Mail className="size-4" />Email</a><a href={DEV_CONTACT.whatsappUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl bg-whatsapp px-4 text-xs font-bold text-whatsapp-foreground"><MessageCircle className="size-4" />WhatsApp</a></div></div></section>}

          {view === "company" && <section className="space-y-6"><SectionTitle icon={<Building2 />} title="Company profile" description="The verified registration record used for your developer workspace." />{!data?.company ? <EmptyAction title="No company registration" text="Register to pay the processing fee and begin your seven-day trial." /> : <div className="grid gap-6 lg:grid-cols-[1fr_320px]"><dl className="divide-y divide-border rounded-2xl border border-border bg-card px-5">{[["Company name", data.company.company_name], ["Representative", data.company.representative], ["Country", data.company.country], ["Contact", data.company.contact], ["About", data.company.about]].map(([label, value]) => <div key={label} className="grid gap-2 py-4 sm:grid-cols-[150px_1fr]"><dt className="text-xs font-bold text-muted-foreground">{label}</dt><dd className="text-sm font-semibold leading-6">{value}</dd></div>)}</dl><aside className="h-fit rounded-2xl border border-border bg-card p-5"><ShieldCheck className="size-6 text-brand" /><p className="mt-4 text-sm font-black">Protected company account</p><p className="mt-2 text-xs leading-5 text-muted-foreground">Your role: <span className="font-bold capitalize text-foreground">{data.role}</span></p><p className="mt-2 text-xs leading-5 text-muted-foreground">Status: <span className="font-bold capitalize text-foreground">{data.company.status.replace("_", " ")}</span></p><p className="mt-2 text-xs leading-5 text-muted-foreground">Registered {new Date(data.company.created_at).toLocaleDateString()}</p><Link to="/developer/register" className="mt-5 flex h-10 items-center justify-center rounded-xl border border-border text-xs font-black">View registration</Link></aside></div>}</section>}

          {view === "docs" && <section className="space-y-6"><SectionTitle icon={<BookOpen />} title="API documentation" description="Authenticated catalog, title, source, media, download and subtitle endpoints." /><div className="grid gap-6 lg:grid-cols-[1fr_360px]"><div className="rounded-2xl border border-border bg-card p-5 sm:p-6"><p className="text-sm font-black">Authentication</p><pre className="mt-4 overflow-x-auto rounded-xl bg-muted p-4 text-xs leading-6"><code>{`Authorization: Bearer YOUR_API_KEY\nX-API-Key: YOUR_API_KEY`}</code></pre><p className="mt-4 text-xs leading-6 text-muted-foreground">Every API call requires a key, including video, download and subtitle URLs returned in responses. Expired access returns <code className="text-foreground">DEVELOPER_SUBSCRIPTION_EXPIRED</code> and a subscription link.</p><Link to="/doc" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-xs font-black text-brand-foreground">Open full developer guide<ChevronRight className="size-4" /></Link></div><div className="rounded-2xl border border-border bg-card p-5"><p className="text-sm font-black">Popular endpoints</p><div className="mt-4 space-y-3">{["GET /api/public/v1/moviebox/home", "GET /api/public/v1/search?q=", "GET /api/public/v1/moviebox/title/{id}", "GET /api/public/v1/moviebox/sources/{id}", "GET /api/public/v1/media/movie", "GET /api/public/v1/media/subtitle"].map((endpoint) => <code key={endpoint} className="block rounded-lg bg-muted p-3 text-[11px] leading-5 text-muted-foreground">{endpoint}</code>)}</div></div></div></section>}
        </main>
      </div>

      {buying && <SubscribeModal open={!!buying} onOpenChange={(v) => !v && setBuying(null)} customPlan={buying} onPaid={onPaid} />}
      <Dialog open={!!newKey} onOpenChange={(v) => !v && setNewKey(null)}><DialogContent className="max-w-lg"><DialogTitle>Your new company API key</DialogTitle><DialogDescription>Copy it now. For your safety, it will not be shown again.</DialogDescription><div className="flex items-center gap-2 rounded-xl bg-muted p-3"><code className="min-w-0 flex-1 break-all font-mono text-xs">{newKey}</code><button type="button" onClick={() => { if (newKey) void navigator.clipboard.writeText(newKey).then(() => toast.success("Copied")); }} className="grid size-9 shrink-0 place-items-center rounded-lg border border-border" aria-label="Copy key"><Copy className="size-4" /></button></div></DialogContent></Dialog>
    </div>
  );
}

function Stat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return <div className="rounded-2xl border border-border bg-card p-5"><div className="flex items-center justify-between"><p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">{label}</p><span className="grid size-8 place-items-center rounded-xl bg-brand/10 text-brand [&>svg]:size-4">{icon}</span></div><p className="mt-4 truncate text-2xl font-black capitalize tracking-tight">{value}</p><p className="mt-1 truncate text-[11px] text-muted-foreground">{sub}</p></div>;
}
function SectionTitle({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return <div className="flex items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand [&>svg]:size-5">{icon}</span><div><h1 className="text-xl font-black tracking-tight">{title}</h1><p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p></div></div>;
}
function SignInPrompt({ onClick }: { onClick: () => void }) {
  return <div className="mt-6 rounded-xl bg-muted p-5 text-center"><p className="text-xs text-muted-foreground">Sign in to manage this company workspace.</p><button type="button" onClick={onClick} className="mt-3 h-10 rounded-xl bg-brand px-4 text-xs font-black text-brand-foreground">Sign in</button></div>;
}
function EmptyAction({ title, text }: { title: string; text: string }) {
  return <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center"><Building2 className="mx-auto size-7 text-brand" /><p className="mt-4 text-sm font-black">{title}</p><p className="mx-auto mt-2 max-w-md text-xs leading-5 text-muted-foreground">{text}</p><Link to="/developer/register" className="mt-5 inline-flex h-10 items-center rounded-xl bg-brand px-4 text-xs font-black text-brand-foreground">Register company</Link></div>;
}
function TeamRow({ name, detail, role }: { name: string; detail: string; role: string }) {
  return <div className="flex items-center gap-3 border-b border-border p-4"><span className="grid size-9 place-items-center rounded-full bg-brand text-brand-foreground"><ShieldCheck className="size-4" /></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-black">{name}</p><p className="mt-1 text-[11px] text-muted-foreground">{detail}</p></div><RoleBadge role={role} /></div>;
}
function RoleBadge({ role }: { role: string }) {
  return <span className="rounded-full bg-brand/10 px-2.5 py-1 text-[10px] font-black capitalize text-brand">{role}</span>;
}
