import { cn } from '@/lib/tw';

export const legalStyles = cn(
  'mx-auto max-w-[54rem]',
  'text-foreground text-justify',
  // Justified, a heading that wraps on a phone is stretched to the full width, with wide gaps between its few words.
  '[&_:is(h1,h2,h3,h4,h5,h6)]:text-left',
  // An unbroken contract address is too long for a phone's line, which is the screen less the page's margins, and the
  // page, a flex item of the body, grows to its longest unbroken word: `break-words` would leave that width as it is,
  // `anywhere` does not.
  '[&_code]:[overflow-wrap:anywhere]',
  '[&_a]:text-primary [&_a]:underline',
  '[&_p]:text-sm [&_p]:leading-6 [&_p]:mb-8 [&_p]:font-normal',
  '[&_ul]:list-none [&_ul]:pl-4 [&_ul]:my-4 [&_ul]:text-sm [&_ul]:leading-6 [&_ul]:font-normal',
  '[&_ul>li]:before:content-["("_counter(list-item)_")_"] [&_ul>li]:counter-increment-list-item',
  '[&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-4',
  '[&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-4',
  '[&_h3]:text-lg [&_h3]:font-bold [&_h3]:mb-4',
  '[&_h4]:text-base [&_h4]:font-bold [&_h4]:mb-4',
  '[&_h5]:text-sm [&_h5]:font-bold [&_h5]:mb-4',
  '[&_h6]:text-xs [&_h6]:font-bold [&_h6]:mb-4'
);
