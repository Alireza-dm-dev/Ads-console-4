"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ACTIVE_BRAND_COOKIE_NAME, getActiveBrandId } from "@/lib/brand";
import { BrandStatus } from "@/lib/generated/prisma/client";

/** Cookie options shared by both brand actions. */
const BRAND_COOKIE_OPTIONS = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 365,
};

/**
 * Switches the active brand cookie to the submitted brandId.
 * Verifies the brand is ACTIVE and owned by the current user before writing.
 * Called from the sidebar's Active Project select via a form submission.
 */
export async function setActiveBrandAction(formData: FormData) {
  const brandId = formData.get("brandId");
  if (typeof brandId !== "string" || !brandId) return;

  const user = await prisma.user.findFirstOrThrow();

  const brand = await prisma.brand.findFirst({
    where: { id: brandId, userId: user.id, status: BrandStatus.ACTIVE },
    select: { id: true },
  });

  if (!brand) return;

  const jar = await cookies();
  jar.set(ACTIVE_BRAND_COOKIE_NAME, brand.id, BRAND_COOKIE_OPTIONS);

  revalidatePath("/", "layout");
}

/**
 * Creates a new Brand for the current user and immediately makes it the active
 * project. Derives a URL-safe slug from the name and appends "-2", "-3", …
 * until the slug is unique for this user. Redirects back to /settings on
 * success so the new project appears in the switcher.
 */
export async function createBrandAction(formData: FormData) {
  const raw = formData.get("name");
  if (typeof raw !== "string") return;

  const name = raw.trim();
  if (!name) return;

  let slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug) slug = "project";

  const user = await prisma.user.findFirstOrThrow();

  const base = slug;
  let counter = 2;
  for (;;) {
    const clash = await prisma.brand.findFirst({
      where: { userId: user.id, slug },
      select: { id: true },
    });
    if (!clash) break;
    slug = `${base}-${counter++}`;
  }

  const brand = await prisma.brand.create({
    data: { userId: user.id, name, slug, status: BrandStatus.ACTIVE },
    select: { id: true },
  });

  const jar = await cookies();
  jar.set(ACTIVE_BRAND_COOKIE_NAME, brand.id, BRAND_COOKIE_OPTIONS);

  revalidatePath("/", "layout");
  redirect("/settings");
}

/**
 * Renames an existing Brand. Only updates the `name` field — slug is
 * intentionally left unchanged to avoid breaking any URL or lookup that
 * depends on it. Validates ownership and ACTIVE status before writing.
 */
export async function renameBrandAction(formData: FormData) {
  const brandId = formData.get("brandId");
  const raw = formData.get("name");

  if (typeof brandId !== "string" || !brandId) return;
  if (typeof raw !== "string") return;

  const name = raw.trim();
  if (!name) return;

  const user = await prisma.user.findFirstOrThrow();

  const existing = await prisma.brand.findFirst({
    where: { id: brandId, userId: user.id, status: BrandStatus.ACTIVE },
    select: { id: true },
  });

  if (!existing) return;

  await prisma.brand.update({
    where: { id: existing.id },
    data: { name },
  });

  revalidatePath("/", "layout");
  revalidatePath("/settings");
  redirect("/settings");
}

/**
 * Archives a Brand by setting its status to ARCHIVED. The brand's data
 * (integrations, dashboards, rules, insights) is left intact — nothing is
 * deleted. Validates ownership, ACTIVE status, and guards against archiving
 * the project the user is currently working in.
 */
export async function archiveBrandAction(formData: FormData) {
  const brandId = formData.get("brandId");
  if (typeof brandId !== "string" || !brandId) return;

  const user = await prisma.user.findFirstOrThrow();

  const brand = await prisma.brand.findFirst({
    where: { id: brandId, userId: user.id, status: BrandStatus.ACTIVE },
    select: { id: true },
  });

  if (!brand) return;

  // Never archive the currently active project.
  const activeBrandId = await getActiveBrandId(user.id);
  if (brand.id === activeBrandId) return;

  await prisma.brand.update({
    where: { id: brand.id },
    data: { status: BrandStatus.ARCHIVED },
  });

  revalidatePath("/", "layout");
  revalidatePath("/settings");
  redirect("/settings");
}

