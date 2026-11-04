import { Injectable } from '@nestjs/common';
import { withTenantContext, customFieldDefinitions } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import { CreateCustomFieldDto } from '@hiravo/contracts';
import crypto from 'node:crypto';

@Injectable()
export class CustomFieldsService {
  async create(tenantId: string, dto: CreateCustomFieldDto) {
    const id = crypto.randomUUID();
    return await withTenantContext(tenantId, async (tx) => {
      const [field] = await tx
        .insert(customFieldDefinitions)
        .values({
          id,
          tenantId,
          entityType: dto.entityType,
          name: dto.name,
          key: dto.key,
          fieldType: dto.fieldType,
          options: dto.options,
          isRequired: dto.isRequired ?? false,
          displayOrder: dto.displayOrder ?? 0,
        })
        .returning();
      return field;
    });
  }

  async findAll(tenantId: string, entityType?: string) {
    return await withTenantContext(tenantId, async (tx) => {
      if (entityType) {
        return await tx
          .select()
          .from(customFieldDefinitions)
          .where(
            and(
              eq(customFieldDefinitions.tenantId, tenantId),
              eq(customFieldDefinitions.entityType, entityType)
            )
          );
      }
      return await tx
        .select()
        .from(customFieldDefinitions)
        .where(eq(customFieldDefinitions.tenantId, tenantId));
    });
  }
}
