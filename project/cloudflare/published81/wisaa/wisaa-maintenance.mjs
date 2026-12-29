import {maintainAllContentGenerationOperations} from './wisaa-operation-guard.mjs';

// UTC expression. Deployment must opt in and attach this Cron Trigger to the
// same reviewed Worker/database. No timer is created by visiting the website.
export const WISAA_MAINTENANCE_CRON='15 * * * *';
export async function runWisaaScheduledMaintenance(controller,env,now=Date.now()) {
  if(env?.WISAA_MAINTENANCE_ENABLED!=='1') return {state:'disabled',compactedCount:0};
  if(controller?.cron!==WISAA_MAINTENANCE_CRON) return {state:'unrelated_trigger',compactedCount:0};
  const result=await maintainAllContentGenerationOperations(env.DB,now);
  return {state:'completed',...result};
}
