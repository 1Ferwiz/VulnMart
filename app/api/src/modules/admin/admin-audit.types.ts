export enum AdminAuditAction {
  UserRoleChanged = 'ADMIN_USER_ROLE_CHANGED',
  UserBanned = 'ADMIN_USER_BANNED',
  UserUnbanned = 'ADMIN_USER_UNBANNED',
  SettingUpdated = 'ADMIN_SETTING_UPDATED',
}

export enum AdminAuditEntity {
  User = 'USER',
  SiteSetting = 'SITE_SETTING',
}
