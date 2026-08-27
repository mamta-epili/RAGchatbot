# Publishing to npm

Three packages ship from this repo:

| Package | Depends on | Publish order |
| --- | --- | --- |
| `@guardrag/core` | nothing | **1st** |
| `@guardrag/react` | `@guardrag/core@0.1.0` (exact) | 2nd |
| `@guardrag/embed` | `@guardrag/core@0.1.0` (exact) | 3rd |

Core must go first — the other two pin it exactly, so npm cannot resolve them until it exists.

`examples/*` and `server/express` are `"private": true`, so they can never be published by accident.

---

## One-time setup

### 1. Create an npm account and log in

```bash
npm login          # opens a browser
npm whoami         # should print your username
```

Enable 2FA on your npm account (Account → Two-factor authentication → *Authorization and writes*). It's the single most effective protection against a stolen token republishing your package.

### 2. Claim the `@guardrag` scope

A scope is either **your username** or an **organization you belong to**. `@guardrag` is an org name, and orgs can only be created on the website — there is no `npm org create` command (the CLI's `npm org` only adds and removes members of an org that already exists).

1. Sign in at [npmjs.com/login](https://www.npmjs.com/login)
2. Click your profile picture (top right) → **Add an Organization**
3. Name it `guardrag` — the org name becomes the scope
4. Choose the **"Unlimited public packages"** free plan → **Create**
5. Skip the invite-members step

Verify from the terminal:

```bash
npm org ls guardrag        # should list you as owner
```

**Alternative — no org needed.** Every npm user gets a personal scope matching their username, so `@mamta-epili/*` works immediately with no setup. If you'd rather go that route, see [Changing the scope](#changing-the-scope) and use `@mamta-epili`. The trade-off is cosmetic: `@guardrag/core` reads like a project, `@mamta-epili/guardrag-core` reads like a personal package.

---

## Releasing

### 3. Verify everything from a clean state

```bash
npm run release          # clean → typecheck → 75 tests → build all three
```

Do not skip this. `release` deletes `dist/` first, so it catches the classic mistake of publishing a stale build.

### 4. Inspect what will actually ship

```bash
npm pack --workspace packages/core --dry-run
```

Expected — nothing else:

```
LICENSE  README.md  package.json
dist/index.js   dist/index.cjs   dist/index.d.ts   dist/index.d.cts   (+ .map files)
```

If you see `src/`, `test/`, `.env` or `tsconfig.json`, stop and fix the `files` array before publishing. **A published version can never be edited or truly deleted** — only deprecated and superseded.

### 5. Publish, in order

```bash
npm publish --workspace packages/core  --access public
npm publish --workspace packages/react --access public
npm publish --workspace packages/embed --access public
```

With 2FA on, each command prompts for a one-time code. `--access public` is required the first time a scoped package is published; without it npm assumes private and rejects the publish on a free account.

### 6. Confirm

```bash
npm view @guardrag/core version
```

Then look at https://www.npmjs.com/package/@guardrag/core — README, links and keywords should render. Allow a minute for the search index.

### 7. Tag the release in git

```bash
git tag v0.1.0
git push origin main --tags
```

---

## Using it in your own project

```bash
npm install @guardrag/core @guardrag/react
```

**Production shape** — your server holds the key:

```tsx
import { createRagClient } from "@guardrag/core";
import { RagChat } from "@guardrag/react";

const client = createRagClient({ url: "/api/rag" });

export default function Support() {
  return <div style={{ height: 560 }}><RagChat client={client} title="Ask the docs" /></div>;
}
```

For the `/api/rag` endpoint, copy `server/express` out of this repo, or deploy the Supabase Edge Function in `server/supabase`.

**Any website, no build step:**

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@guardrag/embed/dist/guardrag.global.js"></script>
<rag-chat endpoint="/api/rag" launcher></rag-chat>
```

jsDelivr and unpkg serve published packages automatically — no extra deployment step.

---

## Fixing the README on npm

**The npm page cannot be edited.** The README is copied into the tarball at
publish time and frozen there, so changing the file on GitHub — or force-pushing,
or editing the repo description — has no effect on npmjs.com. GitHub renders the
current `main`; npm renders whatever shipped inside that version.

The only way to change what npm shows is to publish a new version:

1. Edit `packages/<pkg>/README.md` (this is the file npm displays for that package —
   the root `README.md` is what GitHub shows, and they are separate files that can
   drift apart).
2. Bump the version — a README fix is a `patch`.
3. `npm run release`
4. `npm publish --workspace packages/<pkg> --access public`

The npm page updates within a minute. Older versions keep their original README
forever, which is correct: a reader on `0.1.0` should see `0.1.0`'s docs.

To catch drift before publishing, compare what is live against what you have:

```bash
npm pack @guardrag/core@$(npm view @guardrag/core version) >/dev/null
tar xzf guardrag-core-*.tgz
diff package/README.md packages/core/README.md
```

## Subsequent releases

Keep all three versions in lockstep; it makes the exact `core` pin trivial to reason about.

```bash
npm version 0.1.1 --workspaces --include-workspace-root --no-git-tag-version
```

Then bump the `"@guardrag/core": "0.1.1"` dependency inside `packages/react/package.json` and `packages/embed/package.json` to match, run `npm install` to refresh the lockfile, and repeat steps 3–7.

Semver, honestly — this library sits in a security-relevant path, so a patch release must be safe to take blindly:

- **patch** (0.1.1) — bug fix, new guardrail pattern, no API change
- **minor** (0.2.0) — new adapter, new option, backwards compatible
- **major** (1.0.0) — renamed or removed anything public, or a default that changes behaviour

Adding a guardrail *rule* is a patch. Changing a default *threshold* is minor at least — it changes what gets blocked in someone's production app.

### Publishing a beta

```bash
npm version 0.2.0-beta.0 --workspaces --include-workspace-root --no-git-tag-version
npm publish --workspace packages/core --access public --tag beta
```

Users opt in with `npm install @guardrag/core@beta`; `latest` is untouched.

### Automating it

[`.github/workflows/release.yml`](../.github/workflows/release.yml) publishes all three when you push a `v*` tag. Create an npm **automation** token (Access Tokens → Generate → Automation — it bypasses 2FA, which interactive tokens can't do in CI), add it as the `NPM_TOKEN` repository secret, then:

```bash
git tag v0.1.1 && git push origin v0.1.1
```

To get npm's "verified provenance" badge, add `--provenance` to each publish step in that workflow. It only works from CI, which is the point: it cryptographically links the tarball to the commit and workflow that built it.

---

## Changing the scope

To publish under your username (`@mamta-epili/core`) or unscoped (`guardrag-core`):

```bash
# macOS
grep -rl "@guardrag" --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.git . \
  | xargs sed -i '' 's|@guardrag|@your-scope|g'
```

Then `npm install` to relink workspaces and `npm test` to confirm nothing broke. For unscoped names, also delete the `publishConfig.access` blocks and check availability first with `npm view <name>`.

---

## If something goes wrong

| Problem | Fix |
| --- | --- |
| `402 Payment Required` | Missing `--access public` on a scoped package. |
| `403 Forbidden` | Name taken, or you do not own the scope — create the `guardrag` org on npmjs.com (step 2). |
| `404 Not Found` on `@guardrag/react` install | You published react before core. Publish core, then republish react as `0.1.1`. |
| `EOTP` | 2FA code required; re-run and enter the code from your authenticator. |
| Published a mistake | Within 72 hours: `npm unpublish @guardrag/core@0.1.0`. After that, publish a fixed version and `npm deprecate @guardrag/core@0.1.0 "use 0.1.1"`. Never delete and re-publish the same version number — installs that cached it will break. |
| `dist/` missing from the tarball | You ran `npm publish` without building. Always go through `npm run release`. |
