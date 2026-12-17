import type { DatabaseSync } from 'node:sqlite';

export type UserRole = 'citizen' | 'worker' | 'dept_officer' | 'admin' | 'super_admin';

export enum AuthLevel {
  PUBLIC = 0,
  AUTHENTICATED_UNVERIFIED = 1,
  VERIFIED_CITIZEN = 2,
  FIELD_WORKER = 3,
  DEPT_OFFICER = 4,
  ADMIN = 5,
  SUPER_ADMIN = 6,
}

export const AUTH_LEVEL_NAMES: Record<AuthLevel, string> = {
  [AuthLevel.PUBLIC]: 'PUBLIC',
  [AuthLevel.AUTHENTICATED_UNVERIFIED]: 'AUTHENTICATED_UNVERIFIED',
  [AuthLevel.VERIFIED_CITIZEN]: 'VERIFIED_CITIZEN',
  [AuthLevel.FIELD_WORKER]: 'FIELD_WORKER',
  [AuthLevel.DEPT_OFFICER]: 'DEPT_OFFICER',
  [AuthLevel.ADMIN]: 'ADMIN',
  [AuthLevel.SUPER_ADMIN]: 'SUPER_ADMIN',
};

export type Permission =
  | 'profile:read_own'
  | 'profile:update_own'
  | 'kyc:submit'
  | 'session:manage_own'
  | 'dpdp:self_service'
  | 'complaint:file'
  | 'complaint:support'
  | 'complaint:verify_own'
  | 'water:order'
  | 'water:view_own'
  | 'water:verify_own'
  | 'appeal:submit_own'
  | 'worker:dashboard'
  | 'worker:proof_upload'
  | 'water:driver_step'
  | 'water:view_all'
  | 'water:batch_dispatch'
  | 'officer:queue'
  | 'officer:assign'
  | 'officer:merge'
  | 'officer:flag_fake'
  | 'admin:overview'
  | 'admin:kyc_decide'
  | 'admin:user_state'
  | 'admin:appeal_decide'
  | 'admin:helplines'
  | 'super:role_assign'
  | 'super:config_manage'
  | 'super:audit_full';

export interface AuthSubject {
  id: string;
  role: UserRole;
  account_state: string;
  department_id?: string | null;
  ward_id?: string | null;
}

const ROLE_LEVEL: Record<UserRole, AuthLevel> = {
  citizen: AuthLevel.VERIFIED_CITIZEN,
  worker: AuthLevel.FIELD_WORKER,
  dept_officer: AuthLevel.DEPT_OFFICER,
  admin: AuthLevel.ADMIN,
  super_admin: AuthLevel.SUPER_ADMIN,
};

const LEVEL_PERMISSIONS: Record<AuthLevel, Permission[]> = {
  [AuthLevel.PUBLIC]: [],
  [AuthLevel.AUTHENTICATED_UNVERIFIED]: [
    'profile:read_own',
    'profile:update_own',
    'kyc:submit',
    'session:manage_own',
    'dpdp:self_service',
  ],
  [AuthLevel.VERIFIED_CITIZEN]: [
    'profile:read_own',
    'profile:update_own',
    'kyc:submit',
    'session:manage_own',
    'dpdp:self_service',
    'complaint:file',
    'complaint:support',
    'complaint:verify_own',
    'water:order',
    'water:view_own',
    'water:verify_own',
    'appeal:submit_own',
  ],
  [AuthLevel.FIELD_WORKER]: [
    'profile:read_own',
    'profile:update_own',
    'kyc:submit',
    'session:manage_own',
    'dpdp:self_service',
    'complaint:file',
    'complaint:support',
    'complaint:verify_own',
    'water:order',
    'water:view_own',
    'water:verify_own',
    'appeal:submit_own',
    'worker:dashboard',
    'worker:proof_upload',
    'water:driver_step',
    'water:view_all',
  ],
  [AuthLevel.DEPT_OFFICER]: [
    'profile:read_own',
    'profile:update_own',
    'kyc:submit',
    'session:manage_own',
    'dpdp:self_service',
    'complaint:file',
    'complaint:support',
    'complaint:verify_own',
    'water:order',
    'water:view_own',
    'water:verify_own',
    'appeal:submit_own',
    'worker:dashboard',
    'water:driver_step',
    'water:view_all',
    'water:batch_dispatch',
    'officer:queue',
    'officer:assign',
    'officer:merge',
    'officer:flag_fake',
    'admin:overview',
  ],
  [AuthLevel.ADMIN]: [
    'profile:read_own',
    'profile:update_own',
    'kyc:submit',
    'session:manage_own',
    'dpdp:self_service',
    'complaint:file',
    'complaint:support',
    'complaint:verify_own',
    'water:order',
    'water:view_own',
    'water:verify_own',
    'appeal:submit_own',
    'worker:dashboard',
    'worker:proof_upload',
    'water:driver_step',
    'water:view_all',
    'water:batch_dispatch',
    'officer:queue',
    'officer:assign',
    'officer:merge',
    'officer:flag_fake',
    'admin:overview',
    'admin:kyc_decide',
    'admin:user_state',
    'admin:appeal_decide',
    'admin:helplines',
  ],
  [AuthLevel.SUPER_ADMIN]: [
    'profile:read_own',
    'profile:update_own',
    'kyc:submit',
    'session:manage_own',
    'dpdp:self_service',
    'complaint:file',
    'complaint:support',
    'complaint:verify_own',
    'water:order',
    'water:view_own',
    'water:verify_own',
    'appeal:submit_own',
    'worker:dashboard',
    'worker:proof_upload',
    'water:driver_step',
    'water:view_all',
    'water:batch_dispatch',
    'officer:queue',
    'officer:assign',
    'officer:merge',
    'officer:flag_fake',
    'admin:overview',
    'admin:kyc_decide',
    'admin:user_state',
    'admin:appeal_decide',
    'admin:helplines',
    'super:role_assign',
    'super:config_manage',
    'super:audit_full',
  ],
};

export function getUserAuthLevel(user?: AuthSubject | null): AuthLevel {
  if (!user) return AuthLevel.PUBLIC;
  if (user.account_state === 'suspended' || user.account_state === 'deactivated' || user.account_state === 'rejected') {
    return AuthLevel.PUBLIC;
  }
  if (user.account_state === 'pending_verification') {
    return AuthLevel.AUTHENTICATED_UNVERIFIED;
  }
  return ROLE_LEVEL[user.role] ?? AuthLevel.PUBLIC;
}

export function getPermissionsForUser(user?: AuthSubject | null): {
  authLevel: AuthLevel;
  levelName: string;
  permissions: Permission[];
} {
  const authLevel = getUserAuthLevel(user);
  return {
    authLevel,
    levelName: AUTH_LEVEL_NAMES[authLevel],
    permissions: LEVEL_PERMISSIONS[authLevel],
  };
}

export function canPerform(user: AuthSubject | null | undefined, permission: Permission): boolean {
  const authLevel = getUserAuthLevel(user);
  return LEVEL_PERMISSIONS[authLevel].includes(permission);
}

// Strict complaint workflow state transitions
const ALLOWED_COMPLAINT_TRANSITIONS: Record<string, string[]> = {
  submitted: ['verified', 'assigned', 'merged', 'fake_rejected'],
  verified: ['assigned', 'in_progress', 'merged', 'fake_rejected', 'escalated'],
  assigned: ['in_progress', 'citizen_verification', 'escalated', 'merged', 'fake_rejected', 'assigned'],
  in_progress: ['citizen_verification', 'escalated', 'assigned', 'merged', 'fake_rejected'],
  proof_uploaded: ['citizen_verification', 'reopened', 'resolved'],
  citizen_verification: ['resolved', 'reopened', 'escalated', 'citizen_verification'],
  reopened: ['assigned', 'in_progress', 'citizen_verification', 'escalated', 'fake_rejected'],
  escalated: ['assigned', 'in_progress', 'citizen_verification', 'resolved', 'fake_rejected'],
  resolved: [],
  merged: [],
  fake_rejected: [],
};

export function canTransitionComplaint(fromStatus: string, toStatus: string): boolean {
  const allowed = ALLOWED_COMPLAINT_TRANSITIONS[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

export function assertWorkerTaskAccess(
  user: AuthSubject,
  complaint: { assigned_worker_id?: string | null; department_id?: string | null }
): boolean {
  if (['admin', 'super_admin'].includes(user.role)) return true;
  if (user.role !== 'worker') return false;
  if (complaint.assigned_worker_id && complaint.assigned_worker_id === user.id) return true;
  // Department-aligned fallback when unassigned or worker belongs to same department
  if (!complaint.assigned_worker_id && (!user.department_id || user.department_id === complaint.department_id)) {
    return true;
  }
  return false;
}

let txDepth = 0;

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  const isOuter = txDepth === 0;
  const savepointName = `sp_${txDepth}`;
  if (isOuter) {
    db.exec('BEGIN IMMEDIATE');
  } else {
    db.exec(`SAVEPOINT ${savepointName}`);
  }
  txDepth++;
  try {
    const result = fn();
    txDepth--;
    if (isOuter) {
      db.exec('COMMIT');
    } else {
      db.exec(`RELEASE SAVEPOINT ${savepointName}`);
    }
    return result;
  } catch (err) {
    txDepth--;
    try {
      if (isOuter) {
        db.exec('ROLLBACK');
      } else {
        db.exec(`ROLLBACK TO SAVEPOINT ${savepointName}`);
      }
    } catch {
      // ignore secondary rollback failure
    }
    throw err;
  }
}
