export enum AdminAuditAction {
  UserRoleChanged = 'ADMIN_USER_ROLE_CHANGED',
  UserBanned = 'ADMIN_USER_BANNED',
  UserUnbanned = 'ADMIN_USER_UNBANNED',
  SettingUpdated = 'ADMIN_SETTING_UPDATED',
  CategoryCreated = 'ADMIN_CATEGORY_CREATED',
  CategoryUpdated = 'ADMIN_CATEGORY_UPDATED',
  CategoryDeleted = 'ADMIN_CATEGORY_DELETED',
  ReviewDeleted = 'ADMIN_REVIEW_DELETED',
  OrderStatusChanged = 'ADMIN_ORDER_STATUS_CHANGED',
}

export enum AdminAuditEntity {
  User = 'USER',
  SiteSetting = 'SITE_SETTING',
  Category = 'CATEGORY',
  Review = 'REVIEW',
  Order = 'ORDER',
}
