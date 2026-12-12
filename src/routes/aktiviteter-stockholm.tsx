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
import { DISCOVERY_TYPES, isStockholmMetroPlace } from "@/lib/hander-data";
import { isPastEvent } from "@/lib/event-jsonld";
import { isEventVisible, useHander } from "@/lib/hander-store";
import { seoHead } from "@/lib/seo";

export const Route = createFileRoute("/aktiviteter-stockholm")({
  head: () =>
    seoHead({
      title: "Aktiviteter i Stockholm – karaoke, klättring och escape room | Tagalong",
      description:
        "Aktiviteter i Stockholm som går att göra när du vill: karaoke, klättring, escape room, keramik, gokart, bad och utsiktsplatser. Adresser och karta i Tagalong.",
      path: "/aktiviteter-stockholm",
    }),
  component: ActivitiesPage,
});

function ActivitiesPage() {
  const store = useHander();

  const places = useMemo(
    () =>
      pickByType(
        store.places.filter(
          (place) => DISCOVERY_TYPES.includes(place.type) && isStockholmMetroPlace(place),
        ),
        DISCOVERY_TYPES,
        3,
      ),
    [store.places],
  );

  const events = useMemo(
    () =>
      store.publicEvents
        .filter((event) => isEventVisible(event) && !isPastEvent(event))
        .slice()
        .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`)),
    [store.publicEvents],
  );

  return (
    <AppShell title="Aktiviteter" subtitle="I Stockholm" titleAs="p">
      <div className="space-y-7 p-4 pb-10">
        <LandingHeader title="Aktiviteter i Stockholm" lead="Sådant du kan göra när du vill" />
        <LandingIntro>
          Här är aktiviteter i Stockholm som inte är bundna till ett datum: karaoke, klättring,
          escape room, keramik, gokart, bad och utsiktsplatser. Varje rad visar vilken typ av ställe
          det är, och alla finns på kartan i appen. Öppettider och priser kan ändras, så kontrollera
          hos stället innan du går dit.
        </LandingIntro>

        <LandingSection title="Aktiviteter att boka eller hoppa in på">
          {places.length > 0 ? (
            <PlaceList places={places} limit={14} />
          ) : (
            <LandingText>
              Platserna hämtas när appen laddar. Öppna kartan för att se alla ställen direkt.
            </LandingText>
          )}
          <LandingCta to="/karta">Visa på kartan</LandingCta>
        </LandingSection>

        <LandingSection title="Aktiviteter med bestämt datum">
          <LandingText>
            Konserter, visningar, marknader och andra evenemang har en fast dag och tid. Tiderna
            kommer från arrangören.
          </LandingText>
          <EventList events={events} limit={6} />
          <LandingCta to="/evenemang-stockholm">Alla evenemang</LandingCta>
        </LandingSection>

        <LandingSection title="Varifrån kommer uppgifterna?">
          <LandingText>
            Platserna kommer från Tagalongs egen lista över ställen i Stockholm. Evenemangen hämtas
            från Visit Stockholms öppna API och Visit Sweden. Vi lägger inte till tider eller priser
            som källan saknar.
          </LandingText>
        </LandingSection>

        <LandingNav current="/aktiviteter-stockholm" />
      </div>
    </AppShell>
  );
}
