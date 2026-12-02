import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ShippingRateProvider,
  ShippingRuleMatchType,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type {
  GeoLgaResponseDto,
  GeoStateResponseDto,
} from './dto/geo-response.dto';

export const GEO_STATE_NOT_FOUND = 'GEO_STATE_NOT_FOUND';

/** Where an active zone with an active rate delivers (TTW-301). */
type DeliveryCover = {
  /** States delivered as a whole. */
  wholeStates: Set<string>;
  /** States with at least one delivered LGA. */
  partialStates: Set<string>;
  /** Delivered LGAs, by id. */
  lgaIds: Set<string>;
  /** Delivered LGAs written with a name: name -> state codes (null = any state). */
  lgaNames: Map<string, Set<string | null>>;
  /**
   * A rule exists that a state or an LGA cannot place (postal code, a city with no state,
   * an unknown name). Better to offer everything than to block an area that is delivered.
   */
  unknown: boolean;
};

const normalise = (value: string | null | undefined) =>
  (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** TTW-087: read-only states and LGAs for the address forms. */
@Injectable()
export class GeoService {
  constructor(private readonly prisma: PrismaService) {}

  async listStates(): Promise<GeoStateResponseDto[]> {
    const [states, cover] = await Promise.all([
      this.prisma.geoState.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { code: true, name: true },
      }),
      this.loadCover(),
    ]);
    return states.map((state) => ({
      ...state,
      deliverable:
        cover.unknown ||
        cover.wholeStates.has(state.code) ||
        cover.partialStates.has(state.code),
    }));
  }

  /**
   * TTW-301: what the quote would accept, read the way `ShippingDestinationResolver` reads
   * it, from active zones that have an active internal rate. Rules are matched by code, id or
   * name like the resolver does. A rule that a state or an LGA cannot place (postal code, a
   * city without its state, an unknown name) makes the lists offer everything: the quote stays
   * the authority, and a delivered area must never be blocked by this flag.
   */
  private async loadCover(): Promise<DeliveryCover> {
    const now = new Date();
    const zones = await this.prisma.shippingZone.findMany({
      where: {
        isActive: true,
        rates: {
          some: {
            isActive: true,
            provider: ShippingRateProvider.INTERNAL,
            OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }],
            AND: [
              { OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] },
            ],
          },
        },
      },
      select: {
        areas: { select: { stateCode: true, lgaId: true } },
        rules: {
          where: { isActive: true, countryCode: 'NG' },
          select: { matchType: true, matchValue: true, matchContext: true },
        },
      },
    });

    const stateRows = await this.prisma.geoState.findMany({
      select: { code: true, name: true },
    });
    const stateCodeOf = (value: string | null | undefined) => {
      const key = normalise(value);
      if (!key) return null;
      return (
        stateRows.find(
          (row) => normalise(row.code) === key || normalise(row.name) === key,
        )?.code ?? null
      );
    };

    const cover: DeliveryCover = {
      wholeStates: new Set(),
      partialStates: new Set(),
      lgaIds: new Set(),
      lgaNames: new Map(),
      unknown: false,
    };
    const lgaWithoutState: string[] = [];
    for (const zone of zones) {
      for (const area of zone.areas) {
        if (area.lgaId) {
          cover.lgaIds.add(area.lgaId);
          cover.partialStates.add(area.stateCode);
        } else {
          cover.wholeStates.add(area.stateCode);
        }
      }
      for (const rule of zone.rules) {
        const ruleState = stateCodeOf(rule.matchContext);
        if (rule.matchType === ShippingRuleMatchType.ADMIN1) {
          const code = stateCodeOf(rule.matchValue);
          if (code) cover.wholeStates.add(code);
          else cover.unknown = true;
        } else if (rule.matchType === ShippingRuleMatchType.ADMIN2) {
          if (rule.matchContext && !ruleState) {
            cover.unknown = true;
            continue;
          }
          cover.lgaIds.add(rule.matchValue);
          const names = cover.lgaNames.get(normalise(rule.matchValue));
          if (names) names.add(ruleState);
          else
            cover.lgaNames.set(
              normalise(rule.matchValue),
              new Set([ruleState]),
            );
          if (ruleState) cover.partialStates.add(ruleState);
          else lgaWithoutState.push(rule.matchValue);
        } else if (rule.matchType === ShippingRuleMatchType.CITY && ruleState) {
          cover.partialStates.add(ruleState);
        } else {
          cover.unknown = true;
        }
      }
    }
    if (lgaWithoutState.length > 0) {
      const rows = await this.prisma.geoLga.findMany({
        where: { id: { in: lgaWithoutState } },
        select: { stateCode: true },
      });
      if (rows.length === 0) cover.unknown = true;
      for (const row of rows) cover.partialStates.add(row.stateCode);
    }
    return cover;
  }

  async listLgas(code: string): Promise<GeoLgaResponseDto[]> {
    const stateCode = code.trim().toUpperCase();
    const state = await this.prisma.geoState.findFirst({
      where: { code: stateCode, isActive: true },
      select: { code: true },
    });
    if (!state) {
      throw new NotFoundException({
        statusCode: 404,
        code: GEO_STATE_NOT_FOUND,
        message: 'State not found',
      });
    }
    const [lgas, cover] = await Promise.all([
      this.prisma.geoLga.findMany({
        where: { stateCode: state.code, isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.loadCover(),
    ]);
    const wholeState = cover.wholeStates.has(state.code);
    return lgas.map((lga) => {
      const named = cover.lgaNames.get(normalise(lga.name));
      return {
        ...lga,
        deliverable:
          cover.unknown ||
          wholeState ||
          cover.lgaIds.has(lga.id) ||
          !!named?.has(state.code) ||
          !!named?.has(null),
      };
    });
  }
}
