/**
 * Import d'un fichier officiel « intergrowth-newborn » en zone de staging.
 * Aucun téléchargement : le fichier est déposé à la main dans GROWTH_SOURCES_DIR.
 * Usage : npm run growth:import:intergrowth-newborn -- --help
 */
import { runImport } from "./lib/run-import";

process.exitCode = await runImport("intergrowth-newborn", process.argv.slice(2));
