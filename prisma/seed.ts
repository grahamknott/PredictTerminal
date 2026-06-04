import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/* Seeds a dev user (so you can skip auth locally) and the starter feeds.
 * These feeds mirror ingest/feeds.ts DEFAULT_FEEDS. */

async function main() {
  await prisma.user.upsert({
    where: { email: "dev@local" },
    update: {},
    create: {
      email: "dev@local",
      name: "Dev",
      interests: {
        create: [
          { category: "NFL" },
          { category: "ECON" },
          { category: "CRYPTO" },
          { category: "POLITICS" },
        ],
      },
    },
  });

  const feeds = [
    { id: "gn-nfl", kind: "googlenews" as const, topic: "NFL" as const, query: "NFL injury OR contract OR trade" },
    { id: "gn-econ", kind: "googlenews" as const, topic: "ECON" as const, query: "Federal Reserve OR inflation OR rate decision" },
    { id: "gn-crypto", kind: "googlenews" as const, topic: "CRYPTO" as const, query: "bitcoin OR ethereum ETF OR SEC crypto" },
    { id: "gn-politics", kind: "googlenews" as const, topic: "POLITICS" as const, query: "Congress OR election OR government shutdown" },
    { id: "espn-nfl", kind: "rss" as const, topic: "NFL" as const, url: "https://www.espn.com/espn/rss/nfl/news", sourceName: "ESPN" },
  ];

  for (const f of feeds) {
    await prisma.feedSource.upsert({
      where: { id: f.id },
      update: {},
      create: f,
    });
  }

  console.log("seeded dev user + feeds");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
