import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Building2, Check, Code2, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import type { CountryCode } from "libphonenumber-js";
import { toast } from "sonner";
import logoSrc from "@/assets/moviemax-logo.png";
import posterWall from "@/assets/developer-real-movie-posters.jpg.asset.json";
import { CountryPhoneInput } from "@/components/auth/CountryPhoneInput";
import { useAuth } from "@/hooks/useAuth";
import { authMessage, signInWithGoogle, signInWithIdentifier, signUpWithIdentifier } from "@/lib/db";
import { accountPhone } from "@/lib/phone-country";
import { Button } from "@/components/ui/button";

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
  const field = "h-12 w-full rounded-lg border border-border bg-card px-4 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-brand focus:ring-4 focus:ring-brand/10";

  return (
    <main className="relative grid min-h-screen bg-background lg:grid-cols-2">
      <section className="relative hidden overflow-hidden border-r border-border p-12 lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute inset-0"><img src={posterWall.url} alt="" className="size-full object-cover" /><div className="absolute inset-0 bg-background/65" /></div>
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

      <section className="flex min-h-screen flex-col bg-background px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between gap-4"><Link to="/" className="inline-block"><img src={logoSrc} alt="MOVIE MAX" className="h-8 w-auto" /></Link><span className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><ShieldCheck className="size-4 text-brand" />Secure sign-in</span></div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <div className="mb-5">
            <span className="mb-5 grid size-12 place-items-center rounded-lg border border-brand/20 bg-brand/10 text-brand"><Building2 className="size-6" /></span>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Developer portal</p><h2 className="mt-3 text-3xl font-black">{mode === "signin" ? "Welcome back" : "Create your account"}</h2>
          </div>
          <p className="mb-6 text-sm leading-6 text-muted-foreground">{mode === "signin" ? "Sign in to continue to your company registration or dashboard." : "Start here, then register your company and pay the processing fee."}</p>
          <Button variant="outline" type="button" onClick={() => void google()} disabled={busy} className="h-12 w-full gap-3 rounded-lg bg-card font-bold">
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1A6.2 6.2 0 1 1 12 5.8c1.8 0 3 .8 3.7 1.4l2.5-2.4A9.8 9.8 0 1 0 12 21.8c5.6 0 9.4-3.9 9.4-9.5 0-.6-.06-1.1-.16-1.6H12Z" /></svg>
            Continue with Google
          </Button>
          <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground"><span className="h-px flex-1 bg-border" />or use your account<span className="h-px flex-1 bg-border" /></div>
          <form onSubmit={submit} className="space-y-5">
            {mode === "signup" && <label className="block"><span className="mb-2 block text-xs font-semibold">Full name</span><input required minLength={2} maxLength={100} placeholder="Your full name" value={name} onChange={(e) => setName(e.target.value)} className={field} autoComplete="name" /></label>}
            <label className="block"><span className="mb-2 block text-xs font-semibold">{mode === "signup" ? "Work email" : "Email or phone number"}</span><input required maxLength={254} placeholder={mode === "signup" ? "you@company.com" : "Enter your email or phone number"} value={identifier} onChange={(e) => setIdentifier(e.target.value)} className={field} autoComplete="username" /></label>
            {mode === "signup" && <CountryPhoneInput country={country} onCountryChange={setCountry} phone={phone} onPhoneChange={setPhone} disabled={busy} />}
            <label className="block"><span className="mb-2 block text-xs font-semibold">Password</span><input required type="password" minLength={6} maxLength={200} placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} autoComplete={mode === "signin" ? "current-password" : "new-password"} /></label>
            <Button type="submit" disabled={busy || loading} className="h-12 w-full rounded-lg bg-brand font-bold text-brand-foreground hover:bg-brand/90">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}{mode === "signin" ? "Sign in to developer portal" : "Create account"}<ArrowRight className="size-4" />
            </Button>
          </form>
          <Button variant="link" type="button" onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="mt-5 h-auto w-full whitespace-normal text-center text-sm font-semibold text-muted-foreground hover:text-foreground">{mode === "signin" ? "New to MOVIE MAX? Create an account" : "Already registered? Sign in"}</Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">MOVIE MAX · Developer access</p>
      </section>
    </main>
  );
}
