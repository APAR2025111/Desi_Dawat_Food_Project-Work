export const BUSINESS_TIME_ZONE = "Europe/Helsinki";
export function businessDateKey(value = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {timeZone: BUSINESS_TIME_ZONE,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  const get = type => parts.find(part=>part.type===type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function businessDateTime(value, locale="en-GB") {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString(locale,{timeZone:BUSINESS_TIME_ZONE});
}
export function businessMidnightEpoch(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(Date.parse(key)) || new Date(key).toISOString().slice(0,10)!==key) throw Error("Invalid date filter.");
  const utc = Date.parse(`${key}T00:00:00Z`);
  let instant = utc;
  for(let i=0;i<3;i++) {
    const parts = new Intl.DateTimeFormat("en-GB",{timeZone:BUSINESS_TIME_ZONE,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(instant));
    const get=type=>Number(parts.find(part=>part.type===type).value);
    const displayed=Date.UTC(get("year"),get("month")-1,get("day"),get("hour"),get("minute"),get("second"));
    instant += utc-displayed;
  }
  return instant/1000;
}
export function nextCalendarDate(key) {
  const date=new Date(`${key}T00:00:00Z`);date.setUTCDate(date.getUTCDate()+1);return date.toISOString().slice(0,10);
}
