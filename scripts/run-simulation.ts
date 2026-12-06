/** One-off engine run from the command line: `npm run simulation:run`. */
import "dotenv/config";
import { db } from "../src/lib/db";
import { runSimulation } from "../src/server/services/simulation";

const summary = await runSimulation(db, { trigger: "CLI" });
console.log(JSON.stringify(summary, null, 2));
await db.$disconnect();
process.exit(summary.status === "FAILED" ? 1 : 0);
