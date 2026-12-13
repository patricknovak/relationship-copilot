// Christmas 2026: the studio's gift guide and 12 days of Christmas on
// planetterrian.com. The advent offers end January 6, 2027; the home page's
// banner (components/ChristmasBanner.tsx) is off from the next day. Delete this
// file, the component and its <ChristmasBanner /> once it has gone.
export const CHRISTMAS_UNTIL = Date.parse("2027-01-07T00:00:00-08:00");

export function christmasIsOn(now = Date.now()): boolean {
  return now < CHRISTMAS_UNTIL;
}

// Cross-brand link convention (planetterrian.com docs/attribution-convention.md):
// utm_source is this brand's source key; the campaign is destination prefix
// first, then this brand's prefix and the push.
const TAGS =
  "utm_source=relcopilot&utm_medium=house_ad&utm_campaign=pv_x_rc_christmas&utm_content=home_banner";
export const CHRISTMAS_GUIDE_URL = `https://planetterrian.com/christmas?${TAGS}`;
export const CHRISTMAS_ADVENT_URL = `https://planetterrian.com/christmas?${TAGS}_advent#advent`;
