/** The part the Worker uses of Cloudflare's HTML rewriter, which the runtime brings and TypeScript does not know. */
declare class HTMLRewriter {
  on(
    selector: string,
    handlers: { element(element: { setAttribute(name: string, value: string): void }): void }
  ): HTMLRewriter;
  transform(response: Response): Response;
}
