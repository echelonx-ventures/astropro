import { MAIN_TENANT_ID, storage } from './tenant-scope';

export const enterTestScope = () => storage.enterWith({ tenantId: MAIN_TENANT_ID });
