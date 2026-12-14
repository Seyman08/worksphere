/**
 * Runs opportunity ingestion from your computer.
 *   npm run ingest                 all active sources that are due
 *   npm run ingest -- --force      ignore the poll interval
 *   npm run ingest -- jobicy       one source (implies --force)
 */
import { runIngestion } from "../src/server/ingestion/run";

const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--"));

runIngestion({ only, force: args.includes("--force") || only.length > 0 })
  .then((results) => {
    console.table(results.map(({ source, status, fetched, created, updated, unchanged, duplicates, expired, message }) => ({ source, status, fetched, created, updated, unchanged, duplicates, expired, message: message ?? "" })));
    process.exit(results.some((r) => r.status === "failed") ? 1 : 0);
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
