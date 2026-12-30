import { useLanguage } from "../Language.jsx";
import React, { useEffect, useMemo, useState } from "react";
import { addAdminCustomer, archiveAdminCustomer, deleteAdminCustomer, getAdminCustomers, restoreAdminCustomer } from "../api.js";

const currency = new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" });

export default function CustomerManagement({ token, mode = "active", compact = false, onChange }) {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({ customer_name: "", customer_phone: "", email: "", delivery_address: "" });
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [activeCustomerCategory, setActiveCustomerCategory] = useState("");
  const [customerEditorOpen, setCustomerEditorOpen] = useState(false);
  const CUSTOMER_PAGE_SIZE = 50;
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreCustomers, setHasMoreCustomers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadCustomers() {
    setLoading(true);
    setError("");
    try {
      const rows = await getAdminCustomers(token, { limit: CUSTOMER_PAGE_SIZE, offset: 0 });
      const list = Array.isArray(rows) ? rows : [];
      setCustomers(list);
      setHasMoreCustomers(list.length === CUSTOMER_PAGE_SIZE);
    } catch (loadError) {
      setError(loadError.message || "Could not load customers.");
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreCustomers() {
    if (loadingMore || !hasMoreCustomers) return;
    setLoadingMore(true);
    setError("");
    try {
      const rows = await getAdminCustomers(token, { limit: CUSTOMER_PAGE_SIZE, offset: customers.length });
      const list = Array.isArray(rows) ? rows : [];
      let addedCount = 0;
      setCustomers((previous) => {
        const seen = new Set(previous.map((c) => c.customer_id));
        const fresh = list.filter((c) => !seen.has(c.customer_id));
        addedCount = fresh.length;
        return [...previous, ...fresh];
      });
      setHasMoreCustomers(list.length === CUSTOMER_PAGE_SIZE && addedCount > 0);
    } catch (loadError) {
      setError(loadError.message || "Could not load more customers.");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    loadCustomers();
  }, [token]);

  const searchMatchedCustomers = useMemo(() => {
    const searchText = search.trim().toLowerCase();
    return customers.filter((customer) =>
      Boolean(Number(customer.is_archived)) === (mode === "archived") &&
      `${customer.customer_name} ${customer.customer_phone} ${customer.email || ""} ${customer.login_email || ""} ${customer.customer_number || ""}`.toLowerCase().includes(searchText)
    );
  }, [customers, mode, search]);
  const activeCustomers = useMemo(() => customers.filter((customer) =>
    !Boolean(Number(customer.is_archived)) &&
    `${customer.customer_name} ${customer.customer_phone} ${customer.email || ""} ${customer.login_email || ""} ${customer.customer_number || ""}`.toLowerCase().includes(search.trim().toLowerCase())
  ), [customers, search]);
  const archivedCustomers = useMemo(() => customers.filter((customer) =>
    Boolean(Number(customer.is_archived)) &&
    `${customer.customer_name} ${customer.customer_phone} ${customer.email || ""} ${customer.login_email || ""} ${customer.customer_number || ""}`.toLowerCase().includes(search.trim().toLowerCase())
  ), [customers, search]);

  const customerCategories = useMemo(() => [
    { id: "all", fi: "Kaikki asiakkaat", en: "All customers", icon: "✦", description: "Kaikki asiakasprofiilit / All customer profiles", customers: activeCustomers },
    { id: "registered", fi: "Rekisteröityneet", en: t("Rekisteröitynyt", "Registered"), icon: "♙", description: "Asiakastilin luoneet / Customers with an account", customers: activeCustomers.filter((customer) => Boolean(Number(customer.is_registered))) },
    { id: "unregistered", fi: "Rekisteröitymättömät", en: "Unregistered", icon: "♧", description: "Vierastilaajat / Guest customers", customers: activeCustomers.filter((customer) => !Boolean(Number(customer.is_registered))) },
    { id: "repeated", fi: "Kanta-asiakkaat", en: "Repeat customers", icon: "↻", description: "Yli yhden tilauksen tehneet / Customers with more than one order", customers: activeCustomers.filter((customer) => Number(customer.order_count || 0) > 1) },
    { id: "archived", fi: "Arkistoidut asiakkaat", en: t("Arkistoidut asiakkaat", "Archived customers"), icon: "▣", description: "Palauta tai poista / Restore or delete profiles", customers: archivedCustomers },
  ], [activeCustomers, archivedCustomers]);
  const activeCategory = customerCategories.find((category) => category.id === activeCustomerCategory) || null;
  const categoryCustomers = mode === "active" && !compact
    ? (activeCategory?.customers || [])
    : searchMatchedCustomers;
  const isViewingArchived = mode === "archived" || activeCustomerCategory === "archived";
  const visibleCustomers = useMemo(() => {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    const compare = (first, second) => {
      let result = 0;
      if (sortField === "name" || sortField === "phone") {
        result = collator.compare(String(sortField === "name" ? first.customer_name || "" : first.customer_phone || ""), String(sortField === "name" ? second.customer_name || "" : second.customer_phone || ""));
      } else if (sortField === "last_order") {
        result = (Date.parse(first.last_order_at || "") || 0) - (Date.parse(second.last_order_at || "") || 0);
      } else {
        const property = { customer_number: "customer_number", orders: "order_count", lifetime_value: "total_spent" }[sortField];
        result = Number(first[property] || 0) - Number(second[property] || 0);
      }
      if (!result && sortField !== "name") result = collator.compare(String(first.customer_name || ""), String(second.customer_name || ""));
      return result * (sortDirection === "desc" ? -1 : 1);
    };
    return [...categoryCustomers].sort(compare);
  }, [categoryCustomers, sortField, sortDirection]);

  async function handleAdd(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await addAdminCustomer(token, form);
      setForm({ customer_name: "", customer_phone: "", email: "", delivery_address: "" });
      setMessage("Customer added. Order count and lifetime total will update automatically when they place orders.");
      await loadCustomers();
      setCustomerEditorOpen(false);
    } catch (saveError) {
      setError(saveError.message || "Could not add the customer.");
    } finally {
      setSaving(false);
    }
  }

  async function archiveCustomer(customer) {
    if (!window.confirm(ui(t(`Arkistoidaanko ${customer.customer_name}? Tilaushistoria säilytetään. Voit palauttaa asiakkaan Arkistoidut asiakkaat -osiosta.`, `Archive ${customer.customer_name}? Their order history will be kept. You can restore them from the Archived customers section here.`)))) return;
    setError("");
    setMessage("");
    try {
      await archiveAdminCustomer(token, customer.customer_id);
      setMessage(t(`${customer.customer_name} arkistoitiin. Tilaushistoria säilytetään.`, `${customer.customer_name} was archived. Their order history is preserved.`));
      await loadCustomers();
    } catch (archiveError) {
      setError(archiveError.message || "Could not archive the customer.");
    }
  }

  async function restoreCustomer(customer) {
    setError("");
    setMessage("");
    try {
      await restoreAdminCustomer(token, customer.customer_id);
      setMessage(t(`${customer.customer_name} palautettiin.`, `${customer.customer_name} was restored.`));
      await loadCustomers();
      await onChange?.();
    } catch (restoreError) {
      setError(restoreError.message || "Could not restore the customer.");
    }
  }

  async function deleteCustomer(customer) {
    if (!window.confirm(ui(t(`Poistetaanko asiakkaan ${customer.customer_name} arkistoitu profiili pysyvästi? Tätä ei voi perua. Profiilia, jolla on tilaus- tai etuhistoriaa, ei voi poistaa.`, `Permanently delete ${customer.customer_name}'s archived profile? This cannot be undone. Profiles with order or reward history cannot be deleted.`)))) return;
    setError("");
    setMessage("");
    try {
      await deleteAdminCustomer(token, customer.customer_id);
      setMessage(t(`Asiakkaan ${customer.customer_name} profiili poistettiin pysyvästi.`, `${customer.customer_name}'s profile was permanently deleted.`));
      await loadCustomers();
      await onChange?.();
    } catch (deleteError) {
      setError(deleteError.message || "Could not delete the archived customer.");
    }
  }

  return (
    <section className={`customer-management ${compact ? "customer-management-compact" : ""}`}>
      {!compact && mode === "active" && (
        <>
          <div className="customer-management-heading">
            <div>
              <p>{ui(t("Asiakasprofiilit yhdistetään puhelinnumeron perusteella. Rekisteröityneillä näkyvät asiakasnumero ja kirjautumissähköposti. Muut profiilit merkitään rekisteröitymättömiksi. Tilausmäärät ja ostosten kokonaisarvo lasketaan tallennetuista tilauksista ilman peruutettuja tilauksia.", "Customer profiles are matched by phone number. Registered accounts show their customer ID and login email; other profiles are marked not registered. Order counts and lifetime value come from saved orders; cancelled orders are excluded."))}</p>
            </div>
            <button type="button" className="button button-outline" onClick={loadCustomers} disabled={loading}>{ui(t("Päivitä", "Refresh"))}</button>
          </div>
          {!customerEditorOpen && <div className="customer-add-action">
            <button type="button" className="button button-primary" onClick={() => {
              setCustomerEditorOpen(true);
              setActiveCustomerCategory("");
              setError("");
              setMessage("");
            }}>{ui(t("+ Lisää uusi asiakas", "Add New Customer"))}</button>
          </div>}
          {customerEditorOpen && <form className="customer-add-form" onSubmit={handleAdd}>
            <div className="customer-add-form-heading"><h3>{ui(t("Lisää uusi asiakas", "Add New Customer"))}</h3><button type="button" className="button button-outline" onClick={() => setCustomerEditorOpen(false)}>{ui(t("Sulje", "Close"))}</button></div>
            <label>{ui(t("Nimi", "Name"))}<input required minLength={2} maxLength={120} value={form.customer_name} onChange={(event) => setForm({ ...form, customer_name: event.target.value })} /></label>
            <label>{ui(t("Puhelin", "Phone"))}<input required type="tel" maxLength={30} value={form.customer_phone} onChange={(event) => setForm({ ...form, customer_phone: event.target.value })} /></label>
            <label>{ui(t("Sähköposti (valinnainen)", "Email (optional)"))}<input type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
            <label>{ui(t("Osoite (valinnainen)", "Address (optional)"))}<input maxLength={500} value={form.delivery_address} onChange={(event) => setForm({ ...form, delivery_address: event.target.value })} /></label>
            <button type="submit" className="button button-primary" disabled={saving}>{ui(saving ? t("Lisätään…", "Adding…") : t("Lisää asiakas", "Add customer"))}</button>
          </form>}
          {!customerEditorOpen && !activeCategory && !loading && <div className="customer-category-empty"><strong>{ui(t("Valitse kategoria nähdäksesi asiakkaat", "Choose a category to view customers"))}</strong></div>}
          {!customerEditorOpen && <div className="customer-category-cards" role="group" aria-label={t("Asiakaskategoriat", "Customer categories")}>
            {customerCategories.map((category) => {
              const isActive = activeCustomerCategory === category.id;
              return <button key={category.id} type="button" aria-pressed={isActive} className={`customer-category-card${isActive ? " is-active" : ""}`} onClick={() => setActiveCustomerCategory((current) => current === category.id ? "" : category.id)}>
                <span className="customer-category-icon" aria-hidden="true">{ui(category.icon)}</span>
                <span className="customer-category-copy"><strong>{ui(t(category.fi, category.en))}</strong><small>{ui(t(...category.description.split(" / ")))}</small></span>
                <span className="customer-category-count"><strong>{ui(category.customers.length)}</strong><small>{ui(t("asiakasta", "customers"))}</small></span>
                <span className="customer-category-arrow" aria-hidden="true">→</span>
              </button>;
            })}
          </div>}
        </>
      )}

      {compact && <h3>{ui(t("Arkistoidut asiakkaat", "Archived customers"))}</h3>}
      {error && <p className="form-error" role="alert">{ui(error)}</p>}
      {message && <p className="form-success" role="status">{ui(message)}</p>}
      {ui((compact || mode === "archived" || (mode === "active" && !customerEditorOpen && activeCategory)) && (loading ? <p>{ui(t("Ladataan asiakkaita…", "Loading customers..."))}</p> : (
        <>
        {!compact && <div className="customer-list-controls">
          <label className="customer-search">{ui(t("Hae asiakkaita", "Search customers"))}<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Nimi, puhelin tai sähköposti", "Name, phone, or email")} /></label>
          <label className="customer-sort">{ui(t("Lajittele", "Sort by"))}<select value={sortField} onChange={(event) => setSortField(event.target.value)}>
            <option value="name">{ui(t("Nimi", "Name"))}</option>
            <option value="customer_number">{ui(t("Asiakasnumero", "Customer ID"))}</option>
            <option value="phone">{ui(t("Puhelin", "Phone"))}</option>
            <option value="orders">{ui(t("Tilausten määrä", "Order count"))}</option>
            <option value="lifetime_value">{ui(t("Kokonaisarvo", "Lifetime value"))}</option>
            <option value="last_order">{ui(t("Viimeisin tilaus", "Last order"))}</option>
          </select></label>
          <button type="button" className="button button-outline customer-sort-direction" onClick={() => setSortDirection((current) => current === "asc" ? "desc" : "asc")} aria-label={sortDirection === "asc" ? t("Lajittele nousevasti", "Sort ascending") : t("Lajittele laskevasti", "Sort descending")} title={sortDirection === "asc" ? t("Lajittele nousevasti", "Sort ascending") : t("Lajittele laskevasti", "Sort descending")}>{ui(sortDirection === "asc" ? t("↑ Nouseva", "↑ Ascending") : t("↓ Laskeva", "↓ Descending"))}</button>
        </div>}
        <div className="table-wrap">
          <table className="admin-table customer-table">
            <thead><tr><th>{ui(t("Asiakas", "Customer"))}</th><th>{ui(t("Puhelin", "Phone"))}</th><th>{ui(t("Asiakastili", "Account"))}</th><th>{ui(t("Tilaukset", "Orders"))}</th><th>{ui(t("Ostosten kokonaisarvo", "Lifetime value"))}</th><th>{ui(t("Viimeisin tilaus", "Last order"))}</th><th>{ui(t("Toiminto", "Action"))}</th></tr></thead>
            <tbody>
              {visibleCustomers.map((customer) => (
                <tr key={customer.customer_id}>
                  <td data-label={t("Asiakas", "Customer")}>
                    <strong className="customer-table-name">{customer.customer_name}</strong>
                    {(customer.delivery_address || customer.email || customer.login_email || customer.customer_number) && (
                      <details className="customer-extra-details">
                        <summary>{ui(t("Lisätiedot", "More details"))}</summary>
                        <div>
                          {customer.delivery_address && <span><b>{ui(t("Toimitusosoite", "Delivery address"))}</b>{customer.delivery_address}</span>}
                          {customer.email && <span><b>{ui(t("Sähköposti", "Email"))}</b>{customer.email}</span>}
                          {customer.login_email && customer.login_email.toLowerCase() !== String(customer.email || "").toLowerCase() && <span><b>{ui(t("Kirjautumissähköposti", "Login email"))}</b>{customer.login_email}</span>}
                          {customer.customer_number && <span><b>{ui(t("Asiakasnumero", "Customer ID"))}</b>{ui(customer.customer_number)}</span>}
                        </div>
                      </details>
                    )}
                  </td>
                  <td data-label={t("Puhelin", "Phone")} className="customer-table-contact">{customer.customer_phone}</td>
                  <td data-label={t("Asiakastili", "Account")}>
                    {Boolean(Number(customer.is_registered))
                      ? <span className="status status-on">{ui(t("Rekisteröitynyt", "Registered"))}</span>
                      : <span className="status status-off">{ui(t("Ei rekisteröitynyt", "Not registered"))}</span>}
                  </td>
                  <td data-label={t("Tilaukset", "Orders")}>{ui(Number(customer.order_count || 0))}</td>
                  <td data-label={t("Ostosten kokonaisarvo", "Lifetime value")}>{ui(currency.format(Number(customer.total_spent || 0)))}</td>
                  <td data-label={t("Viimeisin tilaus", "Last order")}>{ui(customer.last_order_at ? new Date(customer.last_order_at).toLocaleDateString(language === "fi" ? "fi-FI" : "en-GB") : "—")}</td>
                  <td data-label={t("Toiminto", "Action")} className="customer-table-action">{isViewingArchived
                    ? <div className="customer-table-action-buttons"><button type="button" className="button button-primary" onClick={() => restoreCustomer(customer)}>{ui(t("Palauta", "Restore"))}</button><button type="button" className="button button-danger" onClick={() => deleteCustomer(customer)}>{ui(t("Poista", "Delete"))}</button></div>
                    : <button type="button" className="button button-outline" onClick={() => archiveCustomer(customer)}>{ui(t("Arkistoi", "Archive"))}</button>}</td>
                </tr>
              ))}
              {!visibleCustomers.length && <tr><td colSpan={7}>{ui(isViewingArchived ? t("Ei arkistoituja asiakkaita.", "No archived customers.") : activeCategory?.id === "registered" ? t("Rekisteröityneitä asiakkaita ei löytynyt.", "No registered customers found.") : activeCategory?.id === "unregistered" ? t("Rekisteröitymättömiä asiakkaita ei löytynyt.", "No unregistered customers found.") : activeCategory?.id === "repeated" ? t("Kanta-asiakkaita ei löytynyt. Kanta-asiakas on tehnyt useamman kuin yhden tilauksen.", "No repeat customers found. A repeat customer has more than one order.") : t("Hakua vastaavia asiakkaita ei löytynyt.", "No customers match this search."))}</td></tr>}
            </tbody>
          </table>
        </div>
        {hasMoreCustomers && (
          <div className="admin-load-more-row">
            <button type="button" className="button button-outline" onClick={loadMoreCustomers} disabled={loadingMore}>
              {ui(loadingMore ? t("Ladataan…", "Loading…") : t("Näytä lisää", "Load more"))}
            </button>
          </div>
        )}
        </>
      )))}
    </section>
  );
}
