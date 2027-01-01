import type { Page, Request, Route } from '@playwright/test';
import { getAbiItem, toFunctionSelector } from 'viem';

import uniswapV4Quoter from '../src/abi/uniswapV4Quoter';
import { RPC_URL } from './chain';
import { expect } from './test';

/*
 * What the specs of failed reads share: a stand-in for a service that stops answering, and a watch on the notes a page
 * shows meanwhile.
 *
 * Plain version: these let a test cut the page off from its data, and catch a message that disappears even for a
 * moment.
 */

const originOf = (url: string) => new URL(url).origin;

/** A request to the chain, as the page sends it: one call each, never a batch. */
const chainCallOf = (request: Request) =>
  request.postDataJSON() as { method: string; params: unknown[] };

/** Whether a request calls the contract function with `selector`, on any contract. */
export const callsFunction = (request: Request, selector: string) => {
  const { method, params } = chainCallOf(request);
  return (
    method === 'eth_call' && (params[0] as { data?: string }).data?.startsWith(selector) === true
  );
};

/** The two calls a swap is quoted by: through one pool, and through two. */
const SWAP_QUOTES = (['quoteExactInputSingle', 'quoteExactInput'] as const).map((name) =>
  toFunctionSelector(getAbiItem({ abi: uniswapV4Quoter, name }))
);

/** Whether a request asks for a swap's quote. The page also asks the quoter which pool manager it uses, which is not one. */
export const readsSwapQuote = (request: Request) =>
  SWAP_QUOTES.some((quote) => callsFunction(request, quote));

/** Whether a request reads a block by its number, as only the reads made at the block a vault page shows do. */
export const readsOneBlock = (request: Request) => {
  const { method, params } = chainCallOf(request);
  return method === 'eth_getBlockByNumber' && params[0] !== 'latest';
};

/**
 * Stands between the page and a service, its chain unless `url` names another, whose requests are answered, refused, or
 * held until `answer` is called. With `picks`, only the requests it accepts; the others are answered throughout.
 */
export const serviceBehind = async (
  page: Page,
  {
    url = RPC_URL,
    picks = () => true,
  }: { url?: string; picks?: (request: Request) => boolean } = {}
) => {
  let mode: 'answer' | 'refuse' | 'hold' = 'answer';
  const held: Route[] = [];
  await page.route(
    ({ origin }) => origin === originOf(url),
    async (route) => {
      if (mode === 'answer' || !picks(route.request())) await route.fallback();
      else if (mode === 'hold') held.push(route);
      else await route.abort();
    }
  );
  return {
    refuse: () => void (mode = 'refuse'),
    hold: () => void (mode = 'hold'),
    /** Refuses the requests held so far. */
    dropHeld: async () => void (await Promise.all(held.splice(0).map((route) => route.abort()))),
    isAsked: () => expect.poll(() => held.length).toBeGreaterThan(0),
    answer: async () => {
      mode = 'answer';
      await Promise.all(held.splice(0).map((route) => route.fallback()));
    },
  };
};

/** Words the page shows, by the selector of the element that holds them. */
type Notes = Record<string, string>;

export const expectNotes = async (page: Page, notes: Notes) => {
  for (const [selector, words] of Object.entries(notes)) {
    await expect(page.locator(selector)).toContainText(words);
  }
};

/**
 * Looks at `notes` now and after every change the page makes from now on, so one that goes for a moment counts too.
 * What it returns tells what stood in the place of each note that was ever gone: nothing when all of them stayed.
 */
export const watchNotes = async (page: Page, notes: Notes) => {
  const watch = await page.evaluateHandle((expected) => {
    const standIns: Record<string, string> = {};
    const look = () => {
      for (const [selector, words] of Object.entries(expected)) {
        // Playwright's own matchers read every run of white space as one space too, the page's unbreakable ones included.
        const shown =
          document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ') ?? 'nothing';
        if (!shown.includes(words)) standIns[selector] ??= shown;
      }
      return standIns;
    };
    look();
    new MutationObserver(look).observe(document.body, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    return { look };
  }, notes);
  return () => watch.evaluate(({ look }) => look());
};
