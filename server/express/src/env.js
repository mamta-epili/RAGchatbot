/**
 * Loads `server/express/.env` into `process.env` before anything reads it.
 *
 * Import this FIRST — ESM evaluates imports in source order, so putting it at
 * the top of an entrypoint guarantees the file is loaded before module-scope
 * reads like `process.env.PORT` run.
 *
 * The path is resolved from this file, not from `process.cwd()`, so it works
 * whether you run `npm start` inside this package or `npm run demo:server`
 * from the repo root. A missing `.env` is not an error: the documented
 * keyless smoke test (`LLM_PROVIDER=stub RETRIEVAL=keyword npm start`) passes
 * its config in the shell instead. Real shell vars always win — dotenv never
 * overwrites a variable that is already set.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(here, "..", ".env"), quiet: true });
