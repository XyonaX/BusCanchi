import { randomUUID } from 'node:crypto';
import type { CreatePricingRuleInput } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface PricingRuleRecord {
  id: string;
  courtId: string;
  name: string | null;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  priceCents: number;
  priority: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PricingRulesRepository {
  findByCourtId(courtId: string): Promise<PricingRuleRecord[]>;
  findActiveByCourtAndDays(courtId: string, daysOfWeek: number[]): Promise<PricingRuleRecord[]>;
  findById(ruleId: string): Promise<PricingRuleRecord | null>;
  create(courtId: string, data: CreatePricingRuleInput): Promise<PricingRuleRecord>;
  delete(ruleId: string): Promise<void>;
}

export class PrismaPricingRulesRepository implements PricingRulesRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  findByCourtId(courtId: string): Promise<PricingRuleRecord[]> {
    return this.client.pricingRule.findMany({
      where: { courtId },
      orderBy: [{ dayOfWeek: 'asc' }, { priority: 'desc' }, { startTime: 'asc' }],
    });
  }

  findActiveByCourtAndDays(courtId: string, daysOfWeek: number[]): Promise<PricingRuleRecord[]> {
    return this.client.pricingRule.findMany({
      where: {
        courtId,
        isActive: true,
        dayOfWeek: { in: daysOfWeek },
      },
      orderBy: [{ priority: 'desc' }, { startTime: 'asc' }],
    });
  }

  findById(ruleId: string): Promise<PricingRuleRecord | null> {
    return this.client.pricingRule.findUnique({ where: { id: ruleId } });
  }

  create(courtId: string, data: CreatePricingRuleInput): Promise<PricingRuleRecord> {
    return this.client.pricingRule.create({
      data: {
        courtId,
        name: data.name ?? null,
        dayOfWeek: data.dayOfWeek,
        startTime: data.startTime,
        endTime: data.endTime,
        priceCents: data.priceCents,
        priority: data.priority,
        isActive: data.isActive,
      },
    });
  }

  async delete(ruleId: string): Promise<void> {
    await this.client.pricingRule.delete({ where: { id: ruleId } });
  }
}

export class InMemoryPricingRulesRepository implements PricingRulesRepository {
  private readonly rules = new Map<string, PricingRuleRecord>();

  async findByCourtId(courtId: string): Promise<PricingRuleRecord[]> {
    return [...this.rules.values()]
      .filter((r) => r.courtId === courtId)
      .sort((a, b) => {
        if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
        if (a.priority !== b.priority) return b.priority - a.priority;
        return a.startTime.localeCompare(b.startTime);
      });
  }

  async findActiveByCourtAndDays(
    courtId: string,
    daysOfWeek: number[],
  ): Promise<PricingRuleRecord[]> {
    const allowedDays = new Set(daysOfWeek);
    return [...this.rules.values()]
      .filter((r) => r.courtId === courtId && r.isActive && allowedDays.has(r.dayOfWeek))
      .sort((a, b) => {
        if (a.priority !== b.priority) return b.priority - a.priority;
        return a.startTime.localeCompare(b.startTime);
      });
  }

  async findById(ruleId: string): Promise<PricingRuleRecord | null> {
    return this.rules.get(ruleId) ?? null;
  }

  async create(courtId: string, data: CreatePricingRuleInput): Promise<PricingRuleRecord> {
    const now = new Date();
    const record: PricingRuleRecord = {
      id: randomUUID(),
      courtId,
      name: data.name ?? null,
      dayOfWeek: data.dayOfWeek,
      startTime: data.startTime,
      endTime: data.endTime,
      priceCents: data.priceCents,
      priority: data.priority,
      isActive: data.isActive,
      createdAt: now,
      updatedAt: now,
    };
    this.rules.set(record.id, record);
    return record;
  }

  async delete(ruleId: string): Promise<void> {
    this.rules.delete(ruleId);
  }
}
