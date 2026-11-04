import { Injectable, NotFoundException } from '@nestjs/common';
import { withTenantContext, departments } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import { CreateDepartmentDto } from '@hiravo/contracts';
import crypto from 'node:crypto';

@Injectable()
export class DepartmentsService {
  async create(tenantId: string, dto: CreateDepartmentDto) {
    const id = crypto.randomUUID();
    return await withTenantContext(tenantId, async (tx) => {
      const [dept] = await tx
        .insert(departments)
        .values({
          id,
          tenantId,
          name: dto.name,
          code: dto.code,
        })
        .returning();
      return dept;
    });
  }

  async findAll(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx
        .select()
        .from(departments)
        .where(eq(departments.tenantId, tenantId));
    });
  }

  async findById(tenantId: string, id: string) {
    const dept = await withTenantContext(tenantId, async (tx) => {
      const res = await tx
        .select()
        .from(departments)
        .where(and(eq(departments.id, id), eq(departments.tenantId, tenantId)))
        .limit(1);
      return res[0];
    });

    if (!dept) {
      throw new NotFoundException(`Department ${id} not found`);
    }
    return dept;
  }
}
