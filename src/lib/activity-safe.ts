// Activity metadata is deliberately lossy: never copy names, form values, errors or secrets.
export const ACTIVITY_OUTCOMES=['success','failed','partial','started','cancelled'] as const;
export type ActivityOutcome=typeof ACTIVITY_OUTCOMES[number];
export type ActivityMeta={status?:ActivityOutcome;tables?:number;rows?:number;issues?:number;files?:number};
export function safeActivity(action:string,meta:ActivityMeta={}){
 const normalized=String(action).trim().toUpperCase();
 if(!/^[A-Z][A-Z0-9_]{0,63}$/.test(normalized))throw Error('Invalid activity action');
 const clean:Record<string,string|number>={status:ACTIVITY_OUTCOMES.includes(meta.status as ActivityOutcome)?meta.status!:'success'};
 for(const key of ['tables','rows','issues','files'] as const){const value=meta[key];if(Number.isSafeInteger(value)&&Number(value)>=0&&Number(value)<=Number.MAX_SAFE_INTEGER)clean[key]=Number(value);}
 return {action:normalized,metadata:clean};
}
