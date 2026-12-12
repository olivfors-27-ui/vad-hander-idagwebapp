import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { AppShell } from "@/components/hander/AppShell";
import {
  EventList,
  LandingCta,
  LandingHeader,
  LandingIntro,
  LandingNav,
  LandingSection,
  LandingText,
  PlaceList,
  pickByType,
} from "@/components/hander/SeoLanding";
import { isStockholmMetroEvent, isStockholmMetroPlace, type PlaceType } from "@/lib/hander-data";
import { isPastEvent } from "@/lib/event-jsonld";
import { isEventVisible, useHander } from "@/lib/hander-store";
import { seoHead } from "@/lib/seo";

/** Aktiviteter som fungerar för ett helt gäng, inte bara två personer. */
const GROUP_TYPES: PlaceType[] = ["karaoke", "escape", "klattring", "gokart", "hoghojd", "sport"];

export const Route = createFileRoute("/aktiviteter-med-vanner")({
  head: () =>
    seoHead({
      title: "Aktiviteter med vänner i Stockholm – planera tillsammans | Tagalong",
      description:
        "Aktiviteter med vänner i Stockholm: karaoke, escape room, klättring, gokart och sport. Skapa en plan, dela länken och låt alla svara utan konto.",
      path: "/aktiviteter-med-vanner",
    }),
  component: FriendsPage,
});

function FriendsPage() {
  const store = useHander();

  const places = useMemo(
    () =>
      pickByType(
        store.places.filter(
          (place) => GROUP_TYPES.includes(place.type) && isStockholmMetroPlace(place),
        ),
        GROUP_TYPES,
        3,
      ),
    [store.places],
  );

  const events = useMemo(
    () =>
      store.publicEvents
        .filter(
          (event) => isEventVisible(event) && isStockholmMetroEvent(event) && !isPastEvent(event),
        )
        .slice()
        .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`)),
    [store.publicEvents],
  );

  return (
    <AppShell title="Med vänner" subtitle="I Stockholm" titleAs="p">
      <div className="space-y-7 p-4 pb-10">
        <LandingHeader title="Aktiviteter med vänner" lead="Något som passar hela gänget" />
        <LandingIntro>
          Att hitta på något med vänner fastnar ofta i gruppchatten. Här är aktiviteter i Stockholm
          som passar flera personer samtidigt, och ett enkelt sätt att bestämma: skapa en plan, dela
          länken och låt alla rösta. Ingen behöver skapa ett konto för att svara.
        </LandingIntro>

        <LandingSection title="Aktiviteter för ett gäng">
          <LandingText>
            Karaoke, escape room, klättring, gokart, höghöjdsbana och sport – sådant som blir
            roligare när ni är flera.
          </LandingText>
          {places.length > 0 ? (
            <PlaceList places={places} limit={12} />
          ) : (
            <LandingText>Öppna kartan för att se alla aktiviteter.</LandingText>
          )}
          <LandingCta to="/karta">Visa på kartan</LandingCta>
        </LandingSection>

        <LandingSection title="Bestäm utan att tjata">
          <LandingText>
            Skapa en plan med några förslag och tider. Dela länken i gruppchatten. Alla ser
            förslagen och kan svara direkt i webbläsaren, utan app och utan konto. När svaren är
            inne ser ni vilket alternativ som passar flest.
          </LandingText>
          <div className="flex flex-wrap gap-2">
            <LandingCta to="/skapa-plan">Skapa en plan</LandingCta>
            <LandingCta to="/planer">Se dina planer</LandingCta>
          </div>
        </LandingSection>

        <LandingSection title="Evenemang ni kan gå på tillsammans">
          <LandingText>
            Har ni bestämt en dag men inte vad? Titta på evenemangen som ligger närmast i tid.
          </LandingText>
          <EventList events={events} limit={5} />
          <LandingCta to="/evenemang-stockholm">Alla evenemang</LandingCta>
        </LandingSection>

        <LandingNav current="/aktiviteter-med-vanner" />
      </div>
    </AppShell>
  );
}
