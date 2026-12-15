/**
 * Import d'un fichier officiel « intergrowth-very-preterm » en zone de staging.
 * Aucun téléchargement : le fichier est déposé à la main dans GROWTH_SOURCES_DIR.
 * Usage : npm run growth:import:intergrowth-very-preterm -- --help
 */
import { runImport } from "./lib/run-import";

process.exitCode = await runImport("intergrowth-very-preterm", process.argv.slice(2));
