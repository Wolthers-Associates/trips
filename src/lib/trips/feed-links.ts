// Client-safe: the addresses behind a trip's "Subscribe" menu.

const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "https://trips.wolthers.com").replace(/\/$/, "");

export const tripPageUrl = (tripKey: string) => `${site()}/trips/${encodeURIComponent(tripKey)}`;

export interface FeedLinks {
  /** The feed itself, for calendars that ask for an address. */
  url: string;
  /** Opens the subscribe sheet on iPhone, iPad and Mac. */
  apple: string;
  google: string;
  outlook: string;
}

export function feedLinks(tripKey: string): FeedLinks {
  const url = `${tripPageUrl(tripKey)}/calendar.ics`;
  const webcal = url.replace(/^https?:/, "webcal:");
  return {
    url,
    apple: webcal,
    // Google only treats the address as a subscription when it is a webcal one.
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent(`Trip ${tripKey}`)}`,
  };
}
