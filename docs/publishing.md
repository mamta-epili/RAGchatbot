# Publishing to npm

The packages are published under the `@guardrag` scope. Change that to your own scope before your first release.

## 1. Rename the scope

```bash
# from the repo root — replace `@guardrag` with your npm username or org
grep -rl "@guardrag" --exclude-dir=node_modules --exclude-dir=dist . \
  | xargs sed -i '' 's|@guardrag|@your-scope|g'   # macOS
# Linux: xargs sed -i 's|@guardrag|@your-scope|g'
```

Then `npm install` to relink the workspaces, and `npm test` to confirm nothing broke.

Scoped names are free and avoid collisions; `@your-scope/core` is available as long as you own the scope. To publish unscoped instead (`my-rag-core`), also remove the `publishConfig.access` blocks.

## 2. Check availability

```bash
npm view @your-scope/core   # a 404 means it's free
```

## 3. Log in and create the org if needed

```bash
npm login
npm org create your-scope    # only if the scope is an organisation, not your username
```

## 4. Release

```bash
npm run release   # clean → typecheck → test → build

npm publish --workspace packages/core  --access public
npm publish --workspace packages/react --access public
npm publish --workspace packages/embed --access public
```

Publish `core` first: the other two depend on it by exact version.

## 5. Version bumps

All three packages share a version, and react/embed pin core exactly:

```bash
npm version 0.1.1 --workspaces --include-workspace-root
# then update the "@your-scope/core": "0.1.1" dependency in react and embed
```

Follow semver honestly — this is a security-relevant library, and downstream users need to trust a patch release is a patch.

## 6. Automate it

[`.github/workflows/release.yml`](../.github/workflows/release.yml) publishes all three packages when you push a `v*` tag. Add an automation token as the `NPM_TOKEN` repository secret, then:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

## Pre-publish checklist

- [ ] `npm run release` passes locally
- [ ] `README.md` exists in each package (npm renders it on the package page)
- [ ] `files` in each `package.json` lists only `dist` and docs — no source, no tests
- [ ] `repository`, `homepage` and `bugs` fields point at your GitHub repo
- [ ] `LICENSE` is present at the root and copied into each package
- [ ] No `.env`, keys or customer data anywhere in the tree (`npm pack --dry-run` to see exactly what ships)
- [ ] `README` examples use *your* published package names

## Publishing a beta

```bash
npm version 0.2.0-beta.0 --workspaces --include-workspace-root
npm publish --workspace packages/core --access public --tag beta
```

Users opt in with `npm install @your-scope/core@beta`; `latest` stays untouched.
