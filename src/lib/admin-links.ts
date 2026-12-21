import { L } from './tx';

/** Admin sections: listed under the account name in the side menu and as tabs on admin pages. */
export const ADMIN_LINKS = L<[string, string][]>([['/admin', 'General overview'], ['/company', 'Manage organisation'], ['/admin/approvals', 'Registration approvals'], ['/admin/users', 'Users'], ['/admin/visits', 'Site visits'], ['/admin/usage', 'Usage statistics'], ['/admin/roles', 'Role assignments'], ['/admin/permissions', 'Permission settings'], ['/admin/notifications', 'Notification rules'], ['/admin/audit', 'Audit trail'], ['/admin/data-protection', 'Data protection'], ['/admin/settings', 'Settings']]);
