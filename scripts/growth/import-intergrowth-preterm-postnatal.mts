/**
 * Import d'un fichier officiel « intergrowth-preterm-postnatal » en zone de staging.
 * Aucun téléchargement : le fichier est déposé à la main dans GROWTH_SOURCES_DIR.
 * Usage : npm run growth:import:intergrowth-preterm-postnatal -- --help
 */
import { runImport } from "./lib/run-import";

process.exitCode = await runImport("intergrowth-preterm-postnatal", process.argv.slice(2));
