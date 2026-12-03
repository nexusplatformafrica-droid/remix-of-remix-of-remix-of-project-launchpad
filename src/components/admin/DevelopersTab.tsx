import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Check, Copy, ExternalLink, KeyRound, Loader2, PauseCircle, PlayCircle, Users } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { getFbAuth } from "@/lib/firebase";
import { listDevelopers, manageDeveloper } from "@/lib/developer-companies.functions";
import { DEV_PLANS, TRIAL_DEV_PLAN } from "@/lib/developer-plans";
import { Panel, Pill, ghostBtn, goldBtn } from "./ui";

async function token() {
  const user = getFbAuth().currentUser;
  if (!user) throw new Error("Please sign in again.");
  return user.getIdToken();
}

export function DevelopersTab() {
  const queryClient = useQueryClient();
  const [origin, setOrigin] = useState("");
  const [plans, setPlans] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const manage = useServerFn(manageDeveloper);
  useEffect(() => setOrigin(window.location.origin), []);
  const query = useQuery({ queryKey: ["admin-developer-companies"], queryFn: async () => listDevelopers({ data: { idToken: await token() } }) });
  const rows = query.data ?? [];
  const active = rows.filter((row) => row.status === "active" && row.plan_id).length;
  const link = `${origin}/developer/register`;
  const stats = [
    { label: "Companies", value: rows.length, Icon: Building2 },
    { label: "Active access", value: active, Icon: PlayCircle },
    { label: "Company keys", value: rows.reduce((n, r) => n + r.keys, 0), Icon: KeyRound },
  ];

  const change = async (userId: string, action: "activate" | "deactivate") => {
    setBusy(`${userId}:${action}`);
    try {
      const planId = plans[userId] ?? "api_developer";
      await manage({ data: { idToken: await token(), userId, action, ...(action === "activate" ? { planId, days: planId === "api_trial" ? 7 as const : 30 as const } : {}) } });
      toast.success(action === "activate" ? "Developer plan activated" : "Developer access and keys deactivated");
      await queryClient.invalidateQueries({ queryKey: ["admin-developer-companies"] });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not update developer"); }
    finally { setBusy(""); }
  };

  return <div className="space-y-3">
    <div className="grid grid-cols-3 gap-2">
      {stats.map(({ label, value, Icon }) => <div key={label} className="rounded-2xl bg-white/60 p-4 ring-1 ring-black/5"><Icon className="size-4 opacity-60" /><p className="mt-2 text-2xl font-black">{value}</p><p className="text-[11px] font-semibold opacity-60">{label}</p></div>)}
    </div>
    <Panel title="Company registration link" action={<span className="text-[11px] opacity-60">Sign-in required</span>}>
      <div className="grid gap-3 lg:grid-cols-[1fr_auto_auto]">
        <div className="flex min-w-0 items-center rounded-xl bg-white/70 px-3 py-2 ring-1 ring-black/5"><code className="truncate text-[12px]">{link}</code></div>
        <button type="button" className={ghostBtn} onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Registration link copied"))}><Copy className="mr-2 inline size-4" />Copy link</button>
        <Link to="/developer/register" target="_blank" className={`${ghostBtn} inline-flex items-center gap-2`}><ExternalLink className="size-4" />Open form</Link>
      </div>
      <p className="mt-3 text-[12px] leading-5 opacity-65">The shared form collects company name, representative, country, contact and company profile. The company then pays US$2.34 through any available payment method to receive exactly seven days of unlimited API access.</p>
    </Panel>
    <Panel title="Developer companies" action={<span className="flex items-center gap-1 text-[11px] opacity-60"><Users className="size-3.5" />Manage access and plans</span>}>
      {query.isLoading ? <div className="grid py-12 place-items-center"><Loader2 className="size-5 animate-spin" /></div> : query.error ? <p className="rounded-xl bg-destructive/10 p-4 text-[12px] text-destructive">{query.error.message}</p> : rows.length === 0 ? <p className="py-10 text-center text-[12px] opacity-60">No companies have registered yet. Share the registration link above.</p> : <div className="space-y-2">{rows.map((row) => {
        const expired = row.expires_at && Date.parse(row.expires_at) <= Date.now();
        return <article key={row.id} className="rounded-2xl bg-white/65 p-4 ring-1 ring-black/5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h4 className="text-[15px] font-black">{row.company_name}</h4><Pill tone={row.status === "suspended" ? "off" : row.plan_id && !expired ? "on" : "warn"}>{row.status === "suspended" ? "Deactivated" : row.plan_id ? expired ? "Expired" : row.plan_name : "Awaiting payment"}</Pill></div><p className="mt-1 text-[12px] opacity-65">{row.representative} · {row.country} · {row.contact}</p><p className="mt-2 max-w-3xl text-[11.5px] leading-5 opacity-60">{row.about}</p><p className="mt-2 text-[11px] font-semibold opacity-60">{row.keys} active key{row.keys === 1 ? "" : "s"}{row.expires_at ? ` · expires ${new Date(row.expires_at).toLocaleString()}` : ""}</p></div>
          <div className="flex min-w-[240px] flex-wrap items-center gap-2"><select aria-label={`Plan for ${row.company_name}`} value={plans[row.id] ?? row.plan_id ?? "api_developer"} onChange={(e) => setPlans((p) => ({ ...p, [row.id]: e.target.value }))} className="h-10 rounded-xl bg-white px-3 text-[12px] font-bold ring-1 ring-black/10">{[TRIAL_DEV_PLAN, ...DEV_PLANS].map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select><button type="button" disabled={!!busy} onClick={() => void change(row.id, "activate")} className={goldBtn}>{busy === `${row.id}:activate` ? <Loader2 className="mr-1 inline size-4 animate-spin" /> : <PlayCircle className="mr-1 inline size-4" />}Activate</button><button type="button" disabled={!!busy} onClick={() => { if (confirm(`Deactivate ${row.company_name}? Its plan and every company API key will stop working.`)) void change(row.id, "deactivate"); }} className={ghostBtn}><PauseCircle className="mr-1 inline size-4" />Deactivate</button></div></div>
        </article>;
      })}</div>}
    </Panel>
    <Panel title="Access protection"><ul className="grid gap-2 text-[12px] sm:grid-cols-2">{["Every data and media URL requires a valid company key", "Expired access returns a subscribe message and developer link", "Deactivation revokes all company keys", "Owners control team invitations and roles"].map((text) => <li key={text} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-[oklch(0.55_0.15_150)]" />{text}</li>)}</ul></Panel>
  </div>;
}
