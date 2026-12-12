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
  sortPlaces,
} from "@/components/hander/SeoLanding";
import { isStockholmMetroEvent, isStockholmMetroPlace, type PlaceType } from "@/lib/hander-data";
import { isPastEvent, todayInStockholm } from "@/lib/event-jsonld";
import { isEventVisible, useHander } from "@/lib/hander-store";
import { seoHead } from "@/lib/seo";

const OUTDOOR_TYPES: PlaceType[] = ["park", "bad", "utsikt", "sevardhet"];

export const Route = createFileRoute("/saker-att-gora-idag")({
  head: () =>
    seoHead({
      title: "Saker att göra idag i Stockholm – evenemang och tips | Tagalong",
      description:
        "Saker att göra idag i Stockholm: evenemang som händer i dag, museer, parker, bad och utsiktsplatser. Se tider och platser, och hitta på kartan.",
      path: "/saker-att-gora-idag",
    }),
  component: ThingsToDoPage,
});

function ThingsToDoPage() {
  const store = useHander();
  const today = todayInStockholm();

  const upcoming = useMemo(
    () =>
      store.publicEvents
        .filter(
          (event) => isEventVisible(event) && isStockholmMetroEvent(event) && !isPastEvent(event),
        )
        .slice()
        .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`)),
    [store.publicEvents],
  );

  const todayEvents = useMemo(
    () => upcoming.filter((event) => event.date === today),
    [upcoming, today],
  );

  const culture = useMemo(
    () =>
      sortPlaces(
        store.places.filter((place) => place.type === "museum" && isStockholmMetroPlace(place)),
      ),
    [store.places],
  );

  const outdoors = useMemo(
    () =>
      pickByType(
        store.places.filter(
          (place) => OUTDOOR_TYPES.includes(place.type) && isStockholmMetroPlace(place),
        ),
        OUTDOOR_TYPES,
        3,
      ),
    [store.places],
  );

  return (
    <AppShell title="Idag" subtitle="Saker att göra" titleAs="p">
      <div className="space-y-7 p-4 pb-10">
        <LandingHeader title="Saker att göra idag" lead="I Stockholm, just nu" />
        <LandingIntro>
          Stockholm har både sådant som händer en bestämd dag och sådant som går att göra när som
          helst. Här är en översikt: vad som händer idag, vilka museer och kulturställen som finns,
          och var du kan vara utomhus. Alla platser ligger i Storstockholm.
        </LandingIntro>

        <LandingSection title="Vad som händer idag">
          {todayEvents.length > 0 ? (
            <EventList events={todayEvents} limit={5} />
          ) : (
            <LandingText>
              Inga evenemang är inlagda för just idag. Titta på listan över kommande dagar i
              stället.
            </LandingText>
          )}
          <LandingCta to="/evenemang-stockholm">Kommande evenemang</LandingCta>
        </LandingSection>

        <LandingSection title="Museer och kultur">
          <LandingText>
            Museer och kulturställen som går att besöka utan att boka en viss tid. Öppettider står
            hos respektive ställe.
          </LandingText>
          {culture.length > 0 ? (
            <PlaceList places={culture} limit={10} />
          ) : (
            <LandingText>Öppna kartan för att se alla kulturställen.</LandingText>
          )}
        </LandingSection>

        <LandingSection title="Utomhus, bad och utsikt">
          <LandingText>
            Parker, badplatser och utsiktsplatser i Stockholm – bra när vädret är fint och du inte
            vill boka något.
          </LandingText>
          {outdoors.length > 0 ? <PlaceList places={outdoors} limit={10} /> : null}
          <LandingCta to="/karta">Visa på kartan</LandingCta>
        </LandingSection>

        <LandingSection title="Ska ni bestämma tillsammans?">
          <LandingText>
            Tagalong har planer för grupper: välj förslag, dela en länk och låt alla svara. Ingen
            behöver skapa ett konto för att svara.
          </LandingText>
          <LandingCta to="/aktiviteter-med-vanner">Aktiviteter med vänner</LandingCta>
        </LandingSection>

        <LandingNav current="/saker-att-gora-idag" />
      </div>
    </AppShell>
  );
}
