import React, { useEffect, useMemo, useState } from "react";
import { addAdminCustomer, archiveAdminCustomer, deleteAdminCustomer, getAdminCustomers, restoreAdminCustomer } from "../api.js";

const currency = new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" });

export default function CustomerManagement({ token, mode = "active", compact = false, onChange }) {
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({ customer_name: "", customer_phone: "", email: "", delivery_address: "" });
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [activeCustomerCategory, setActiveCustomerCategory] = useState("");
  const [customerEditorOpen, setCustomerEditorOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadCustomers() {
    setLoading(true);
    setError("");
    try {
      const rows = await getAdminCustomers(token);
      setCustomers(Array.isArray(rows) ? rows : []);
    } catch (loadError) {
      setError(loadError.message || "Could not load customers.");
    } finally {
      setLoading(false);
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
    { id: "registered", fi: "Rekisteröityneet", en: "Registered", icon: "♙", description: "Asiakastilin luoneet / Customers with an account", customers: activeCustomers.filter((customer) => Boolean(Number(customer.is_registered))) },
    { id: "unregistered", fi: "Rekisteröitymättömät", en: "Unregistered", icon: "♧", description: "Vierastilaajat / Guest customers", customers: activeCustomers.filter((customer) => !Boolean(Number(customer.is_registered))) },
    { id: "repeated", fi: "Kanta-asiakkaat", en: "Repeat customers", icon: "↻", description: "Yli yhden tilauksen tehneet / Customers with more than one order", customers: activeCustomers.filter((customer) => Number(customer.order_count || 0) > 1) },
    { id: "archived", fi: "Arkistoidut asiakkaat", en: "Archived customers", icon: "▣", description: "Palauta tai poista / Restore or delete profiles", customers: archivedCustomers },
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
    if (!window.confirm(`Archive ${customer.customer_name}? Their order history will be kept. You can restore them from the Archived customers section here.`)) return;
    setError("");
    setMessage("");
    try {
      await archiveAdminCustomer(token, customer.customer_id);
      setMessage(`${customer.customer_name} was archived. Their order history is preserved.`);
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
      setMessage(`${customer.customer_name} was restored.`);
      await loadCustomers();
      await onChange?.();
    } catch (restoreError) {
      setError(restoreError.message || "Could not restore the customer.");
    }
  }

  async function deleteCustomer(customer) {
    if (!window.confirm(`Permanently delete ${customer.customer_name}'s archived profile? This cannot be undone. Profiles with order or reward history cannot be deleted.`)) return;
    setError("");
    setMessage("");
    try {
      await deleteAdminCustomer(token, customer.customer_id);
      setMessage(`${customer.customer_name}'s profile was permanently deleted.`);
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
              <p>Customer profiles are matched by phone number. Registered accounts show their customer ID and login email; other profiles are marked not registered. Order counts and lifetime value come from saved orders; cancelled orders are excluded.</p>
            </div>
            <button type="button" className="button button-outline" onClick={loadCustomers} disabled={loading}>Refresh</button>
          </div>
          {!customerEditorOpen && <div className="customer-add-action">
            <button type="button" className="button button-primary" onClick={() => {
              setCustomerEditorOpen(true);
              setActiveCustomerCategory("");
              setError("");
              setMessage("");
            }}>+ Lisää uusi asiakas / Add New Customer</button>
          </div>}
          {customerEditorOpen && <form className="customer-add-form" onSubmit={handleAdd}>
            <div className="customer-add-form-heading"><h3>Lisää uusi asiakas / Add New Customer</h3><button type="button" className="button button-outline" onClick={() => setCustomerEditorOpen(false)}>Sulje / Close</button></div>
            <label>Name<input required minLength={2} maxLength={120} value={form.customer_name} onChange={(event) => setForm({ ...form, customer_name: event.target.value })} /></label>
            <label>Phone<input required type="tel" maxLength={30} value={form.customer_phone} onChange={(event) => setForm({ ...form, customer_phone: event.target.value })} /></label>
            <label>Email (optional)<input type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
            <label>Address (optional)<input maxLength={500} value={form.delivery_address} onChange={(event) => setForm({ ...form, delivery_address: event.target.value })} /></label>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Lisätään… / Adding…" : "Lisää asiakas / Add customer"}</button>
          </form>}
          {!customerEditorOpen && !activeCategory && !loading && <div className="customer-category-empty"><strong>Valitse kategoria nähdäksesi asiakkaat / Choose a category to view customers</strong></div>}
          {!customerEditorOpen && <div className="customer-category-cards" role="group" aria-label="Customer categories">
            {customerCategories.map((category) => {
              const isActive = activeCustomerCategory === category.id;
              return <button key={category.id} type="button" aria-pressed={isActive} className={`customer-category-card${isActive ? " is-active" : ""}`} onClick={() => setActiveCustomerCategory((current) => current === category.id ? "" : category.id)}>
                <span className="customer-category-icon" aria-hidden="true">{category.icon}</span>
                <span className="customer-category-copy"><strong>{category.fi} / {category.en}</strong><small>{category.description}</small></span>
                <span className="customer-category-count"><strong>{category.customers.length}</strong><small>asiakasta / customers</small></span>
                <span className="customer-category-arrow" aria-hidden="true">→</span>
              </button>;
            })}
          </div>}
        </>
      )}

      {compact && <h3>Archived customers</h3>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      {(compact || mode === "archived" || (mode === "active" && !customerEditorOpen && activeCategory)) && (loading ? <p>Loading customers...</p> : (
        <>
        {!compact && <div className="customer-list-controls">
          <label className="customer-search">Search customers<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, phone, or email" /></label>
          <label className="customer-sort">Sort by / Lajittele<select value={sortField} onChange={(event) => setSortField(event.target.value)}>
            <option value="name">Name / Nimi</option>
            <option value="customer_number">Customer ID / Asiakasnumero</option>
            <option value="phone">Phone / Puhelin</option>
            <option value="orders">Order count / Tilausten määrä</option>
            <option value="lifetime_value">Lifetime value / Kokonaisarvo</option>
            <option value="last_order">Last order / Viimeisin tilaus</option>
          </select></label>
          <button type="button" className="button button-outline customer-sort-direction" onClick={() => setSortDirection((current) => current === "asc" ? "desc" : "asc")} aria-label={sortDirection === "asc" ? "Sort ascending" : "Sort descending"} title={sortDirection === "asc" ? "Sort ascending" : "Sort descending"}>{sortDirection === "asc" ? "↑ Ascending" : "↓ Descending"}</button>
        </div>}
        <div className="table-wrap">
          <table className="admin-table customer-table">
            <thead><tr><th>Customer</th><th>Phone</th><th>Account</th><th>Orders</th><th>Lifetime value</th><th>Last order</th><th>Action</th></tr></thead>
            <tbody>
              {visibleCustomers.map((customer) => (
                <tr key={customer.customer_id}>
                  <td data-label="Customer">
                    <strong className="customer-table-name">{customer.customer_name}</strong>
                    {(customer.delivery_address || customer.email || customer.login_email || customer.customer_number) && (
                      <details className="customer-extra-details">
                        <summary>More details</summary>
                        <div>
                          {customer.delivery_address && <span><b>Delivery address</b>{customer.delivery_address}</span>}
                          {customer.email && <span><b>Email</b>{customer.email}</span>}
                          {customer.login_email && customer.login_email.toLowerCase() !== String(customer.email || "").toLowerCase() && <span><b>Login email</b>{customer.login_email}</span>}
                          {customer.customer_number && <span><b>Customer ID</b>{customer.customer_number}</span>}
                        </div>
                      </details>
                    )}
                  </td>
                  <td data-label="Phone" className="customer-table-contact">{customer.customer_phone}</td>
                  <td data-label="Account">
                    {Boolean(Number(customer.is_registered))
                      ? <span className="status status-on">Registered</span>
                      : <span className="status status-off">Not registered</span>}
                  </td>
                  <td data-label="Orders">{Number(customer.order_count || 0)}</td>
                  <td data-label="Lifetime value">{currency.format(Number(customer.total_spent || 0))}</td>
                  <td data-label="Last order">{customer.last_order_at ? new Date(customer.last_order_at).toLocaleDateString("fi-FI") : "—"}</td>
                  <td data-label="Action" className="customer-table-action">{isViewingArchived
                    ? <div className="customer-table-action-buttons"><button type="button" className="button button-primary" onClick={() => restoreCustomer(customer)}>Restore</button><button type="button" className="button button-danger" onClick={() => deleteCustomer(customer)}>Delete</button></div>
                    : <button type="button" className="button button-outline" onClick={() => archiveCustomer(customer)}>Archive</button>}</td>
                </tr>
              ))}
              {!visibleCustomers.length && <tr><td colSpan={7}>{isViewingArchived ? "No archived customers." : activeCategory?.id === "registered" ? "No registered customers found." : activeCategory?.id === "unregistered" ? "No unregistered customers found." : activeCategory?.id === "repeated" ? "No repeat customers found. A repeat customer has more than one order." : "No customers match this search."}</td></tr>}
            </tbody>
          </table>
        </div>
        </>
      ))}
    </section>
  );
}
