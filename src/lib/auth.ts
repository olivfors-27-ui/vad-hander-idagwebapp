// Kontosystem: session-hantering + registrering/inloggning via Supabase Auth.
// Klienten (src/integrations/supabase/client.ts) kastar om env-variabler saknas –
// därför fångar allt här fel och exponerar ett `configured`-läge istället, så att
// appen fortsätter fungera utan konton (samma filosofi som plans-API:et).

import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { appUrl } from "@/lib/app-url";
import { ensureProfile } from "@/lib/profiles";

export type Account = {
  id: string;
  email: string;
  name: string;
  username: string;
  avatarEmoji: string;
  isModerator: boolean;
};

type ProfileFields = {
  name?: string;
  username?: string;
  avatarEmoji?: string;
  isModerator?: boolean;
};

let configBroken = false;
try {
  // Trigga proxyn: utan env-variabler kastar createSupabaseClient här.
  void supabase.auth.getSession();
} catch {
  configBroken = true;
}

// Platshållarvärden (t.ex. https://placeholder.supabase.co) räknas inte som en
// riktig Supabase-installation: då skulle inloggningen bara mötas av
// nätverksfel. I det läget används demoläget i stället.
const supabaseUrlForCheck =
  (typeof import.meta !== "undefined" && import.meta.env?.["VITE_SUPABASE_URL"]) ||
  (typeof process !== "undefined" ? process.env?.["SUPABASE_URL"] : undefined) ||
  "";
const PLACEHOLDER_PATTERN = /(placeholder|example\.com|your[-_]?project|changeme|dummy|\.test)/i;
const realSupabaseConfigured =
  !configBroken && Boolean(supabaseUrlForCheck) && !PLACEHOLDER_PATTERN.test(supabaseUrlForCheck);

/** true när Supabase-env finns – då sköts konton av Supabase Auth. */
export const isAuthConfigured = () => realSupabaseConfigured;

/** true när appen körs utan riktig Supabase och i stället använder ett lokalt demokonto. */
export const isLocalDemoAccount = () => !realSupabaseConfigured;

// ─── Lokalt demokonto (används ENDAST när Supabase-env saknas) ───────────────
// Prototypfallback: utan Supabase-nycklar ska det ändå gå att logga in på den
// här enheten. Kontot ligger i localStorage och lösenordet skyddas bara av en
// enkel icke-kryptografisk hash. Det här är INTE säker autentisering – det är
// ett demoläge för preview/prototyp och används aldrig när Supabase är
// konfigurerat (då går allt via supabase.auth som vanligt).
const LOCAL_ACCOUNT_KEY = "hander.local-account.v1";
// Sessionen hålls separat från kontot: utloggning ska inte radera uppgifterna,
// annars skulle lösenordet aldrig kunna kontrolleras vid nästa inloggning.
const LOCAL_SESSION_KEY = "hander.local-session.v1";
const LOCAL_AUTH_EVENT = "hander:local-auth";

type LocalAccount = Account & { passwordHash: string };

const hashPassword = (value: string): string => {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
};

const usernameFromEmail = (email: string): string => {
  const base = (email.split("@")[0] ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "");
  const trimmed = base.slice(0, 20);
  return trimmed.length >= 3 ? trimmed : `demo${trimmed}`.slice(0, 20);
};

const readLocalAccount = (): LocalAccount | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalAccount>;
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.email !== "string") return null;
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name || parsed.email.split("@")[0] || "Användare",
      username: parsed.username || usernameFromEmail(parsed.email),
      avatarEmoji: parsed.avatarEmoji || "🙂",
      isModerator: false,
      passwordHash: parsed.passwordHash ?? "",
    };
  } catch {
    return null;
  }
};

const toAccount = (local: LocalAccount): Account => ({
  id: local.id,
  email: local.email,
  name: local.name,
  username: local.username,
  avatarEmoji: local.avatarEmoji,
  isModerator: local.isModerator,
});

const writeLocalAccount = (account: LocalAccount): void => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_ACCOUNT_KEY, JSON.stringify(account));
  window.dispatchEvent(new Event(LOCAL_AUTH_EVENT));
};

const readLocalSessionId = (): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(LOCAL_SESSION_KEY);
  } catch {
    return null;
  }
};

const startLocalSession = (id: string): void => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_SESSION_KEY, id);
  window.dispatchEvent(new Event(LOCAL_AUTH_EVENT));
};

const endLocalSession = (): void => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LOCAL_SESSION_KEY);
  window.dispatchEvent(new Event(LOCAL_AUTH_EVENT));
};

/** Kontot som är inloggat just nu (kräver både konto och matchande session). */
const readSignedInAccount = (): LocalAccount | null => {
  const account = readLocalAccount();
  if (!account) return null;
  return readLocalSessionId() === account.id ? account : null;
};

/** Minimal sessionsliknande struktur så att inloggningsflödet fungerar lokalt. */
const localSession = (local: LocalAccount): Session =>
  ({
    access_token: "local-demo",
    refresh_token: "local-demo",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: {
      id: local.id,
      email: local.email,
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {
        name: local.name,
        username: local.username,
        avatar_emoji: local.avatarEmoji,
      },
      created_at: new Date().toISOString(),
    },
  }) as unknown as Session;

const newLocalAccount = (email: string, name?: string, username?: string, password = ""): LocalAccount => ({
  id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `local-${Date.now()}`,
  email: email.trim().toLowerCase(),
  name: name?.trim() || email.split("@")[0] || "Användare",
  username: (username?.trim() || usernameFromEmail(email)).toLowerCase(),
  avatarEmoji: "🙂",
  isModerator: false,
  passwordHash: hashPassword(password),
});

function signUpLocal(name: string, username: string, email: string, password: string): AuthResult {
  const cleanEmail = email.trim().toLowerCase();
  const existing = readLocalAccount();
  const account = newLocalAccount(cleanEmail, name, username, password);
  // Ett lokalt konto per enhet: registrerar man en ny mejl ersätts det gamla.
  const saved = {
    ...account,
    id: existing && existing.email === cleanEmail ? existing.id : account.id,
  };
  writeLocalAccount(saved);
  startLocalSession(saved.id);
  return { ok: true };
}

function signInLocal(email: string, password: string): AuthResult {
  const cleanEmail = email.trim().toLowerCase();
  const existing = readLocalAccount();
  if (!existing) {
    // Första inloggningen på enheten skapar demolägret direkt, så att vem som
    // helst kan prova appen i preview utan att registrera sig först.
    const created = newLocalAccount(cleanEmail, undefined, undefined, password);
    writeLocalAccount(created);
    startLocalSession(created.id);
    return { ok: true };
  }
  if (existing.email !== cleanEmail) return { ok: false, error: "Fel mejl eller lösenord." };
  if (existing.passwordHash !== hashPassword(password)) {
    return { ok: false, error: "Fel mejl eller lösenord." };
  }
  startLocalSession(existing.id);
  return { ok: true };
}

const accountFrom = (user: User, profile?: ProfileFields): Account => {
  const meta = (user.user_metadata ?? {}) as { name?: string; username?: string; avatar_emoji?: string };
  const emailName = user.email?.split("@")[0];
  return {
    id: user.id,
    email: user.email ?? "",
    name: profile?.name || meta.name || emailName || "Användare",
    username: profile?.username || meta.username || emailName || "",
    avatarEmoji: profile?.avatarEmoji || meta.avatar_emoji || "🙂",
    isModerator: Boolean(profile?.isModerator),
  };
};

/** Laddar profilraden (namn, användarnamn, emoji och moderatorroll). */
export async function loadProfile(userId: string): Promise<ProfileFields> {
  try {
    const { data } = await supabase
      .from("profiles")
      .select("name, username, avatar_emoji, is_moderator")
      .eq("id", userId)
      .maybeSingle();
    if (!data) return {};
    const row = data as {
      name: string;
      username: string;
      avatar_emoji: string;
      is_moderator: boolean;
    };
    return {
      name: row.name,
      username: row.username,
      avatarEmoji: row.avatar_emoji,
      isModerator: Boolean(row.is_moderator),
    };
  } catch {
    return {};
  }
}

/** Prenumerera på inloggningsläget. Returnerar cleanup-funktion. */
export function watchAccount(onChange: (account: Account | null) => void): () => void {
  if (!realSupabaseConfigured) {
    const emit = () => {
      const local = readSignedInAccount();
      onChange(local ? toAccount(local) : null);
    };
    emit();
    if (typeof window === "undefined") return () => undefined;
    window.addEventListener(LOCAL_AUTH_EVENT, emit);
    window.addEventListener("storage", emit);
    return () => {
      window.removeEventListener(LOCAL_AUTH_EVENT, emit);
      window.removeEventListener("storage", emit);
    };
  }
  let active = true;

  const apply = async (user: User | null) => {
    if (!user) {
      onChange(null);
      return;
    }
    let profile = await loadProfile(user.id);
    // Säkerhetsnät: konton som skapades innan profil-triggern fanns får en
    // publik profilrad här, så att de går att hitta och följa.
    if (!profile.username) {
      const created = await ensureProfile({
        id: user.id,
        name: profile.name ?? user.user_metadata?.["name"] ?? user.email?.split("@")[0] ?? "",
        email: user.email ?? "",
      }).catch(() => null);
      if (created) {
        profile = {
          name: created.name,
          username: created.username,
          avatarEmoji: created.avatarEmoji,
          isModerator: created.isModerator,
        };
      }
    }
    if (!active) return;
    onChange(accountFrom(user, profile));
  };

  void supabase.auth
    .getSession()
    .then(({ data }) => apply(data.session?.user ?? null))
    .catch(() => onChange(null));

  const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
    void apply(session?.user ?? null);
  });

  return () => {
    active = false;
    void sub.subscription.unsubscribe();
  };
}

export async function currentSession(): Promise<Session | null> {
  if (!realSupabaseConfigured) {
    const local = readSignedInAccount();
    return local ? localSession(local) : null;
  }
  try {
    const { data } = await supabase.auth.getSession();
    return data.session;
  } catch {
    return null;
  }
}

export type AuthResult = { ok: true } | { ok: false; error: string };

/**
 * Registrera konto. `emailRedirectTo` använder appens publika bas-URL
 * (VITE_APP_URL) – aldrig localhost – och landar på /auth/callback som i sin
 * tur visar tack-sidan.
 */
export async function signUp(
  name: string,
  username: string,
  email: string,
  password: string,
): Promise<AuthResult> {
  if (!realSupabaseConfigured) return signUpLocal(name, username, email, password);
  try {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name, username, avatar_emoji: "🙂" },
        emailRedirectTo: appUrl("/auth/callback"),
      },
    });
    if (error) return { ok: false, error: swedishAuthError(error.message) };
    return { ok: true };
  } catch {
    return { ok: false, error: "Konton är inte konfigurerade ännu." };
  }
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (!realSupabaseConfigured) return signInLocal(email, password);
  try {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: swedishAuthError(error.message) };
    return { ok: true };
  } catch {
    return { ok: false, error: "Konton är inte konfigurerade ännu." };
  }
}

export async function signOut(): Promise<void> {
  if (!realSupabaseConfigured) {
    endLocalSession();
    return;
  }
  try {
    await supabase.auth.signOut();
  } catch {
    /* redan utloggad */
  }
}

/** Översätt Supabases engelska fel till korta svenska meningar. */
function swedishAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("already registered") || m.includes("already exists")) return "Det finns redan ett konto med den mejlen.";
  if (m.includes("invalid login")) return "Fel mejl eller lösenord.";
  if (m.includes("email not confirmed")) return "Bekräfta din mejl först – kolla inkorgen.";
  if (m.includes("password") && m.includes("least")) return "Lösenordet måste vara minst 6 tecken.";
  if (m.includes("rate limit")) return "För många försök – vänta en stund.";
  if (m.includes("valid email")) return "Ange en giltig mejladress.";
  return message;
}

/** React-hook: aktuell inloggning (null = utloggad). */
export function useAccount(): Account | null {
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => watchAccount(setAccount), []);
  return account;
}

/** Profil för ett konto (namn, användarnamn, emoji) – null medan den hämtas. */
export function useProfile(userId: string | undefined): ProfileFields | null {
  const [profile, setProfile] = useState<ProfileFields | null>(null);
  useEffect(() => {
    setProfile(null);
    if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return;
    let alive = true;
    void loadProfile(userId)
      .then((loaded) => {
        if (alive && (loaded.name || loaded.username)) setProfile(loaded);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId]);
  return profile;
}

/**
 * Hämta visningsnamnet för ett användar-id via profil-tabellen (läsbar publikt
 * enligt RLS-politiken "Profiles are public"). Används för att säkerställa att
 * arrangör/inbjudare aldrig visas som "Okänd" för riktiga konton – även för
 * event som skapades innan organizerName sparades på eventet.
 */
export function useProfileName(userId: string | undefined, hint?: string | undefined): string | undefined {
  const [name, setName] = useState<string | undefined>(hint);
  useEffect(() => {
    if (hint) {
      setName(hint);
      return;
    }
    if (!userId) return;
    let alive = true;
    void loadProfile(userId)
      .then((profile) => {
        if (alive && profile.name) setName(profile.name);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId, hint]);
  return name;
}
