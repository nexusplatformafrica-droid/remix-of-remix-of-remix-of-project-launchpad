import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Building2, Check, Code2, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import type { CountryCode } from "libphonenumber-js";
import { toast } from "sonner";
import logoSrc from "@/assets/moviemax-logo.png";
import bgSrc from "@/assets/whatsapp-movie-wall-clean.jpg";
import { CountryPhoneInput } from "@/components/auth/CountryPhoneInput";
import { useAuth } from "@/hooks/useAuth";
import { authMessage, signInWithGoogle, signInWithIdentifier, signUpWithIdentifier } from "@/lib/db";
import { accountPhone } from "@/lib/phone-country";

export const Route = createFileRoute("/developer_/login")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {},
  head: () => ({ meta: [
    { title: "Developer Sign In — MOVIE MAX" },
    { name: "description", content: "Sign in to register your company, manage your MOVIE MAX API keys and open the developer dashboard." },
    { property: "og:title", content: "Developer Sign In — MOVIE MAX" },
    { property: "og:description", content: "Secure company developer access for the MOVIE MAX API." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: DeveloperLogin,
});

function safeRedirect(value: string | undefined) {
  return value && value.startsWith("/developer") && !value.startsWith("//") ? value : "/developer";
}

function DeveloperLogin() {
  const { user, loading, refresh } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const destination = safeRedirect(search.redirect);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState<CountryCode>("UG");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) void navigate({ to: destination, replace: true });
  }, [loading, user, destination, navigate]);

  const finish = async () => {
    refresh();
    await navigate({ to: destination, replace: true });
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const normalized = accountPhone(phone, country);
        if (!normalized) throw new Error("Enter a valid phone number for the selected country.");
        await signUpWithIdentifier({ identifier, password, name, phone: normalized, country });
        toast.success("Your account is ready.");
      } else {
        await signInWithIdentifier(identifier, password);
        toast.success("Welcome back.");
      }
      await finish();
    } catch (error) {
      toast.error(authMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const google = async () => {
    setBusy(true);
    try { await signInWithGoogle(); await finish(); }
    catch (error) { toast.error(authMessage(error)); }
    finally { setBusy(false); }
  };
  const field = "h-12 w-full rounded-xl border border-border bg-background px-4 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-brand focus:ring-4 focus:ring-brand/10";

  return (
    <main className="grid min-h-screen relative isolate lg:grid-cols-[1.05fr_0.95fr]">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10"><img src={bgSrc} alt="" className="size-full object-cover" /><div className="absolute inset-0 bg-background/80 backdrop-blur-[2px]" /></div>
      <section className="relative hidden overflow-hidden border-r border-border bg-card/60 p-12 backdrop-blur-md lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -left-32 top-1/3 size-96 rounded-full bg-brand/10 blur-3xl" />
        <Link to="/" className="relative w-fit"><img src={logoSrc} alt="MOVIE MAX" className="h-9 w-auto" /></Link>
        <div className="relative max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand/10 px-3 py-1 text-xs font-bold text-brand"><Code2 className="size-3.5" /> MOVIE MAX FOR DEVELOPERS</span>
          <h1 className="mt-6 text-5xl font-black leading-[1.04] tracking-tight">One account.<br />Your entire API business.</h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-muted-foreground">Register your company, invite your team and ship with protected catalog, streaming and download APIs.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {["Seven-day unlimited trial", "One secure company API key", "Developer, billing and viewer roles", "Protected media links"].map((item) => <div key={item} className="flex items-center gap-2 text-sm font-semibold"><span className="grid size-6 place-items-center rounded-full bg-brand/10 text-brand"><Check className="size-3.5" /></span>{item}</div>)}
          </div>
        </div>
        <p className="relative flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 text-brand" /> Your password stays with the secure sign-in provider.</p>
      </section>

      <section className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-10 inline-block lg:hidden"><img src={logoSrc} alt="MOVIE MAX" className="h-8 w-auto" /></Link>
          <div className="mb-7 flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-brand/10 text-brand"><Building2 className="size-5" /></span>
            <div><p className="text-xs font-bold uppercase tracking-widest text-brand">Developer portal</p><h2 className="text-2xl font-black tracking-tight">{mode === "signin" ? "Welcome back" : "Create your account"}</h2></div>
          </div>
          <p className="mb-6 text-sm leading-6 text-muted-foreground">{mode === "signin" ? "Sign in to continue to your company registration or dashboard." : "Start here, then register your company and pay the processing fee."}</p>
          <button type="button" onClick={() => void google()} disabled={busy} className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border bg-card text-sm font-bold transition hover:bg-accent disabled:opacity-50">
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1A6.2 6.2 0 1 1 12 5.8c1.8 0 3 .8 3.7 1.4l2.5-2.4A9.8 9.8 0 1 0 12 21.8c5.6 0 9.4-3.9 9.4-9.5 0-.6-.06-1.1-.16-1.6H12Z" /></svg>
            Continue with Google
          </button>
          <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-px flex-1 bg-border" />or use your account<span className="h-px flex-1 bg-border" /></div>
          <form onSubmit={submit} className="space-y-3">
            {mode === "signup" && <input required minLength={2} maxLength={100} placeholder="Your full name" value={name} onChange={(e) => setName(e.target.value)} className={field} autoComplete="name" />}
            <input required maxLength={254} placeholder={mode === "signup" ? "Work email" : "Email or phone number"} value={identifier} onChange={(e) => setIdentifier(e.target.value)} className={field} autoComplete="username" />
            {mode === "signup" && <CountryPhoneInput country={country} onCountryChange={setCountry} phone={phone} onPhoneChange={setPhone} disabled={busy} />}
            <input required type="password" minLength={6} maxLength={200} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} autoComplete={mode === "signin" ? "current-password" : "new-password"} />
            <button type="submit" disabled={busy || loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-black text-brand-foreground transition hover:opacity-90 disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}{mode === "signin" ? "Sign in to developer portal" : "Create account"}<ArrowRight className="size-4" />
            </button>
          </form>
          <button type="button" onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="mt-5 w-full text-center text-sm font-semibold text-muted-foreground hover:text-foreground">{mode === "signin" ? "New to MOVIE MAX? Create an account" : "Already registered? Sign in"}</button>
        </div>
      </section>
    </main>
  );
}
