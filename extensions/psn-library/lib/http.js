// The one place a request leaves the extension: Heronite sends it, to the
// hosts the manifest lists only. (The checks in `.dev/` swap this module for
// one that answers from recorded data.)

/** `{ url, method?, headers?, body?, sessionId?, redirect?, timeoutMs? }` → `{ status, headers, body }`. */
export function request(ctx, req) {
  return ctx.call("http.request", req);
}
