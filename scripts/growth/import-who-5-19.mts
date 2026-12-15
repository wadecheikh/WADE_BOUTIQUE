/**
 * Import d'un fichier officiel « who-5-19 » en zone de staging.
 * Aucun téléchargement : le fichier est déposé à la main dans GROWTH_SOURCES_DIR.
 * Usage : npm run growth:import:who-5-19 -- --help
 */
import { runImport } from "./lib/run-import";

process.exitCode = await runImport("who-5-19", process.argv.slice(2));
