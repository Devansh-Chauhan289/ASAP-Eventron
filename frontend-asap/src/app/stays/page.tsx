"use client";

import { AppShell } from "@/components/AppShell";
import { Reveal } from "@/components/Reveal";
import { HotelSearchPanel } from "@/components/stays/HotelSearchPanel";

export default function StaysPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 pt-6 md:px-6">
        <Reveal>
          <h1 className="text-2xl font-extrabold text-ink-primary md:text-3xl">
            Find a stay
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Search hotels near you, or pick a country and city.
          </p>
        </Reveal>
        <Reveal delay={0.05} className="mt-6">
          <HotelSearchPanel heading="Hotels" />
        </Reveal>
      </div>
    </AppShell>
  );
}
