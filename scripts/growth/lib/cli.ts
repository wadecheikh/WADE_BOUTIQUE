/** Lecture des options en ligne de commande : une option inconnue est refusée avec un message clair. */
import { parseArgs, type ParseArgsConfig } from "node:util";

export function parseOptionsOrExit<T extends NonNullable<ParseArgsConfig["options"]>>(options: T) {
  try {
    return parseArgs({ options, strict: true }).values;
  } catch (error) {
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    console.error(
      `Options acceptées : ${Object.keys(options)
        .map((o) => `--${o}`)
        .join(" ")}`,
    );
    process.exit(2);
  }
}
