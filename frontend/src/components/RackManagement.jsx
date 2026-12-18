import React, { useEffect, useState } from "react";
import { useLanguage } from "../Language.jsx";
import { updateInventoryItem } from "../api.js";

const rackOf = item => String(item.rack_number || "").replace(/^rack\s*/i, "").trim();
const nameOf = item => item.item_name_en || item.item_name || item.item_name_fi || "";

export default function RackManagement({ items, token, onUpdated }) {
  const { t } = useLanguage();
  const [assignments, setAssignments] = useState(() => Object.fromEntries(items.map(item => [item.item_id, rackOf(item)])));
  useEffect(() => {
    setAssignments(current => Object.fromEntries(items.map(item => [item.item_id, Object.prototype.hasOwnProperty.call(current, item.item_id) ? current[item.item_id] : rackOf(item)])));
  }, [items]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState("");
  const changed = items.filter(item => assignments[item.item_id] !== rackOf(item));
  const visible = items.filter(item => nameOf(item).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).slice().sort((a,b) => nameOf(a).localeCompare(nameOf(b)));
  async function save() {
    setBusy(true); setNotice("");
    const saved = [];
    try {
      for (const item of changed) {
        await updateInventoryItem(token, item.item_id, { rack_number: assignments[item.item_id] || "" });
        saved.push({ ...item, rack_number: assignments[item.item_id] || "" });
      }
      setNotice(t("Hyllyvalinnat tallennettu.", "Rack selections saved."));
    } catch (error) {
      setNotice(`${t("Kaikkia valintoja ei tallennettu. Yritä uudelleen.", "Some selections could not be saved. Please retry.")} ${error.message || ""}`);
    } finally { if (saved.length) onUpdated(saved); setBusy(false); }
  }
  function download(rack) {
    setNotice("");
    const names = [...new Set(items.filter(item => rackOf(item) === rack).map(nameOf).filter(Boolean))].sort((a,b) => a.localeCompare(b));
    if (!names.length) return;
    try {
      const canvas = document.createElement("canvas"); canvas.width=1240; canvas.height=1754;
      const c=canvas.getContext("2d");
      // Mostly white artwork avoids large ink-heavy header and row fills.
      c.fillStyle="#ffffff"; c.fillRect(0,0,1240,1754);
      c.strokeStyle="#c5a15e"; c.lineWidth=3; c.strokeRect(35,35,1170,1684);
      c.fillStyle="#fffaf0"; c.fillRect(55,55,1130,190);
      c.fillStyle="#50392b"; c.textAlign="center"; c.font="bold 90px Arial";
      c.fillText(`${t("YRITYKSEN HYLLY", "BUSINESS RACK")} ${rack}`,620,185);
      const rackItems=items.filter(item=>rackOf(item)===rack);
      const groups=[
        {title:t("ELINTARVIKKEET", "FOOD ITEMS"), names:[...new Set(rackItems.filter(item=>item.item_category==="food_item").map(nameOf).filter(Boolean))].sort((a,b)=>a.localeCompare(b))},
        {title:t("PAKKAUSTARVIKKEET", "PACKING MATERIALS"), names:[...new Set(rackItems.filter(item=>item.item_category!=="food_item").map(nameOf).filter(Boolean))].sort((a,b)=>a.localeCompare(b))},
      ].filter(group=>group.names.length);
      const width=groups.length===2?528:1080;
      let font=36, layouts;
      const wrap=(text) => {
        const lines=[];let line="";
        for(const word of text.split(/\s+/)) {
          if(c.measureText(word).width>width-36) {
            if(line){lines.push(line);line="";}
            let chunk="";for(const char of word){if(c.measureText(chunk+char).width>width-36){lines.push(chunk);chunk="";}chunk+=char;}line=chunk;
          } else if(line && c.measureText(line+" "+word).width>width-36){lines.push(line);line=word;} else line=line?line+" "+word:word;
        }
        if(line)lines.push(line);return lines;
      };
      for(;font>=12;font-=2) {
        c.font=`600 ${font}px Arial`; layouts=groups.map(group=>group.names.map(wrap));
        const heights=layouts.map(rows=>rows.reduce((sum,lines)=>sum+lines.length*font*1.35+26,0));
        if(Math.max(...heights)<=1300)break;
      }
      if(font<12)throw new Error(t("Liikaa nimiä yhdelle sivulle.", "Too many names to fit legibly on one page."));
      c.textAlign="left";
      groups.forEach((group,col)=>{
        const x=80+col*(width+24);let y=365;
        c.fillStyle="#79582c";c.font="bold 29px Arial";
        c.fillText(group.title,x+18,312);
        c.strokeStyle="#c5a15e";c.lineWidth=2;c.beginPath();c.moveTo(x,330);c.lineTo(x+width,330);c.stroke();
        c.font=`600 ${font}px Arial`;
        for(const lines of layouts[col]) {
          const height=lines.length*font*1.35+16;
          c.fillStyle="#352b25";lines.forEach((line,i)=>c.fillText(line,x+18,y+font+5+i*font*1.35));
          c.strokeStyle="#e8e1d6";c.lineWidth=1;c.beginPath();c.moveTo(x,y+height);c.lineTo(x+width,y+height);c.stroke();
          y+=height+10;
        }
      });
      const url=canvas.toDataURL("image/png");setPreview(url);
      const a=document.createElement("a");a.href=url;a.download=`desi-dawat-rack-${rack}.png`;a.click();
    } catch(error){setNotice(error.message || t("Kuvan luonti epäonnistui.", "Could not create rack image."));}
  }
  return <section className="rack-management" aria-labelledby="rack-management-title">
    <h3 id="rack-management-title">{t("Hyllyjen hallinta", "Rack Management")}</h3>
    <p>{t("Valitse elintarvikkeille ja pakkaustarvikkeille hylly. Tallenna valinnat ja lataa ovikyltti.", "Choose a rack for food and packing items. Save your selections, then download each door label.")}</p>
    <div className="rack-summary-grid">{["1","2"].map(rack => <article key={rack} className="rack-summary-card">
      <h4>{t("Yrityksen hylly", "Business Rack")} {rack}</h4>
      <p>{items.filter(item=>assignments[item.item_id]===rack).length} {t("tuotetta", "items")}</p>
      <button type="button" className="button button-primary" disabled={busy || changed.length>0 || !items.some(item=>rackOf(item)===rack)} onClick={()=>download(rack)}>{t("Lataa ovikyltti PNG", "Download door label PNG")}</button>
    </article>)}</div>
    <label className="rack-search-label">{t("Hae nimellä", "Search by name")}<input type="search" value={search} onChange={event=>setSearch(event.target.value)} /></label>
    <div className="rack-item-list">{visible.map(item=><div className="rack-item-row" key={item.item_id}>
      <label htmlFor={`rack-item-${item.item_id}`}><strong>{nameOf(item)}</strong><small>{item.item_category==="food_item"?t("Elintarvike", "Food item"):t("Pakkaustarvike", "Packing material")}</small></label>
      <select id={`rack-item-${item.item_id}`} disabled={busy} value={assignments[item.item_id] || ""} onChange={event=>{setAssignments(current=>({...current,[item.item_id]:event.target.value}));setPreview("");setNotice("");}}>
        <option value="">{t("Ei hyllyä", "Unassigned")}</option><option value="1">{t("Yrityksen hylly", "Business Rack")} 1</option><option value="2">{t("Yrityksen hylly", "Business Rack")} 2</option>
        {assignments[item.item_id] && !["1","2"].includes(assignments[item.item_id]) && <option value={assignments[item.item_id]}>{assignments[item.item_id]}</option>}
      </select>
    </div>)}{!visible.length && <p>{t("Tuotteita ei löytynyt.", "No items found.")}</p>}</div>
    <button type="button" className="button button-primary" disabled={busy || !changed.length} onClick={save}>{busy?t("Tallennetaan...", "Saving..."):t("Tallenna hyllyvalinnat", "Save rack selections")}</button>
    {changed.length>0 && <p>{t("Tallenna muutokset ennen kuvan lataamista.", "Save changes before downloading a label.")}</p>}
    {notice && <p role="status">{notice}</p>}
    {preview && <img className="rack-label-preview" src={preview} loading="lazy" decoding="async" alt={t("Hyllyn ovikyltin esikatselu", "Rack door label preview")} />}
  </section>;
}
