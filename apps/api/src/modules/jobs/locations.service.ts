import { Injectable, NotFoundException } from '@nestjs/common';
import { withTenantContext, locations } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import { CreateLocationDto } from '@hiravo/contracts';
import crypto from 'node:crypto';

@Injectable()
export class LocationsService {
  async create(tenantId: string, dto: CreateLocationDto) {
    const id = crypto.randomUUID();
    return await withTenantContext(tenantId, async (tx) => {
      const [loc] = await tx
        .insert(locations)
        .values({
          id,
          tenantId,
          name: dto.name,
          city: dto.city,
          stateProvince: dto.stateProvince,
          country: dto.country,
          isRemote: dto.isRemote ?? false,
        })
        .returning();
      return loc;
    });
  }

  async findAll(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx
        .select()
        .from(locations)
        .where(eq(locations.tenantId, tenantId));
    });
  }

  async findById(tenantId: string, id: string) {
    const loc = await withTenantContext(tenantId, async (tx) => {
      const res = await tx
        .select()
        .from(locations)
        .where(and(eq(locations.id, id), eq(locations.tenantId, tenantId)))
        .limit(1);
      return res[0];
    });

    if (!loc) {
      throw new NotFoundException(`Location ${id} not found`);
    }
    return loc;
  }
}
