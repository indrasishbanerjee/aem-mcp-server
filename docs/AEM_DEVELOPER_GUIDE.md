# AEM developer guide

This server is a standalone Node process. It talks to stock AEM 6.5 Author over documented HTTP. Nothing is installed on AEM.

## How a tool call reaches Author

1. The MCP client calls a catalog tool (`src/mcp/catalog.ts`).
2. `runCatalogTool` checks mutation flags, `confirmPath`, and writes an audit event.
3. The domain module (`src/aem/pages.ts`, `assets.ts`, …) canonicalizes paths.
4. `AemHttpClient` pins the request to an Author-relative path and sends CSRF on writes.

## Why selectors are `{path}.{n}.json`

AEM 6.5 DefaultGetServlet ignores `?:depth=`. Depth 0 (`.json` or `.0.json`) returns the node properties only. Children appear at `.1.json`, `.2.json`, and so on. This server never requests `.infinity.json`.

## CSRF

Writes first `GET /libs/granite/csrf/token.json`, then send `CSRF-Token`. Only a Granite CSRF 403 is retried once.

## Page create vs Sling POST

`createPage` uses `POST /bin/wcmcommand` with `cmd=createPage` so the template is applied and `jcr:content` is written. A raw Sling POST can create a `cq:Page` without that content node.

## Replication

`activatePage` posts one path to `/bin/replicate.json`. Tree activation is rejected. If Author reports an agent or connection error, the tool fails. If Author reports success without queue details, the tool returns success plus a warning.

## DAM

Asset tools may only touch `AEM_ASSETS_ROOT` (default `/content/dam`). Uploads use `{parent}.createasset.html`. Metadata reads use `{asset}/jcr:content/metadata.json`.

## Adding a tool safely

1. Add a method on the matching `src/aem/*.ts` class. Document the AEM endpoint, why that endpoint, path policy, and failure mode.
2. Call `requirePath` or `requireDamPath` before any HTTP request.
3. Register the tool in the matching `src/mcp/catalog/*.ts` file.
4. Mark writes as `write` and deletes/restores as `destructive`. Destructive tools already require `confirmPath`.
5. Add a FakeAuthor contract test for the HTTP method, path, and form fields.
6. Keep unbounded dumps, JCR-SQL2, MSM rollout, and tree activation quarantined.

## Local stdio

Stdio needs only `AEM_HOST`, `AEM_SERVICE_USER`, and `AEM_SERVICE_PASSWORD`. Leave `HTTP_ENABLED` unset or `false`.
