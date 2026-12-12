import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../Language.jsx";
import { LETTERHEAD } from "../letterhead.js";

// Keep both language versions together; show only the selected language.
export default function PrivacyOrderingPage() {
  const { t } = useLanguage();
  const blocks = [
    ["Tuoretta kotiruokaa", "Freshly prepared food",
      "Valmistamme ruoan tuoreena tilauksesta kotikeittiössämme. Tarkista annoksen allergeenit ja kerro allergioista ennen tilaamista. Keittiömme käsittelee useita allergeeneja, joten emme voi taata allergeenitonta ympäristöä. Ota yhteyttä, jos olet epävarma annoksen sopivuudesta.",
      "We prepare food fresh to order in our home kitchen. Check dish allergens and tell us about allergies before ordering. Our kitchen handles multiple allergens, so we cannot guarantee an allergen-free environment. Contact us if you are unsure whether a dish is suitable."],
    ["Tilaukset ja toimitus", "Orders and delivery",
      "Tarkista yhteystietosi, osoitteesi, tuotteet ja toivottu aika ennen tilaamista. Hinnat ovat euroina. Tilausvahvistus kertoo, onko tilaus hyväksytty vai odottaako se vahvistusta. Jos toimitusmaksua ei voida laskea, voit muokata osoitetta, tarkistaa hinnaston tai maksaa toimitettaessa; toimitusmaksu lisätään ruokien hintaan. Kysy epäselvistä maksuista ennen tilaamista.",
      "Check your contact details, address, items and requested time before ordering. Prices are in euros. Your confirmation states whether your order is accepted or awaiting confirmation. If delivery cannot be calculated, edit your address, check the delivery rates or pay on delivery; the delivery charge is extra. Ask us about any unclear charge before ordering."],
    ["Muutokset ja ongelmat", "Changes and problems",
      "Ota yhteyttä mahdollisimman pian muutoksista, peruutuksista tai tilauksen ongelmista. Nopeasti pilaantuvalla tuoreella ruoalla ei yleensä ole verkkokaupan 14 päivän peruuttamisoikeutta. Tämä ei rajoita oikeuksiasi, jos tilauksessa on virhe. Jos ehdottamamme uusi toimitusaika ei sovi, voit peruuttaa tilauksen ja saada täyden hyvityksen.",
      "Contact us promptly about changes, cancellations or any problem with your order. Fresh, perishable food generally has no 14-day online-purchase withdrawal right. This does not affect your rights if something is wrong with your order. If a changed delivery time we propose does not suit you, you may cancel for a full refund."],
    ["Sinun tietosi", "Your information",
      "Käytämme nimeä, puhelinnumeroa, toimitusosoitetta ja tilaustietoja ruoan valmistamiseen, toimittamiseen ja yhteydenpitoon. Tarvitsemme nimen ja puhelinnumeron tilausta varten sekä osoitteen kotiinkuljetukseen. Asiakastili on vapaaehtoinen: tallennamme myös sähköpostin, salasanatiivisteen, tilaushistorian ja edut. Syntymäpäivätieto on vapaaehtoinen. Tilauksen yhteydessä antamasi allergia- ja muut lisätiedot tallentuvat tilaukseen; kerro vain tarpeellinen.",
      "We use your name, phone, delivery address and order details to prepare and deliver food and contact you. A name and phone are needed to order; delivery also needs an address. Accounts are optional: we also store email, a protected password hash, order history and rewards. Birthday information is optional. Allergy information and other notes you provide are saved with the order; share only what is needed."],
    ["Maksut ja selaimen muisti", "Payments and browser storage",
      "Stripe käsittelee verkkomaksut. Emme tallenna koko korttinumeroa tai turvakoodia. Maksuviitteet, maksun tila, korttityyppi ja viimeiset neljä numeroa voivat tallentua. Selain säilyttää kirjautumistunnisteen, ostoskorin, tilausvahvistuksen ja kielivalinnan. Kirjautumistunniste ei ole salasanasi. Palveluntarjoajat voivat käsitellä teknisiä tietoja, kuten IP-osoitteen, palvelun ja turvallisuuden vuoksi.",
      "Stripe handles online payments. We do not store full card numbers or security codes. We may store payment references and status, card type and last four digits. Your browser remembers a login token, cart, order confirmation and language; the login token is not your password. Service providers may process technical information such as IP addresses to operate and protect the service."]
  ];
  return <article className="privacy-ordering-page" aria-labelledby="privacy-ordering-title">
    <header className="privacy-ordering-header">
      <p className="eyebrow">DESI DAWAT · OULU</p>
      <h1 id="privacy-ordering-title">{t("Tietosuoja ja tilaaminen", "Privacy & Ordering")}</h1>
      <p>{t("Tuoretta ruokaa, selkeät tiedot ja henkilökohtaista palvelua.", "Fresh food, clear information and personal service.")}</p>
      <small>{t("Päivitetty 13.12.2026", "Updated 13 December 2026")}</small>
    </header>
    <section className="privacy-business-contact">
      <strong>Desi Dawat · Ruchi Srivastava</strong>
      <p>{t("Myyjä ja rekisterinpitäjä", "Seller and responsible for your personal data")} · {t("Y-tunnus", "Business ID")}: 3642889-3</p>
      <p>{LETTERHEAD.address}, {t("Suomi", "Finland")}</p>
      <a href={`mailto:${LETTERHEAD.email}`}>{LETTERHEAD.email}</a>{" · "}<a href={`tel:${LETTERHEAD.phone.replaceAll(" ", "")}`}>{LETTERHEAD.phone}</a>
    </section>
    <ul className="privacy-summary-list">{blocks.map(([fi,en,fiText,enText])=><li key={en}><h2>{t(fi,en)}</h2><p>{t(fiText,enText)}</p></li>)}</ul>
    <details className="privacy-details">
      <summary>{t("Tietojen säilytys, palveluntarjoajat ja oikeutesi", "Storage, service providers & your rights")}</summary>
      <section><h2>{t("Miksi käsittelemme tietoja", "Why we process information")}</h2>
        <p>{t("Tilaus- ja tilitietoja käsitellään tilausten ja asiakastilin hoitamiseen (sopimus), kirjanpitotietoja lakisääteisesti ja turvallisuustietoja palvelun väärinkäytön estämiseksi (oikeutettu etu). Vapaaehtoisten syntymäpäiväetujen peruste on suostumus. Allergiat voivat olla terveystietoja, joiden käsittely vaatii lisäsuojan ja soveltuvan perusteen, kuten nimenomaisen suostumuksen. Voit perua suostumuksesi ottamalla yhteyttä; se ei vaikuta aiempaan lailliseen käsittelyyn.",
        "We process order/account details to provide your order and account (contract), bookkeeping records to meet legal duties, and security information to prevent misuse (legitimate interest). Optional birthday benefits rely on consent. Allergies may reveal health information, which needs additional protection and an appropriate basis such as explicit consent. You can withdraw consent by contacting us; this does not affect earlier lawful processing.")}</p>
      </section>
      <section><h2>{t("Säilytys", "Retention")}</h2><p>{t("Tositteet ja tarpeelliset liiketapahtumatiedot säilytetään vähintään kuusi vuotta sen vuoden lopusta, jolloin tilikausi päättyi. Muut tilitiedot säilyvät tilin käyttöä varten, kunnes tili suljetaan tai tietoja ei enää tarvita. Tilausmuistiinpanot tallentuvat tilaukseen; ota yhteyttä tarpeettomien tietojen poistamiseksi. Oikeudellisia velvoitteita tai asian selvittämistä varten tarvittavia tietoja voidaan säilyttää pidempään. Poistopyyntö voi edellyttää käsittelyä myös varmuuskopioissa.",
      "Receipts and necessary transaction records are retained for at least six years from the end of the year in which the financial period ended. Other account details support your account until it is closed or the information is no longer needed. Notes remain with the order; contact us to remove unnecessary details. Records needed for a legal duty or an unresolved dispute may need longer retention. Deletion requests may also require handling in backups.")}</p></section>
      <section><h2>{t("Palveluntarjoajat", "Service providers")}</h2><p>{t("Tarpeellisia tietoja käsittelevät palvelusta riippuen verkkopalvelun ylläpito (Hostinger), maksupalvelu (Stripe), sähköposti ja toimituslaskenta (Google), reittipalvelu (HeiGIT/openrouteservice) sekä turvallisuuspalvelu (Cloudflare Turnstile). Google toimittaa myös verkon fontteja. Jos otat yhteyttä WhatsAppissa, myös WhatsApp käsittelee viestisi. Emme myy asiakastietojasi. Tietoja voi kulkea ETA-alueen ulkopuolelle; palveluntarjoajien siirtosuojat, kuten riittävää tietosuojaa koskevat päätökset tai EU:n vakiosopimuslausekkeet, kuvataan alla olevissa tiedoissa soveltuvin osin.",
      "Depending on the service used, necessary information is processed by Hostinger (hosting), Stripe (payments), Google (email, delivery calculations and web fonts), HeiGIT/openrouteservice (routing) and Cloudflare Turnstile (security). If you contact us on WhatsApp, WhatsApp also processes your messages. We do not sell customer data. Providers may process data outside the EEA; their applicable transfer safeguards, such as adequacy decisions or EU Standard Contractual Clauses, are described in the linked information.")}</p>
      <p className="privacy-provider-links"><a href="https://www.hostinger.com/legal/dpa">Hostinger</a> · <a href="https://stripe.com/privacy">Stripe</a> · <a href="https://policies.google.com/privacy/frameworks">Google</a> · <a href="https://heigit.org/privacy-policy/">HeiGIT</a> · <a href="https://www.cloudflare.com/turnstile-privacy-policy/">Cloudflare</a> · <a href="https://www.whatsapp.com/legal/privacy-policy-eea">WhatsApp</a></p></section>
      <section><h2>{t("Oikeutesi ja yhteydenotto", "Your rights and contact")}</h2><p>{t("Voit pyytää pääsyä tietoihisi, niiden korjausta, poistamista, käsittelyn rajoittamista tai siirtoa sekä vastustaa käsittelyä soveltuvin osin. Säilytysvelvoitteet voivat rajoittaa poistamista. Ota yhteyttä alla olevaan sähköpostiin; varmistamme henkilöllisyytesi tarvittaessa ja vastaamme yleensä kuukauden kuluessa. Voit myös tehdä valituksen tietosuojavaltuutetulle. Tilausongelmissa voit pyytää apua kuluttajaneuvonnasta ja tarvittaessa kuluttajariitalautakunnalta.",
      "You may request access, correction, deletion, restriction or transfer of your information, and object to processing where applicable. Required recordkeeping can limit deletion. Email us below; we may verify your identity and normally respond within one month. You can also complain to Finland's Data Protection Ombudsman. For an unresolved order problem, Consumer Advisory Services and, where applicable, the Consumer Disputes Board can help.")}</p>
      <p><a href={`mailto:${LETTERHEAD.email}`}>{LETTERHEAD.email}</a> · <a href="https://www.tietosuoja.fi/en/">{t("Tietosuojavaltuutettu", "Data Protection Ombudsman")}</a> · <a href="https://www.kkv.fi/en/consumer-affairs/consumer-advisory-services/">{t("Kuluttajaneuvonta", "Consumer advice")}</a> · <a href="https://www.kuluttajariita.fi/en/">{t("Kuluttajariitalautakunta", "Consumer Disputes Board")}</a></p></section>
    </details>
    <p className="privacy-back"><Link to="/">{t("Takaisin ruokalistaan", "Back to menu")}</Link></p>
  </article>;
}
