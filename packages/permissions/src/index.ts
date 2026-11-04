export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  COMPANY_ADMIN: 'company_admin',
  RECRUITER: 'recruiter',
  HIRING_MANAGER: 'hiring_manager',
  INTERVIEWER: 'interviewer',
} as const;

export type Role = typeof ROLES[keyof typeof ROLES];

export const PERMISSIONS = {
  // Tenancy & Settings
  TENANTS_READ: 'tenants:read',
  TENANTS_UPDATE: 'tenants:update',
  SETTINGS_MANAGE: 'settings:manage',
  BILLING_MANAGE: 'billing:manage',
  AUDIT_READ: 'audit:read',

  // IAM
  USERS_READ: 'users:read',
  USERS_INVITE: 'users:invite',
  USERS_UPDATE_ROLE: 'users:update_role',
  USERS_DEACTIVATE: 'users:deactivate',

  // Jobs
  JOBS_READ: 'jobs:read',
  JOBS_CREATE: 'jobs:create',
  JOBS_UPDATE: 'jobs:update',
  JOBS_PUBLISH: 'jobs:publish',
  JOBS_ARCHIVE: 'jobs:archive',
  JOBS_DELETE: 'jobs:delete',

  // Candidates & Pipeline
  CANDIDATES_READ: 'candidates:read',
  CANDIDATES_CREATE: 'candidates:create',
  CANDIDATES_UPDATE: 'candidates:update',
  CANDIDATES_DELETE: 'candidates:delete',
  CANDIDATES_VIEW_SALARY: 'candidates:view_salary',
  PIPELINE_MOVE_STAGE: 'pipeline:move_stage',
  PIPELINE_MANAGE_STAGES: 'pipeline:manage_stages',

  // Interviews & Scorecards
  INTERVIEWS_READ: 'interviews:read',
  INTERVIEWS_SCHEDULE: 'interviews:schedule',
  INTERVIEWS_RESCHEDULE: 'interviews:reschedule',
  INTERVIEWS_CANCEL: 'interviews:cancel',
  SCORECARDS_READ_ASSIGNED: 'scorecards:read_assigned',
  SCORECARDS_READ_ALL: 'scorecards:read_all',
  SCORECARDS_SUBMIT: 'scorecards:submit',

  // Offers
  OFFERS_READ: 'offers:read',
  OFFERS_CREATE: 'offers:create',
  OFFERS_APPROVE: 'offers:approve',
  OFFERS_SEND: 'offers:send',
} as const;

export type Permission = typeof PERMISSIONS[keyof typeof PERMISSIONS];

/**
 * Five-Role RBAC Permission Matrix
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  [ROLES.SUPER_ADMIN]: Object.values(PERMISSIONS),

  [ROLES.COMPANY_ADMIN]: [
    PERMISSIONS.TENANTS_READ,
    PERMISSIONS.TENANTS_UPDATE,
    PERMISSIONS.SETTINGS_MANAGE,
    PERMISSIONS.BILLING_MANAGE,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.USERS_INVITE,
    PERMISSIONS.USERS_UPDATE_ROLE,
    PERMISSIONS.USERS_DEACTIVATE,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_CREATE,
    PERMISSIONS.JOBS_UPDATE,
    PERMISSIONS.JOBS_PUBLISH,
    PERMISSIONS.JOBS_ARCHIVE,
    PERMISSIONS.JOBS_DELETE,
    PERMISSIONS.CANDIDATES_READ,
    PERMISSIONS.CANDIDATES_CREATE,
    PERMISSIONS.CANDIDATES_UPDATE,
    PERMISSIONS.CANDIDATES_DELETE,
    PERMISSIONS.CANDIDATES_VIEW_SALARY,
    PERMISSIONS.PIPELINE_MOVE_STAGE,
    PERMISSIONS.PIPELINE_MANAGE_STAGES,
    PERMISSIONS.INTERVIEWS_READ,
    PERMISSIONS.INTERVIEWS_SCHEDULE,
    PERMISSIONS.INTERVIEWS_RESCHEDULE,
    PERMISSIONS.INTERVIEWS_CANCEL,
    PERMISSIONS.SCORECARDS_READ_ASSIGNED,
    PERMISSIONS.SCORECARDS_READ_ALL,
    PERMISSIONS.SCORECARDS_SUBMIT,
    PERMISSIONS.OFFERS_READ,
    PERMISSIONS.OFFERS_CREATE,
    PERMISSIONS.OFFERS_APPROVE,
    PERMISSIONS.OFFERS_SEND,
  ],

  [ROLES.RECRUITER]: [
    PERMISSIONS.TENANTS_READ,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_CREATE,
    PERMISSIONS.JOBS_UPDATE,
    PERMISSIONS.JOBS_PUBLISH,
    PERMISSIONS.JOBS_ARCHIVE,
    PERMISSIONS.CANDIDATES_READ,
    PERMISSIONS.CANDIDATES_CREATE,
    PERMISSIONS.CANDIDATES_UPDATE,
    PERMISSIONS.CANDIDATES_VIEW_SALARY,
    PERMISSIONS.PIPELINE_MOVE_STAGE,
    PERMISSIONS.INTERVIEWS_READ,
    PERMISSIONS.INTERVIEWS_SCHEDULE,
    PERMISSIONS.INTERVIEWS_RESCHEDULE,
    PERMISSIONS.INTERVIEWS_CANCEL,
    PERMISSIONS.SCORECARDS_READ_ASSIGNED,
    PERMISSIONS.SCORECARDS_READ_ALL,
    PERMISSIONS.SCORECARDS_SUBMIT,
    PERMISSIONS.OFFERS_READ,
    PERMISSIONS.OFFERS_CREATE,
  ],

  [ROLES.HIRING_MANAGER]: [
    PERMISSIONS.TENANTS_READ,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.CANDIDATES_READ,
    PERMISSIONS.CANDIDATES_VIEW_SALARY,
    PERMISSIONS.PIPELINE_MOVE_STAGE,
    PERMISSIONS.INTERVIEWS_READ,
    PERMISSIONS.INTERVIEWS_SCHEDULE,
    PERMISSIONS.SCORECARDS_READ_ASSIGNED,
    PERMISSIONS.SCORECARDS_READ_ALL,
    PERMISSIONS.SCORECARDS_SUBMIT,
    PERMISSIONS.OFFERS_READ,
    PERMISSIONS.OFFERS_APPROVE,
  ],

  [ROLES.INTERVIEWER]: [
    PERMISSIONS.INTERVIEWS_READ,
    PERMISSIONS.SCORECARDS_READ_ASSIGNED,
    PERMISSIONS.SCORECARDS_SUBMIT,
  ],
};

/**
 * Checks whether a given role has a specific permission.
 */
export function hasPermission(role: Role | string, permission: Permission): boolean {
  if (role === ROLES.SUPER_ADMIN) return true;
  const permissions = ROLE_PERMISSIONS[role as Role];
  if (!permissions) return false;
  return permissions.includes(permission);
}

/**
 * Checks whether a given role has all of the requested permissions.
 */
export function hasAllPermissions(role: Role | string, permissions: readonly Permission[]): boolean {
  return permissions.every((p) => hasPermission(role, p));
}

/**
 * Returns all permissions granted to a given role.
 */
export function getPermissionsForRole(role: Role | string): readonly Permission[] {
  return ROLE_PERMISSIONS[role as Role] ?? [];
}
