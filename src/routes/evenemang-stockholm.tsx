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
} from "@/components/hander/SeoLanding";
import { isStockholmMetroEvent, type EventItem } from "@/lib/hander-data";
import { isPastEvent } from "@/lib/event-jsonld";
import { formatDay, isEventVisible, useHander } from "@/lib/hander-store";
import { seoHead } from "@/lib/seo";

export const Route = createFileRoute("/evenemang-stockholm")({
  head: () =>
    seoHead({
      title: "Evenemang i Stockholm idag och framåt | Tagalong",
      description:
        "Se evenemang i Stockholm dag för dag: konserter, teater, marknader och utställningar. Datum, tider och platser från arrangörerna, uppdaterat varje dag.",
      path: "/evenemang-stockholm",
    }),
  component: EventsPage,
});

function EventsPage() {
  const store = useHander();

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

  // Dagen som rubrik gör listan lätt att läsa och ger sidan en tydlig struktur.
  const groups = useMemo(() => {
    const byDay = new Map<string, EventItem[]>();
    for (const event of events.slice(0, 60)) {
      const label = formatDay(event.date);
      const list = byDay.get(label);
      if (list) list.push(event);
      else byDay.set(label, [event]);
    }
    return [...byDay.entries()];
  }, [events]);

  return (
    <AppShell title="Evenemang" subtitle="I Stockholm" titleAs="p">
      <div className="space-y-7 p-4 pb-10">
        <LandingHeader title="Evenemang i Stockholm" lead="Datum, tider och platser" />
        <LandingIntro>
          Här samlar Tagalong evenemang i Stockholm med fast datum: konserter, teater, marknader,
          visningar och annat som händer en bestämd dag. Listan byggs från Visit Stockholms öppna
          API och Visit Sweden och uppdateras varje dag. Vi visar bara evenemang i Storstockholm,
          och tiderna är arrangörens egna.
        </LandingIntro>

        <LandingSection title="Evenemang dag för dag">
          {groups.length > 0 ? (
            <div className="space-y-5">
              {groups.map(([day, list]) => (
                <div key={day} className="space-y-2">
                  <h3 className="pt-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    {day}
                  </h3>
                  {list.map((event) => (
                    <EventList key={event.id} events={[event]} limit={1} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <LandingText>
              Inga evenemang ligger i listan just nu. Öppna kartan eller kom tillbaka senare – nya
              evenemang läggs till löpande.
            </LandingText>
          )}
          <LandingCta to="/karta">Se alla på kartan</LandingCta>
        </LandingSection>

        <LandingSection title="Så uppdateras listan">
          <LandingText>
            Ett evenemang tas bort när det är slut, så det du ser här ska fortfarande vara kvar.
            Saknar ett evenemang tid eller pris betyder det att arrangören inte har angett det – vi
            fyller aldrig i egna uppgifter.
          </LandingText>
        </LandingSection>

        <LandingNav current="/evenemang-stockholm" />
      </div>
    </AppShell>
  );
}
