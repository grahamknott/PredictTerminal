import "dotenv/config";
import { runCycle, DEFAULT_CYCLE } from "./cycle";
import { prisma } from "@/lib/prisma";

/* ------------------------------------------------------------------ *
 * run.ts — run the cycle.
 *   one-shot:   npx tsx src/lib/worker/run.ts
 *   loop:       npx tsx src/lib/worker/run.ts --loop --every=300
 * On Vercel, call runCycle(prisma) from a Cron-triggered API route instead.
 * ------------------------------------------------------------------ */

const args = process.argv.slice(2);
const loop = args.includes("--loop");
const everyArg = args.find((a) => a.startsWith("--every="));
const everySec = everyArg ? Number(everyArg.split("=")[1]) : 300;

async function once() {
  try { await runCycle(prisma, DEFAULT_CYCLE); }
  catch (e) { console.error("cycle error:", e); }
}

async function main() {
  await once();
  if (!loop) { await prisma.$disconnect(); return; }
  console.log(`looping every ${everySec}s — ctrl-c to stop`);
  setInterval(once, everySec * 1000);
}

main();
