/**
 * Import d'un fichier officiel « who-0-5 » en zone de staging.
 * Aucun téléchargement : le fichier est déposé à la main dans GROWTH_SOURCES_DIR.
 * Usage : npm run growth:import:who-0-5 -- --help
 */
import { runImport } from "./lib/run-import";

process.exitCode = await runImport("who-0-5", process.argv.slice(2));
