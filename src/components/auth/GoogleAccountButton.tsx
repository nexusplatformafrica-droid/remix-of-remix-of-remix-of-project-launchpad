import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { renderGoogleAccountButton } from "@/lib/google-one-tap";

export function GoogleAccountButton({ busy, onClick, onSuccess, onError }: {
  busy: boolean;
  onClick: () => void;
  onSuccess: () => void;
  onError: (error: unknown) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onSuccess, onError });
  callbacks.current = { onSuccess, onError };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void renderGoogleAccountButton(element, {
      onSuccess: () => callbacks.current.onSuccess(),
      onError: (error) => callbacks.current.onError(error),
      isCancelled: () => disposed,
    }).then((cleanup) => {
      if (disposed) cleanup?.();
      else { stop = cleanup; setReady(!!cleanup); }
    }).catch(() => {});
    return () => { disposed = true; stop?.(); };
  }, []);

  return <div className="relative min-h-12 w-full">
    <div ref={container} className={busy ? "pointer-events-none flex min-h-12 items-center justify-center opacity-60" : "flex min-h-12 items-center justify-center"} inert={busy} hidden={!ready} />
    {!ready && <Button variant="outline" type="button" onClick={onClick} disabled={busy} className="google-account-button h-12 w-full rounded-lg">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
      Continue with Google
    </Button>}
  </div>;
}