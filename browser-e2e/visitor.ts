import type { Page } from '@playwright/test';

/** Where Cloudflare places a visitor: an ISO country and region, or nothing where it cannot tell. */
export type VisitorPlace = { country?: string; regionCode?: string };

/**
 * Tells the local Worker where the visitor is. Wrangler's local server takes from this header what Cloudflare works out
 * from the visitor's address, and reads a request without it as one from the United States.
 */
export const visitorFrom = (place: VisitorPlace) => ({ 'MF-CF-Blob': JSON.stringify(place) });

/**
 * Has every request of the page to the site come from `place`, and lets a test move the visitor while the page is open.
 * Requests to anything else, such as the chain, stay as the page made them.
 */
export const placeVisitor = async (page: Page, site: string, place: VisitorPlace) => {
  let visitorPlace = place;
  await page.route(
    (url) => url.origin === new URL(site).origin,
    (route) =>
      route.continue({ headers: { ...route.request().headers(), ...visitorFrom(visitorPlace) } })
  );
  return {
    moveTo: (nextPlace: VisitorPlace) => {
      visitorPlace = nextPlace;
    },
  };
};
