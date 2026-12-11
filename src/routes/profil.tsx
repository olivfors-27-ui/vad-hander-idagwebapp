import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, Bell, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/hander/AppShell";
import { DesktopProfile } from "@/components/hander/DesktopProfile";
import { Avatar, EventRow } from "@/components/hander/EventBits";
import { ME, userById, type User } from "@/lib/hander-data";
import { hasEnded, useHander } from "@/lib/hander-store";
import { fetchProfilesByIds, type Profile } from "@/lib/profiles";
import { signOut, updateAvatarEmoji } from "@/lib/auth";
import { toast } from "sonner";
import { useDesktop } from "@/lib/use-desktop";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/profil")({
  head: () => ({
    meta: [
      { title: "Min profil – Tagalong" },
      { name: "description", content: "Dina event, sparade favoriter och personer du följer." },
      { property: "og:title", content: "Min profil – Tagalong" },
      { property: "og:description", content: "Håll koll på dina event och vänner på Tagalong." },
    ],
  }),
  component: ProfilePage,
});

// Vanliga profilbilder. Fältet tar emot vilken emoji som helst.
const AVATAR_PRESETS = [
  "🙂",
  "😎",
  "🥳",
  "🦊",
  "🐱",
  "🐶",
  "🐼",
  "🦄",
  "🐸",
  "🌟",
  "🔥",
  "🎧",
  "⚽️",
  "🌈",
  "🍕",
  "🚀",
];

function ProfilePage() {
  const store = useHander();
  const desktop = useDesktop();
  const me = userById(ME);
  const [tab, setTab] = useState<"kommande" | "mina">("kommande");
  const [followingPeople, setFollowingPeople] = useState<Profile[]>([]);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [avatarDraft, setAvatarDraft] = useState("");
  const [avatarSaving, setAvatarSaving] = useState(false);

  const saveAvatar = async () => {
    if (!avatarDraft.trim()) {
      toast.error("Välj en emoji först.");
      return;
    }
    setAvatarSaving(true);
    const result = await updateAvatarEmoji(avatarDraft);
    setAvatarSaving(false);
    if (result.ok) {
      toast.success("Profilbilden är sparad");
      setAvatarOpen(false);
    } else {
      toast.error(result.error);
    }
  };

  // Riktiga profiler för den man följer (inga demokonton).
  useEffect(() => {
    if (!store.account) {
      setFollowingPeople([]);
      return;
    }
    let active = true;
    void fetchProfilesByIds(store.following)
      .then((people) => {
        if (active) setFollowingPeople(people);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [store.account, store.following]);

  // Kommande = event jag följer (intresserad av), Mina event = event jag organiserar.
  const meId = store.me;
  const upcoming = store.events.filter(
    (e) => !hasEnded(e) && (store.interested.includes(e.id) || e.interested.includes(meId)),
  );
  // Inloggade ser sina riktiga event (organizerId = användar-id); fallback till
  // ME fångar demo-event skapade före kontosystemet.
  const mine = store.myEvents.filter((e) => e.organizerId === meId || e.organizerId === ME);
  // Desktop (≥1024px): egen profil­layout. Mobilvyn nedan är oförändrad.
  if (desktop) {
    return (
      <AppShell title="Profil">
        <DesktopProfile />
      </AppShell>
    );
  }

  const followingUsers: User[] = followingPeople.map((person) => ({
    id: person.id,
    name: person.name,
    username: `@${person.username}`,
    bio: "",
    avatar: person.avatarEmoji,
    color: "#8C7A6B",
    followers: 0,
    following: 0,
    verified: person.isModerator,
  }));

  return (
    <AppShell title="Profil" subtitle={`${store.following.length} du följer · ${me.followers} följare`}>
      <div className="space-y-5 p-4">
        {store.account ? (
          <div className="flex items-center gap-4">
            <div className="flex shrink-0 flex-col items-center gap-1">
              <div className="flex size-16 items-center justify-center rounded-2xl bg-accent text-4xl">
                {store.account.avatarEmoji}
              </div>
              <button
                type="button"
                onClick={() => {
                  setAvatarDraft(store.account?.avatarEmoji ?? "🙂");
                  setAvatarOpen((open) => !open);
                }}
                aria-expanded={avatarOpen}
                className="text-[11px] font-bold text-primary underline-offset-2 hover:underline"
              >
                Byt bild
              </button>
            </div>
            <div className="flex-1">
              <h2 className="flex items-center gap-1 font-display text-lg font-bold">
                {store.account.name}
                {store.account.isModerator && (
                  <span className="rounded-full bg-[#DDE3F8] px-2 py-0.5 text-[10px] font-bold uppercase text-[#3B4CAD]">
                    Moderator
                  </span>
                )}
              </h2>
              <p className="text-xs text-muted-foreground">
                @{store.account.username} · {store.account.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-xl border border-border px-3 py-2 text-[11px] font-bold text-muted-foreground"
            >
              Logga ut
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <Avatar user={me} size={64} />
            <div className="flex-1">
              <h2 className="font-display text-lg font-bold">{me.name}</h2>
              <p className="text-xs text-muted-foreground">{me.username}</p>
              <p className="mt-1 text-xs">
                <span className="font-bold">{me.followers}</span> följare ·{" "}
                <span className="font-bold">{store.following.length}</span> följer
              </p>
            </div>
            <Link
              to="/loggain"
              className="rounded-xl bg-primary px-3 py-2 text-[11px] font-bold text-primary-foreground shadow-[var(--shadow-pin)]"
            >
              Logga in
            </Link>
          </div>
        )}
        {store.account && avatarOpen && (
          <div className="rounded-2xl border border-border bg-card p-3">
            <p className="text-xs font-bold">Välj en emoji som profilbild</p>
            <div className="mt-2 grid grid-cols-8 gap-1">
              {AVATAR_PRESETS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setAvatarDraft(emoji)}
                  aria-pressed={avatarDraft === emoji}
                  aria-label={`Välj ${emoji}`}
                  className={cn(
                    "flex h-9 items-center justify-center rounded-xl text-xl",
                    avatarDraft === emoji ? "bg-primary/15 ring-2 ring-primary" : "bg-secondary/60",
                  )}
                >
                  {emoji}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                value={avatarDraft}
                onChange={(event) => setAvatarDraft(event.target.value)}
                placeholder="Eller skriv vilken emoji som helst"
                aria-label="Egen emoji"
                maxLength={8}
                className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-center text-lg"
              />
              <button
                type="button"
                onClick={() => void saveAvatar()}
                disabled={avatarSaving}
                className="shrink-0 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-60"
              >
                {avatarSaving ? "Sparar…" : "Spara"}
              </button>
            </div>
          </div>
        )}

        {!store.account && <p className="text-sm text-muted-foreground">{me.bio}</p>}

        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/foljer"
            className="rounded-2xl bg-[#F7E5D5] px-3 py-3 text-center text-xs font-bold text-[#E45048] shadow-[0_3px_0_rgba(112,28,23,.18)] active:translate-y-[2px]"
          >
            👥 Följer-flöde
          </Link>
          <Link
            to="/notiser"
            className="rounded-2xl bg-[#DDE3F8] px-3 py-3 text-center text-xs font-bold text-[#3B4CAD] shadow-[0_3px_0_rgba(59,76,173,.18)] active:translate-y-[2px]"
          >
            <Bell className="mx-auto mb-1 h-4 w-4" /> Notiser
          </Link>
        </div>

        <Link
          to="/arrangor"
          className="flex items-center justify-center gap-2 rounded-2xl bg-[#E57657] px-4 py-3.5 text-center text-sm font-bold text-[#FFFDF9] shadow-[0_3px_0_rgba(112,28,23,.25)] active:translate-y-[2px]"
        >
          <BarChart3 className="h-4 w-4" /> Arrangörspanel – event & statistik
        </Link>

        {store.isModerator && (
          <Link
            to="/admin"
            className="flex items-center justify-center gap-2 rounded-2xl bg-[#DDE3F8] px-4 py-3 text-center text-sm font-bold text-[#3B4CAD]"
          >
            <Sparkles className="h-4 w-4" /> Moderering – granska väntande event
          </Link>
        )}

        <div className="flex rounded-full bg-[#F7E5D5] p-1">
          {(
            [
              ["kommande", "Kommande"],
              ["mina", "Mina event"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                "flex-1 rounded-full px-2 py-2 text-[11px] font-bold uppercase transition-colors",
                tab === id
                  ? "bg-[#E57657] text-[#FFFDF9] shadow-[0_2px_0_rgba(112,28,23,.2)]"
                  : "text-[#8C7A6B]",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {tab === "kommande" &&
            (upcoming.length ? (
              upcoming.map((e) => <EventRow key={e.id} event={e} />)
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Inget kommande än – hitta något på kartan!
              </p>
            ))}

          {tab === "mina" &&
            (mine.length ? (
              mine.map((e) => (
                <Link
                  key={e.id}
                  to="/event/$id/hantera"
                  params={{ id: e.id }}
                  className="block space-y-1"
                >
                  <EventRow event={e} />
                  <p className="pl-2 text-[11px] font-bold uppercase tracking-wide">
                    {e.status === "approved" && <span className="text-success">Godkänt</span>}
                    {e.status === "pending" && (
                      <span className="text-warning-foreground">Under granskning</span>
                    )}
                    {e.status === "rejected" && (
                      <span className="text-destructive">Avvisad · {e.rejectionReason}</span>
                    )}
                    {(e.sponsored || e.promoted) && (
                      <span className="ml-2 inline-flex items-center gap-1 text-muted-foreground">
                        <Sparkles className="h-3 w-3 text-primary" /> Sponsrat
                      </span>
                    )}
                  </p>
                </Link>
              ))
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Du har inte skapat några event än.
              </p>
            ))}
        </div>

        <div>
          <h3 className="mb-2 font-display text-base font-bold">Du följer</h3>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {followingUsers.map((u) => (
              <Link
                key={u.id}
                to="/anvandare/$username"
                params={{ username: u.username.replace("@", "") }}
                className="w-24 shrink-0 rounded-2xl border border-border p-3 text-center"
              >
                <Avatar user={u} size={40} />
                <p className="mt-1 truncate text-xs font-bold">{u.name.split(" ")[0]}</p>
                <p className="truncate text-[10px] text-muted-foreground">{u.username}</p>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
