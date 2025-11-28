import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function runPrismaDemo() {
  const user = await prisma.perfUser.create({
    data: {
      name: "Carol",
      email: `carol+${Date.now()}@example.com`
    }
  });

  const selected = await prisma.perfUser.findUnique({
    where: { id: user.id }
  });

  console.log("Prisma demo result:", selected);
}

runPrismaDemo()
  .catch((err) => {
    console.error("Prisma demo error:", err);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

