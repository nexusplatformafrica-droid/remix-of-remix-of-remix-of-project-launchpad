import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { getCountries } from "libphonenumber-js";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Building2, Check, Globe2, Loader2, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import logoSrc from "@/assets/moviemax-logo.png";
import posterWall from "@/assets/developer-real-movie-posters.jpg.asset.json";
import { SubscribeModal, type CustomPayPlan } from "@/components/auth/SubscribeModal";
import { useAuth } from "@/hooks/useAuth";
import { getFbAuth } from "@/lib/firebase";
import { getMyCompany, registerCompany } from "@/lib/developer-companies.functions";
import { DEVELOPER_PROCESSING_FEE_USD, DEVELOPER_TRIAL_DAYS } from "@/lib/developer-company";

export const Route = createFileRoute("/developer_/register")({
  ssr: false,
  beforeLoad: async () => {
    const auth = getFbAuth();
    await auth.authStateReady();
    if (!auth.currentUser) throw redirect({ to: "/developer/login", search: { redirect: "/developer/register" } });
  },
  head: () => ({ meta: [
    { title: "Register a Developer Company — MOVIE MAX" },
    { name: "description", content: "Register your company, pay the USD 2.34 processing fee and start a seven-day unlimited MOVIE MAX API trial." },
    { property: "og:title", content: "Register a Developer Company — MOVIE MAX" },
    { property: "og:description", content: "A seven-day unlimited MOVIE MAX API trial for registered companies." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: RegisterDeveloperCompany,
});

type Form = { company_name: string; representative: string; country: string; contact: string; about: string };
const empty: Form = { company_name: "", representative: "", country: "UG", contact: "", about: "" };

async function token() {
  const user = getFbAuth().currentUser;
  if (!user) throw new Error("Please sign in again.");
  return user.getIdToken();
}

function RegisterDeveloperCompany() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const registerFn = useServerFn(registerCompany);
  const getFn = useServerFn(getMyCompany);
  const [form, setForm] = useState<Form>(empty);
  const [step, setStep] = useState<"details" | "review">("details");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [alreadyActive, setAlreadyActive] = useState(false);
  const [paying, setPaying] = useState(false);
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    return getCountries().map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name));
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const company = await getFn({ data: { idToken: await token() } });
        if (company) {
          setForm({ company_name: company.company_name, representative: company.representative, country: company.country, contact: company.contact, about: company.about });
          setAlreadyActive(company.status === "active");
          if (company.status === "pending_payment") setStep("review");
        }
      } catch (error) { toast.error(error instanceof Error ? error.message : "Could not load registration"); }
      finally { setChecking(false); }
    })();
  }, [getFn]);

  const set = (key: keyof Form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await registerFn({ data: { idToken: await token(), company: form } });
      setStep("review");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save your company"); }
    finally { setBusy(false); }
  };
  const field = "h-12 w-full rounded-xl border border-border bg-background px-4 text-sm outline-none transition placeholder:text-muted-foreground focus:border-brand focus:ring-4 focus:ring-brand/10";
  const plan: CustomPayPlan = { id: "developer_trial", name: "Company registration + 7-day unlimited trial", usd: DEVELOPER_PROCESSING_FEE_USD, days: DEVELOPER_TRIAL_DAYS, tier: "api_trial", blurb: "All API endpoints · unlimited requests · one active company key" };
  const countryName = countries.find((c) => c.code === form.country)?.name ?? form.country;

  return (
    <main className="min-h-screen relative isolate">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10"><img src={posterWall.url} alt="" className="size-full object-cover" /><div className="absolute inset-0 bg-background/60" /></div>
      <header className="border-b border-border bg-card/70"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6"><Link to="/developer" className="flex items-center gap-3"><img src={logoSrc} alt="MOVIE MAX" className="h-7 w-auto" /><span className="hidden rounded-md bg-brand/10 px-2 py-1 text-[10px] font-black uppercase tracking-widest text-brand sm:inline">Developer onboarding</span></Link><span className="text-xs text-muted-foreground">{user?.email}</span></div></header>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[0.72fr_1.28fr] lg:py-14">
        <aside>
          <span className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand/10 px-3 py-1 text-xs font-bold text-brand"><Building2 className="size-3.5" /> Company registration</span>
          <h1 className="mt-5 text-4xl font-black tracking-tight sm:text-5xl">Build on MOVIE MAX.</h1>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">Tell us about your company and its representative. After the processing fee is confirmed, your whole team gets seven days of unlimited API access.</p>
          <div className="mt-8 space-y-4">
            {["Complete your company profile", `Pay US$${DEVELOPER_PROCESSING_FEE_USD.toFixed(2)} with any available method`, "Create your key and invite your team", "Subscribe before the trial expires"].map((text, index) => <div key={text} className="flex items-center gap-3"><span className={`grid size-8 place-items-center rounded-full text-xs font-black ${step === "review" || index > 0 ? "bg-brand/10 text-brand" : "bg-brand text-brand-foreground"}`}>{step === "review" && index === 0 ? <Check className="size-4" /> : index + 1}</span><span className="text-sm font-semibold">{text}</span></div>)}
          </div>
          <div className="mt-8 rounded-2xl border border-border bg-card p-4 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mb-2 size-5 text-brand" />Payment alone never comes from the browser. The provider must confirm it before access starts.</div>
        </aside>

        <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-2xl shadow-background">
          {checking ? <div className="grid min-h-96 place-items-center"><Loader2 className="size-6 animate-spin text-brand" /></div> : alreadyActive ? <div className="p-8 text-center sm:p-12"><span className="mx-auto grid size-16 place-items-center rounded-full bg-brand/10 text-brand"><Check className="size-8" /></span><h2 className="mt-5 text-2xl font-black">Your company is registered</h2><p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">{form.company_name} already has developer access. Open the dashboard to manage keys, usage and teammates.</p><Link to="/developer" className="mt-7 inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-black text-brand-foreground">Open developer dashboard<ArrowRight className="size-4" /></Link></div> : step === "details" ? <form onSubmit={submit} className="p-5 sm:p-8">
            <div><p className="text-xs font-bold uppercase tracking-widest text-brand">Step 1 of 2</p><h2 className="mt-1 text-2xl font-black">Company details</h2><p className="mt-1 text-sm text-muted-foreground">All fields are required.</p></div>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <label className="sm:col-span-2"><span className="mb-2 block text-xs font-bold">Company name</span><div className="relative"><Building2 className="absolute left-4 top-4 size-4 text-muted-foreground" /><input required minLength={2} maxLength={120} value={form.company_name} onChange={(e) => set("company_name", e.target.value)} placeholder="e.g. Nexus Technologies Ltd" className={`${field} pl-11`} /></div></label>
              <label><span className="mb-2 block text-xs font-bold">Person representing the company</span><div className="relative"><UserRound className="absolute left-4 top-4 size-4 text-muted-foreground" /><input required minLength={2} maxLength={120} value={form.representative} onChange={(e) => set("representative", e.target.value)} placeholder="Full legal name" className={`${field} pl-11`} /></div></label>
              <label><span className="mb-2 block text-xs font-bold">Country</span><div className="relative"><Globe2 className="absolute left-4 top-4 size-4 text-muted-foreground" /><select value={form.country} onChange={(e) => set("country", e.target.value)} className={`${field} appearance-none pl-11`}>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></div></label>
              <label className="sm:col-span-2"><span className="mb-2 block text-xs font-bold">Company contact</span><input required minLength={5} maxLength={160} value={form.contact} onChange={(e) => set("contact", e.target.value)} placeholder="Work email or international phone number" className={field} /></label>
              <label className="sm:col-span-2"><span className="mb-2 block text-xs font-bold">About the company</span><textarea required minLength={20} maxLength={1200} value={form.about} onChange={(e) => set("about", e.target.value)} placeholder="What does your company do, and how will it use the MOVIE MAX API?" className="min-h-32 w-full resize-y rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none transition placeholder:text-muted-foreground focus:border-brand focus:ring-4 focus:ring-brand/10" /><span className="mt-1 block text-right text-[11px] text-muted-foreground">{form.about.length}/1200</span></label>
            </div>
            <button type="submit" disabled={busy} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-black text-brand-foreground disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : null}Continue to review<ArrowRight className="size-4" /></button>
          </form> : <div className="p-5 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Step 2 of 2</p><h2 className="mt-1 text-2xl font-black">Review and start your trial</h2><p className="mt-1 text-sm text-muted-foreground">Check the company record before paying.</p>
            <dl className="mt-6 divide-y divide-border rounded-2xl border border-border bg-background/50 px-4">{[["Company", form.company_name], ["Representative", form.representative], ["Country", countryName], ["Contact", form.contact], ["About", form.about]].map(([label, value]) => <div key={label} className="grid gap-1 py-3 sm:grid-cols-[120px_1fr]"><dt className="text-xs font-bold text-muted-foreground">{label}</dt><dd className="text-sm font-semibold leading-6">{value}</dd></div>)}</dl>
            <div className="mt-5 rounded-2xl border border-brand/20 bg-brand/10 p-5"><div className="flex items-start justify-between gap-4"><div><p className="text-sm font-black">Processing fee + seven-day trial</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Unlimited requests, all endpoints, protected media and one active company key.</p></div><p className="shrink-0 text-2xl font-black text-brand">$2.34</p></div></div>
            <div className="mt-6 grid gap-3 sm:grid-cols-[auto_1fr]"><button type="button" onClick={() => setStep("details")} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border px-5 text-sm font-bold"><ArrowLeft className="size-4" />Edit details</button><button type="button" onClick={() => setPaying(true)} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-black text-brand-foreground">Pay $2.34 and start trial<ArrowRight className="size-4" /></button></div>
            <p className="mt-3 text-center text-[11px] leading-5 text-muted-foreground">Mobile money, card, Google Pay, Apple Pay and PayPal are offered where available. Access starts only after confirmed payment.</p>
          </div>}
        </section>
      </div>
      <SubscribeModal open={paying} onOpenChange={setPaying} customPlan={plan} onPaid={() => { void navigate({ to: "/developer", replace: true }); }} />
    </main>
  );
}
