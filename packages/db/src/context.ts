import { AsyncLocalStorage } from 'node:async_hooks';

export interface TenantContext {
  tenantId: string;
  userId?: string;
  role?: string;
  isSuperAdmin?: boolean;
}

export const tenantContextStorage = new AsyncLocalStorage<TenantContext>();

export function runWithTenantContext<T>(
  context: TenantContext,
  fn: () => Promise<T>
): Promise<T> {
  return tenantContextStorage.run(context, fn);
}

export function getTenantContext(): TenantContext | undefined {
  return tenantContextStorage.getStore();
}

export function requireTenantContext(): TenantContext {
  const store = getTenantContext();
  if (!store || (!store.tenantId && !store.isSuperAdmin)) {
    throw new Error('Tenant context is required but was not provided or active');
  }
  return store;
}
