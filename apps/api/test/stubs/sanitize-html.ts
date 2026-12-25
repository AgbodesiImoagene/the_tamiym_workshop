/**
 * TTW-400: `sanitize-html@2.19` is CommonJS but requires an ESM-only chain
 * (`htmlparser2@12` → `domutils@4`). Jest in `--experimental-vm-modules` mode
 * (needed for Prisma) cannot `require()` ESM, so the e2e config maps the
 * package to this stub. The real library is covered by
 * `src/admin/admin-email-broadcast.service.spec.ts`. An e2e that needs real
 * sanitizing must run a different way and replace this stub.
 */
function sanitizeHtml(): never {
  throw new Error(
    'sanitize-html is stubbed in the e2e harness (TTW-400): ESM chain cannot load under vm-modules.',
  );
}
sanitizeHtml.defaults = { allowedTags: [] as string[], allowedAttributes: {} };
export default sanitizeHtml;
