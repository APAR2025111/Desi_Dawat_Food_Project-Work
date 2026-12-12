import {businessDateKey,businessMidnightEpoch,nextCalendarDate} from "./businessTime.js";
import {businessDaySql,normalizeOrderTimestamp} from "./reportingTime.js";
// Refunds are attributed to the original order date, not the bank settlement date.
// Clamp deductions so corrupt/over-refunded records cannot create negative sales.
export const reportRefundSql = "LEAST(GREATEST(COALESCE(o.refunded_amount,0),0),GREATEST(COALESCE(o.total_amount,0),0))";
export const reportNetSql = `GREATEST(COALESCE(o.total_amount,0) - ${reportRefundSql},0)`;
// One shared predicate keeps initial dashboards and 10-second polls identical.
// Legacy orders without a scheduled date fall back to their Finland creation day.
export function liveQueueWindow(today = businessDateKey()) {
  return {
    where: `o.order_status NOT IN ('cancelled','canceled') AND (
      o.preferred_date = ?
      OR (o.preferred_date < ? AND o.order_status <> 'completed')
      OR (o.preferred_date IS NULL AND o.created_at < FROM_UNIXTIME(?)
        AND (o.created_at >= FROM_UNIXTIME(?) OR o.order_status <> 'completed'))
    )`,
    params:[today,today,businessMidnightEpoch(nextCalendarDate(today)),businessMidnightEpoch(today)]
  };
}
const scheduledDateSql = `COALESCE(DATE_FORMAT(o.preferred_date, '%Y-%m-%d'), ${businessDaySql()})`;

export async function orderDashboard(pool, query) {
  const page = Math.max(1, Math.min(1000000, Number.parseInt(query.page, 10) || 1));
  const limit = 25;
  const parts = [], params = [];
  for (const [key, operator] of [["from", ">="], ["to", "<="]]) {
    if (!query[key]) continue;
    businessMidnightEpoch(query[key]);
    const epoch = businessMidnightEpoch(key === "to" ? nextCalendarDate(query[key]) : query[key]);
    parts.push(`o.created_at ${operator === ">=" ? ">= FROM_UNIXTIME(?)" : "< FROM_UNIXTIME(?)"}`); params.push(epoch);
  }
  const daySql = businessDaySql();
  const liveWindow = liveQueueWindow();
  const where = parts.length ? `WHERE ${parts.join(" AND ")}` : "";
  const [totals] = await pool.query(`SELECT COUNT(*) AS count,
    COALESCE(SUM(CASE WHEN o.order_status <> 'cancelled' THEN o.total_amount ELSE 0 END),0) AS value,
    COALESCE(SUM(CASE WHEN o.order_status <> 'cancelled' THEN o.discount_amount ELSE 0 END),0) AS discounts,
    COALESCE(SUM(CASE WHEN o.order_status <> 'cancelled' THEN ${reportRefundSql} ELSE 0 END),0) AS refunds,
    COALESCE(SUM(CASE WHEN o.order_status <> 'cancelled' THEN ${reportNetSql} ELSE 0 END),0) AS netValue,
    COALESCE(SUM(o.order_type='delivery'),0) AS delivery, COALESCE(SUM(o.order_status='cancelled'),0) AS cancelled
    FROM customer_orders o ${where}`, params);
  const [counts] = await pool.query("SELECT COUNT(*) AS count FROM customer_orders");
  const completed = `${where} ${where ? "AND" : "WHERE"} o.order_status='completed'`;
  const [sales] = await pool.query(`SELECT COUNT(*) AS orders, COALESCE(SUM(${reportNetSql}),0) AS revenue, COALESCE(SUM(o.total_amount),0) AS grossRevenue, COALESCE(SUM(${reportRefundSql}),0) AS refunds, COALESCE(SUM(o.discount_amount),0) AS discounts FROM customer_orders o ${completed}`, params);
  const [dailySales] = await pool.query(`SELECT ${daySql} AS date, SUM(${reportNetSql}) AS value FROM customer_orders o ${completed} GROUP BY ${daySql} ORDER BY date`, params);
  const [items] = await pool.query(`SELECT MIN(i.item_name) AS name, SUM(i.quantity) AS quantity, SUM(i.line_total) AS revenue FROM customer_order_items i JOIN customer_orders o ON o.order_id=i.order_id ${completed} GROUP BY COALESCE(CAST(i.item_id AS CHAR),LOWER(TRIM(i.item_name))) ORDER BY quantity DESC, revenue DESC, name`, params);
  // Order IDs are permanent receipt numbers, independent of filters or cancellations.
  const ranked = `(SELECT source.*, source.order_id AS receipt_number FROM customer_orders source)`;
  const total = Number(totals[0].count);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / limit)));
  const [orders] = await pool.query(`SELECT o.*, UNIX_TIMESTAMP(o.created_at) AS created_at_epoch, c.is_registered, c.login_email FROM ${ranked} o LEFT JOIN customers c ON c.customer_id=o.customer_id ${where} ORDER BY o.created_at DESC,o.order_id DESC LIMIT ? OFFSET ?`, [...params, limit, (currentPage-1)*limit]);
  const [live] = await pool.query(`SELECT o.*, ${scheduledDateSql} AS scheduled_date, UNIX_TIMESTAMP(o.created_at) AS created_at_epoch, c.is_registered, c.login_email FROM ${ranked} o LEFT JOIN customers c ON c.customer_id=o.customer_id WHERE ${liveWindow.where} ORDER BY scheduled_date,o.preferred_time,o.created_at,o.order_id`, liveWindow.params);
  const all = [...orders, ...live];
  const ids = [...new Set(all.map(order => order.order_id))];
  if (ids.length) {
    const [lines] = await pool.query(`SELECT i.order_item_id,i.order_id,i.item_id,m.display_code,i.item_name,i.quantity,i.unit_price,i.line_total FROM customer_order_items i LEFT JOIN menu_items m ON m.item_id=i.item_id WHERE i.order_id IN (${ids.map(()=>"?").join(",")}) ORDER BY i.order_item_id`, ids);
    const grouped = new Map();
    for (const line of lines) { if (!grouped.has(line.order_id)) grouped.set(line.order_id,[]); grouped.get(line.order_id).push(line); }
    for (const order of all) order.items=grouped.get(order.order_id)||[];
  }
  const numeric = row => Object.fromEntries(Object.entries(row).map(([key,value])=>[key,Number(value)||0]));
  const saleItems=items.map(item=>({...item,quantity:Number(item.quantity),revenue:Number(item.revenue)}));
  return { orders:orders.map(normalizeOrderTimestamp), live:live.map(normalizeOrderTimestamp), page:currentPage, pages:Math.max(1,Math.ceil(total/limit)), total, allCount:Number(counts[0].count), summary:numeric(totals[0]), sales:{...numeric(sales[0]), dishes:saleItems.reduce((sum,item)=>sum+item.quantity,0), items:saleItems, winner:saleItems[0]||null, dailySales:dailySales.map(point=>({...point,value:Number(point.value)}))} };
}


// Frequent polls fetch scheduled/overdue work and items, not historical reports.
export async function pollLiveOrders(pool) {
  const liveWindow = liveQueueWindow();
  const [live] = await pool.query(`SELECT o.*, o.order_id AS receipt_number, ${scheduledDateSql} AS scheduled_date, UNIX_TIMESTAMP(o.created_at) AS created_at_epoch, c.is_registered, c.login_email
    FROM customer_orders o LEFT JOIN customers c ON c.customer_id=o.customer_id
    WHERE ${liveWindow.where} ORDER BY scheduled_date,o.preferred_time,o.created_at,o.order_id`,liveWindow.params);
  if(live.length) {
    const [lines]=await pool.query(`SELECT i.order_item_id,i.order_id,i.item_id,m.display_code,i.item_name,i.quantity,i.unit_price,i.line_total
      FROM customer_order_items i LEFT JOIN menu_items m ON m.item_id=i.item_id
      WHERE i.order_id IN (${live.map(()=>"?").join(",")}) ORDER BY i.order_item_id`,live.map(order=>order.order_id));
    const grouped=new Map();
    for(const line of lines){if(!grouped.has(line.order_id))grouped.set(line.order_id,[]);grouped.get(line.order_id).push(line);}
    for(const order of live)order.items=grouped.get(order.order_id)||[];
  }
  return {live:live.map(normalizeOrderTimestamp)};
}
