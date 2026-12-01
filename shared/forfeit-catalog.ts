import catalog from "../content/forfeits.json";
import type { ForfeitCard } from "./forfeit-types";

/**
 * The approved card list for the browser. It carries no validator: the build
 * (`npm run validate:content`) and the server (`forfeit-content.ts`) both reject
 * an altered catalog, so the client does not ship zod just to check it again.
 */
export const FORFEIT_CATALOG = catalog as ForfeitCard[];
