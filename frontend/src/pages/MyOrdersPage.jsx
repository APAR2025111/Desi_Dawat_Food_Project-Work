import { useLanguage } from "../Language.jsx";
import React, { useEffect, useState } from "react";
import { getCustomerOrders, getCustomerOrderReceiptPdf, getOrderConfirmation, getMenu } from "../api.js";
import { useNavigate } from "react-router-dom";
import { useCustomerAccount } from "../CustomerAccount.jsx";

const rn=v=>String(v||"").toLowerCase().replace(/\s+/g," ").trim();
function buildReorderCart(lines,menu){const live=(menu||[]).filter(i=>i&&Number(i.is_available)!==0),q=new Map,skipped=[];for(const l of lines||[]){if(Number(l.unitPrice??l.unit_price)===0)continue;const id=l.item_id,w=rn(l.name??l.item_name);let m=id!=null&&id!==""?live.find(i=>String(i.item_id)===String(id)):0;if(!m)m=live.find(i=>[i.item_name,...String(i.item_name||"").split(/\s*\|\s*/)].some(x=>rn(x)===w||rn(x+" ("+i.display_code+")")===w));const k=Math.round(Number(l.quantity));if(!m||!(k>0)){skipped.push(l);continue}q.set(m.item_id,Math.min(100,(q.get(m.item_id)||0)+k))}return{cart:[...q].map(([id,k])=>({...live.find(i=>i.item_id===id),quantity:k})),skipped}}
const euro = new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" });

export default function MyOrdersPage() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const orderDate = new Intl.DateTimeFormat(language === "fi" ? "fi-FI" : "en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Helsinki",
});

  const { token, signOut } = useCustomerAccount();const navigate=useNavigate();const [reorderAction,setReorderAction]=useState(null);const [reorderMessages,setReorderMessages]=useState({});
  const [result, setResult] = useState(null);
  const [receiptAction, setReceiptAction] = useState(null);
  const [receiptMessages, setReceiptMessages] = useState({});

  useEffect(() => {
    const controller = new AbortController();
    getCustomerOrders(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ token, ...data });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401 || error.status === 403) {
          signOut();
        } else {
          setResult({ token, error: "Could not load your orders. Please try again." });
        }
      });
    return () => controller.abort();
  }, [token, signOut]);

  const current = result?.token === token ? result : null;
  const orders = current?.orders;

  async function handleReceipt(order) {
    const orderId = Number(order.order_id);
    setReceiptAction({ orderId });
    setReceiptMessages((messages) => ({ ...messages, [orderId]: "Preparing your one-page bilingual receipt…" }));
    try {
      const pdf = await getCustomerOrderReceiptPdf(token, orderId);
      const url = URL.createObjectURL(pdf);
      const receiptNumber = order.receipt_number || order.order_id;
      const link = document.createElement("a");
      link.href = url;
      link.download = `desi-dawat-receipt-${receiptNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setReceiptMessages((messages) => ({ ...messages, [orderId]: "Receipt downloaded." }));
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setReceiptMessages((messages) => ({ ...messages, [orderId]: error.message || "Could not load this receipt." }));
    } finally {
      setReceiptAction(null);
    }
  }

  async function handleReorder(order){const id=Number(order.order_id);setReorderAction(id);setReorderMessages(m=>({...m,[id]:null}));try{const [c,menu]=await Promise.all([getOrderConfirmation(id,token),getMenu()]);const {cart,skipped}=buildReorderCart(c?.items,menu);if(!cart.length){setReorderMessages(m=>({...m,[id]:"none"}));return}sessionStorage.setItem("desiDawatCart",JSON.stringify(cart));let note=null;if(skipped.length){const nm=g=>skipped.map(l=>{const p=String(l.name??l.item_name??"").replace(/\s*\(\d+\)\s*$/,"").split(/\s*\|\s*/).map(x=>x.trim());return p.length>1?(g?p[1]:p[0]):p[0]}).join(", ");note={en:"Some dishes from this order are no longer available and were not added: "+nm(0)+".",fi:"Joitakin tämän tilauksen annoksia ei ole enää saatavilla, eikä niitä lisätty: "+nm(1)+"."}}navigate("/",{state:{scrollToCart:true,reorderNotice:note}})}catch(e){if(e.status===401||e.status===403)signOut();else setReorderMessages(m=>({...m,[id]:"error"}))}finally{setReorderAction(null)}}
  return (
    <section aria-labelledby="my-orders-title">
      <h1 id="my-orders-title">{ui(t("Omat tilaukset", "My Orders"))}</h1>
      {!current && <p role="status">{ui("Loading your orders…")}</p>}
      {current?.error && <p role="alert">{ui(t("Tilauksiasi ei voitu ladata. Yritä uudelleen.", current.error))}</p>}
      {orders?.length === 0 && <p>{ui(t("Et ole vielä tehnyt tilausta kirjautuneena.", "You haven’t placed an order while signed in yet."))}</p>}
      {orders?.length > 0 && (
        <ul className="customer-order-list">
          {orders.map((order) => (
            <li key={order.order_id}>
              <div className="customer-order-heading">
                <h2>{ui(t("Kuitti", "Receipt"))} #{ui(order.receipt_number || order.order_id)}</h2>
                <span className={`customer-order-status status-${String(order.order_status || "unknown").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                  {ui(order.order_status)}
                </span>
              </div>
              <dl className="customer-order-details">
                <div>
                  <dt>{ui(t("Tilattu", "Ordered"))}</dt>
                  <dd><time dateTime={order.created_at}>{ui(orderDate.format(new Date(order.created_at)))}</time></dd>
                </div>
                <div>
                  <dt>{ui(t("Tilaustapa", "Order type"))}</dt>
                  <dd>{ui(order.order_type === "delivery" ? t("Kotiinkuljetus", "Delivery") : t("Nouto", "Takeaway"))}</dd>
                </div>
                {(order.preferred_date || order.preferred_time) && (
                  <div>
                    <dt>{ui(t("Toivottu ajankohta", "Requested for"))}</dt>
                    <dd>{ui(order.preferred_date || "-")}{ui(order.preferred_time ? ` ${t("klo", "at")} ${String(order.preferred_time).slice(0, 5)}` : "")}</dd>
                  </div>
                )}
                <div className="customer-order-total">
                  <dt>{ui(t("Yhteensä", "Total"))}</dt>
                  <dd>{ui(euro.format(Number(order.total_amount)))}</dd>
                </div>
              </dl>
              <div className="order-receipt-actions">
                <a className="button button-outline" href={`/order-confirmation?order=${order.order_id}`}>{t("Näytä tilaus", "View order")}</a>
                <button className="button button-secondary" type="button" disabled={receiptAction?.orderId === Number(order.order_id)} onClick={() => handleReceipt(order)}>
                  {ui(receiptAction?.orderId === Number(order.order_id) ? "Preparing PDF…" : "Download one-page receipt PDF")}
                </button>
                <button className="button button-primary" type="button" disabled={reorderAction===Number(order.order_id)} onClick={()=>handleReorder(order)}>{reorderAction===Number(order.order_id)?t("Lisätään…","Adding…"):t("Tilaa uudelleen","Reorder now")}</button>{/* dd76 */}
              </div>
              {reorderMessages[order.order_id]&&<p className="order-receipt-message" role="status">{reorderMessages[order.order_id]==="none"?t("Yhtään tämän tilauksen annoksista ei ole juuri nyt saatavilla ruokalistalla.","None of the dishes from this order are currently available on the menu."):t("Tätä uudelleentilausta ei voitu valmistella. Yritä uudelleen.","Could not prepare this reorder. Please try again.")}</p>}{receiptMessages[order.order_id] && <p className="order-receipt-message" aria-live="polite">{ui(t(({"Preparing your one-page bilingual receipt.": "Valmistellaan yksisivuista kaksikielistä kuittiasi…", "Receipt downloaded.": "Kuitti ladattu.", "Could not load this receipt.": "Kuittia ei voitu ladata."})[receiptMessages[order.order_id]] || "Kuittia ei voitu ladata. Yritä uudelleen.", receiptMessages[order.order_id]))}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
