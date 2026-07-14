import { prisma } from "@/lib/prisma";
import { getBrandsForUser, getActiveBrandId } from "@/lib/brand";
import { AppSidebar } from "@/components/app-sidebar";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

async function getCurrentUserId(): Promise<string> {
  try {
    const existing = await prisma.user.findFirst();
    if (existing) return existing.id;
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not query the User table. Likely causes:\n` +
        `  • DATABASE_URL is missing or wrong in .env\n` +
        `  • PostgreSQL is not running\n` +
        `  • Migrations have not been applied (run: npx prisma migrate dev)\n` +
        `  • Prisma client is stale (run: npx prisma generate)\n` +
        `Original error: ${msg}`,
    );
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.upsert({
        where: { email: "demo@secondmind.local" },
        update: {},
        create: {
          email: "demo@secondmind.local",
          name: "Demo Marketer",
        },
      });

      await tx.brand.upsert({
        where: {
          userId_slug: {
            userId: user.id,
            slug: "demo-brand",
          },
        },
        update: {},
        create: {
          userId: user.id,
          name: "Demo Brand",
          slug: "demo-brand",
          industry: "Marketing services",
          timezone: "UTC",
          status: "ACTIVE",
        },
      });

      return user.id;
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Database is reachable but failed to auto-create the demo user/brand.\n` +
        `Original error: ${msg}`,
    );
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const userId = await getCurrentUserId();
  const [brands, activeBrandId] = await Promise.all([
    getBrandsForUser(userId),
    getActiveBrandId(userId),
  ]);

  return (
    <SidebarProvider className="dark glass-shell bg-sidebar">
      <AppSidebar brands={brands} activeBrandId={activeBrandId} />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4" />
          <span className="text-sm text-muted-foreground">
            Digital Marketing Second Mind — MVP
          </span>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
