// Seeds the local database.
//   1. prisma/data/personal.json — your real data (gitignored), if present
//   2. otherwise the fictitious demo dataset in prisma/data/sample.ts
// Dates in the sample are relative to "today" so countdowns always look alive.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

import { restoreDataset } from "../src/lib/backup";
import { buildSample } from "./data/sample";

// Prisma runs the seed from the project root.
const personalPath = path.join(process.cwd(), "prisma", "data", "personal.json");
const prisma = new PrismaClient();

async function main() {
  const usePersonal = existsSync(personalPath) && process.env.SEED_SAMPLE !== "1";
  const data = usePersonal ? JSON.parse(readFileSync(personalPath, "utf8")) : buildSample(new Date());
  const counts = await restoreDataset(prisma, data);
  console.log(`Seeded ${usePersonal ? "personal" : "sample"} dataset:`, counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
