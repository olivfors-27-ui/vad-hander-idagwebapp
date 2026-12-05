import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth/callback")({
  head: () => ({
    meta: [{ title: "Bekräftar inloggning – Tagalong" }],
  }),
  component: AuthCallback,
});

/** Landningssida för mejllänkar (bekräftelse/inloggning). Supabase-js växlar
 *  koden i URL:en till en session automatiskt (detectSessionInUrl); här väntar
 *  vi in det, med en manuell fallback för pkce-flödet. */
/** Supabase svarar på engelska – visa en begriplig svensk mening i stället. */
function swedishLinkError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("expired") || m.includes("invalid") || m.includes("not found")) {
    return "Länken har gått ut eller är redan använd. Skapa kontot igen eller logga in med mejl och lösenord.";
  }
  if (m.includes("access_denied") || m.includes("denied")) return "Länken nekades. Prova logga in i stället.";
  return message;
}

function AuthCallback() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const url = new URL(window.location.href);
    const urlError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
    if (urlError) {
      setError(swedishLinkError(decodeURIComponent(urlError)));
      return;
    }

    const check = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user && !cancelled) {
          toast.success("Mejlen bekräftad – du är inloggad!");
          // Tack-sidan bekräftar registreringen och länkar vidare in i appen.
          void navigate({ to: "/valkommen", replace: true });
          return true;
        }
      } catch {
        /* klienten okonfigurerad */
      }
      return false;
    };

    const run = async () => {
      if (await check()) return;
      try {
        // pkce-fallback om biblioteket inte redan växlat koden
        await supabase.auth.exchangeCodeForSession(window.location.href);
      } catch {
        /* ingen kod eller redan använd – check() avgör nedan */
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (!(await check()) && !cancelled) {
        setError("Länken verkar ogiltig eller för gammal. Logga in med mejl och lösenord.");
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-8 text-center">
      {error ? (
        <>
          <p className="text-sm font-bold text-destructive">{error}</p>
          <a href="/loggain" className="rounded-2xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">
            Till inloggningen
          </a>
        </>
      ) : (
        <>
          <Loader2 className="size-6 animate-spin text-primary" />
          <p className="text-sm font-bold">Bekräftar din mejl…</p>
        </>
      )}
    </div>
  );
}
