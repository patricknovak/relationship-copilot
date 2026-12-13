"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  CHRISTMAS_ADVENT_URL as ADVENT,
  CHRISTMAS_GUIDE_URL as GUIDE,
  christmasIsOn,
} from "@/lib/christmas";

// A festive card on the home page linking the studio's Christmas gift guide and
// advent calendar. The page leaves it out of builds made after January 6, 2027;
// this check takes it down in the browser from that day too.
export default function ChristmasBanner() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (!christmasIsOn()) setOn(false);
  }, []);
  if (!on) return null;

  return (
    <section aria-labelledby="xmas-title" className="mx-auto max-w-5xl px-4 pt-10 sm:px-6">
      <div className="xmas-card relative overflow-hidden rounded-3xl px-6 pb-7 pt-12 text-white shadow-float sm:px-9 sm:pb-8">
        <span className="xmas-lights" aria-hidden>
          {Array.from({ length: 16 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5">
          <div className="min-w-0 flex-[1_1_22rem]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-200">
              Christmas 2026
            </p>
            <h2 id="xmas-title" className="mt-2 font-display text-3xl leading-tight text-white sm:text-4xl">
              The 12 days of Christmas
            </h2>
            <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/80">
              A new window opens every day from December 14 to 25, with gifts from Relationship
              Copilot and its sister apps. Something for everyone on your list.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 sm:w-auto">
            <a
              href={ADVENT}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-brand-800 shadow-soft transition hover:bg-accent-50 active:scale-[0.98] sm:w-auto"
            >
              Open the advent calendar
              <Icon name="arrow-right" className="h-4 w-4" />
            </a>
            <a
              href={GUIDE}
              className="text-sm font-semibold text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-white"
            >
              See the gift guide
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
