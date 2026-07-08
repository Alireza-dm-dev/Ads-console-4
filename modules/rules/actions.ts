import { prisma } from "@/lib/prisma";
import { getActiveBrandId } from "@/lib/brand";
import type { Prisma } from "@/lib/generated/prisma/client";
import { validateRuleInput } from "./validation";
import { v3ConfigToDbColumns, type Rule, type RuleInput } from "./types";

async function getCurrentUserId(): Promise<string> {
  const user = await prisma.user.findFirstOrThrow();
  return user.id;
}

async function requireOwnedRule(id: string, userId: string): Promise<Rule> {
  const rule = await prisma.rule.findFirst({ where: { id, userId } });
  if (!rule) {
    throw new Error(`Rule "${id}" was not found.`);
  }
  return rule;
}

function assertValidRuleInput(input: RuleInput): void {
  const { isValid, errors } = validateRuleInput(input);
  if (!isValid) {
    throw new Error(`Invalid rule input — ${errors.map((error) => error.message).join(" ")}`);
  }
}

export async function getRules(): Promise<Rule[]> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);
  return prisma.rule.findMany({
    where: { userId, brandId },
    orderBy: { createdAt: "desc" },
  });
}

export async function getRuleById(id: string): Promise<Rule | null> {
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);
  return prisma.rule.findFirst({ where: { id, userId, brandId } });
}

export async function createRule(input: RuleInput): Promise<Rule> {
  assertValidRuleInput(input);
  const userId = await getCurrentUserId();
  const brandId = await getActiveBrandId(userId);

  const dbColumns = v3ConfigToDbColumns(input.config);

  return prisma.rule.create({
    data: {
      userId,
      brandId,
      name: input.name,
      description: input.description ?? null,
      ...dbColumns,
      insightLabel: input.insightLabel,
      isActive: input.isActive ?? true,
      config: input.config as unknown as Prisma.InputJsonValue,
    },
  });
}

export async function updateRule(id: string, input: RuleInput): Promise<Rule> {
  assertValidRuleInput(input);
  const userId = await getCurrentUserId();
  await requireOwnedRule(id, userId);

  const dbColumns = v3ConfigToDbColumns(input.config);

  return prisma.rule.update({
    where: { id },
    data: {
      name: input.name,
      description: input.description ?? null,
      ...dbColumns,
      insightLabel: input.insightLabel,
      isActive: input.isActive ?? true,
      config: input.config as unknown as Prisma.InputJsonValue,
    },
  });
}

export async function toggleRuleActive(id: string): Promise<Rule> {
  const userId = await getCurrentUserId();
  const rule = await requireOwnedRule(id, userId);

  return prisma.rule.update({
    where: { id },
    data: { isActive: !rule.isActive },
  });
}

export async function deleteRule(id: string): Promise<Rule> {
  const userId = await getCurrentUserId();
  await requireOwnedRule(id, userId);

  return prisma.rule.delete({ where: { id } });
}
