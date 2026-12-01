// Notification counts are pending work, not historical traffic or static NEW badges.
export const ADMIN_NOTIFICATION_KEYS=['messages','applications','livechat','gallery','gazettes'] as const;
export type AdminNotificationKey=typeof ADMIN_NOTIFICATION_KEYS[number];
export type AdminNotificationCount={count:number;latestAt:string|null};
export type AdminNotificationSummary={serverNow:string;sections:Partial<Record<AdminNotificationKey,AdminNotificationCount>>};
export function normalizeAdminNotifications(value:unknown):AdminNotificationSummary {
 const data=value as Partial<AdminNotificationSummary>|null;
 if(!data||typeof data.serverNow!=='string'||!Number.isFinite(Date.parse(data.serverNow))||!data.sections||typeof data.sections!=='object')throw Error('Invalid notification summary');
 const sections:AdminNotificationSummary['sections']={};
 for(const key of ADMIN_NOTIFICATION_KEYS){const entry=data.sections[key];if(entry===undefined)continue;if(!entry||!Number.isSafeInteger(entry.count)||entry.count<0||(entry.latestAt!==null&&(typeof entry.latestAt!=='string'||!Number.isFinite(Date.parse(entry.latestAt)))))throw Error('Invalid notification count');sections[key]={count:entry.count,latestAt:entry.latestAt};}
 return {serverNow:data.serverNow,sections};
}
export function notificationIncreased(previous:AdminNotificationCount|undefined,next:AdminNotificationCount):boolean {
 return next.count>0&&(!previous||next.count>previous.count||Boolean(next.latestAt&&(!previous.latestAt||Date.parse(next.latestAt)>Date.parse(previous.latestAt))));
}
export function notificationCountLabel(count:number):string{return count>99?'99+':String(Math.max(0,count));}
