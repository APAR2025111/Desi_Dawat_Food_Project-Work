// Use timestamp epochs so neither the database session zone nor server zone
// controls reporting dates. EU DST starts/ends at 01:00 UTC on the last Sunday.
export function businessDaySql(column="o.created_at") {
 const year=`YEAR(${column})`;
 const transition=month=>`TIMESTAMPDIFF(SECOND,'1970-01-01 00:00:00',DATE_ADD(DATE_SUB(LAST_DAY(CONCAT(${year},'-${month}-01')),INTERVAL (DAYOFWEEK(LAST_DAY(CONCAT(${year},'-${month}-01')))-1) DAY),INTERVAL 1 HOUR))`;
 const epoch=`UNIX_TIMESTAMP(${column})`;
 const offset=`CASE WHEN ${epoch} >= ${transition("03")} AND ${epoch} < ${transition("10")} THEN 10800 ELSE 7200 END`;
 return `DATE_FORMAT(DATE_ADD('1970-01-01 00:00:00',INTERVAL (${epoch}+${offset}) SECOND),'%Y-%m-%d')`;
}
export function normalizeOrderTimestamp(order) {
 const {created_at_epoch,...row}=order;
 return {...row, ...(created_at_epoch != null ? {created_at:new Date(Number(created_at_epoch)*1000).toISOString()} : {})};
}
