const pages = {
  "/privacy-ordering": ["Privacy & Ordering", "Tietosuoja ja tilaaminen", "How Desi Dawat handles orders, payments and your personal information.", "Tietoa Desi Dawatin tilauksista, maksuista ja henkilötietojen käsittelystä."],
  "/reviews": ["Reviews", "Arvostelut", "Read customer reviews of Desi Dawat, a vegetarian Indian home kitchen in Oulu.", "Lue Desi Dawatin asiakasarvosteluja."],
  "/": ["Menu", "Ruokalista", "Explore freshly prepared vegetarian Indian food from Desi Dawat, a home kitchen in Oulu. Order for pickup or delivery.", "Tutustu Desi Dawatin Oulussa valmistamaan intialaiseen kasvisruokaan. Tilaa noutoon tai kotiinkuljetuksella."],
  "/about": ["About Us", "Tietoa meistä", "Discover Desi Dawat, a family-run Indian vegetarian home kitchen in Pateniemi, Oulu.", "Tutustu Desi Dawatiin, intialaista kasvisruokaa valmistavaan perhekeittiöön Oulun Pateniemessä."],
  "/menu-card": ["Menu PDF", "Ruokalista PDF", "View and download the current Desi Dawat menu with available dishes and prices.", "Katso ja lataa Desi Dawatin ajantasainen ruokalista annoksineen ja hintoineen."],
  "/order-form": ["Order via WhatsApp", "Tilaa WhatsAppissa"],
  "/order-now": ["Join Rewards", "Liity etuohjelmaan"],
  "/order-now/login": ["Customer Sign In", "Asiakkaan kirjautuminen"],
  "/order-now/sign-up": ["Create Account", "Luo asiakastili"],
  "/order-now/forgot-password": ["Forgot Password", "Unohtunut salasana"],
  "/order-now/reset-password": ["Reset Password", "Vaihda salasana"],
  "/order-now/profile": ["My Profile", "Oma profiili"],
  "/order-now/my-orders": ["My Orders", "Omat tilaukset"],
  "/order-now/offers": ["My Offers", "Omat tarjoukset"],
  "/order-now/rewards": ["My Rewards", "Omat edut"],
  "/order-confirmation": ["Order Confirmation", "Tilausvahvistus"],
  "/admin": ["Admin Dashboard", "Ylläpidon hallintapaneeli"],
  "/admin/login": ["Admin Sign In", "Ylläpidon kirjautuminen"],
  "/admin/about": ["About Us Management", "Esittelysivun hallinta"],
  "/admin/console": ["Admin Console", "Ylläpitokonsoli"],
  "/admin/time": ["Date and Time Management", "Päivä- ja aukioloaikojen hallinta"],
  "/admin/inventory": ["Inventory Management", "Varastonhallinta"],
  "/admin/flyers": ["Flyer Management", "Esitteiden hallinta"],
  "/admin/menu": ["Menu Management", "Ruokalistan hallinta"],
  "/admin/rewards": ["Rewards Management", "Etujen hallinta"],
  "/admin/customers": ["Customer Management", "Asiakashallinta"],
  "/admin/reports": ["Order Management", "Tilausten hallinta"],
  "/admin/documents": ["Document Management", "Asiakirjahallinta"],
};

// Only public information pages are indexable. No customer data enters metadata.
export function getPageMetadata(pathname, language) {
  const path = pathname.replace(/\/+$/, "") || "/";
  const page = pages[path];
  const fi = language === "fi";
  const publicPage = ["/", "/about", "/reviews", "/menu-card", "/privacy-ordering"].includes(path);
  return {
    title: `${page?.[fi ? 1 : 0] || (fi ? "Sivua ei löydy" : "Page Not Found")} | Desi Dawat`,
    description: page?.[fi ? 3 : 2] || (fi ? "Desi Dawat – intialainen kasvisruokaperhekeittiö Oulussa." : "Desi Dawat – a vegetarian Indian family kitchen in Oulu."),
    robots: publicPage ? "index, follow" : "noindex, nofollow",
  };
}
