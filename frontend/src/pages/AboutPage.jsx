import { useLanguage } from "../Language.jsx";
import React, { useEffect, useState } from "react";
import { getAboutPage, resolveImageUrl } from "../api.js";

const STORY_BY_LANGUAGE = {
  fi: {
    title: "Meidän tarinamme – Desi Dawatin takana ❤️",
    subtitle: "Perinteinen intialainen perhekeittiö · Oulu",
    paragraphs: [
      "Olemme perinteinen intialainen perhe Kotasta, Rajasthanista. Nimeni on Ruchi Srivastava, ja ruoanlaitto on aina ollut yksi suurimmista intohimoistani. Minulle keittiö on paljon enemmän kuin paikka, jossa valmistetaan ruokaa – se on paikka, jossa rakkaus, perheen perinteet ja kauniit muistot kohtaavat.",
      "Rakkauteni ruoanlaittoon kasvoi vähitellen koko perheemme yhteiseksi unelmaksi, Desi Dawatiksi. Mieheni työskenteli monta vuotta ydintutkijana ennen kuin hän liittyi mukaan tälle yhteiselle matkallemme. Yhdessä olemme yhdistäneet erilaiset kokemuksemme ja yhteisen rakkautemme intialaiseen ruokaan.",
      "Nykyään Oulu on kotimme, ja Desi Dawatin kautta haluamme jakaa kanssanne aitoa kasvisruokaa, jonka parissa olemme kasvaneet ja jota valmistamme edelleen samalla rakkaudella ja huolella.",
      "Intialaisessa perinteessä ruokaa pidetään lahjana ja siunauksena. Monet perheet aloittavat ateriansa pienellä rukouksella ja kiitollisuudella ruoasta. Uskomme myös, että ruoka on kaikkien aistien elämys – vastajauhettujen mausteiden tuoksu, värikkäät annokset, täyteläiset maut ja erilaiset rakenteet tekevät jokaisesta ateriasta erityisen.",
      "Monissa intialaisissa kodeissa ruokaa nautitaan perinteisesti puhtain käsin. Näin ruoan koostumuksen voi tuntea paremmin ja jokaisesta suupalasta voi nauttia aivan erityisellä tavalla.",
      "Meille ruoanlaitto ei ole vain aterioiden valmistamista – se on tapa jakaa pala kotiamme, kulttuuriamme ja iloamme kanssanne.",
      "Toimitamme ruoan suoraan omasta keittiöstämme kotiovellesi ilman välikäsiä tai ylimääräistä käsittelyä. Näin voimme pitää sekä laadun että hinnat täysin omissa käsissämme, ja jokainen ateria saapuu luoksesi tuoreena juuri sellaisena kuin sen valmistimme.",
      "Tällä uudella matkallamme Oulussa toivotamme teidät sydämellisesti tervetulleiksi keittiöömme. Toivomme, että jokainen Desi Dawatin ateria tuo pöytäänne palan Intiaa – rakkaudella valmistettuna."
    ],
    signOffGreeting: "Lämpimin terveisin,",
    signOffName: "Ruchi Srivastava",
    signOffTagline: "Desi Dawat – Intialaisen kotimme makuja ❤️"
  },
  en: {
    title: "Our Story – Behind Desi Dawat ❤️",
    subtitle: "Traditional Indian Family Kitchen · Oulu",
    paragraphs: [
      "We are a traditional Indian family from Kota, Rajasthan. My name is Ruchi Srivastava, and cooking has always been one of my greatest passions. For me, the kitchen is much more than a place to prepare food – it is where love, family traditions, and beautiful memories come together.",
      "What began as my love for cooking gradually grew into our family venture, Desi Dawat. My husband worked as a nuclear researcher for many years before joining me on this journey. Together, we have brought our different experiences and our shared love for Indian food into this dream.",
      "Today, Oulu is our home, and through Desi Dawat, we would love to share the authentic vegetarian food we grew up eating and still prepare with the same love and care.",
      "In Indian tradition, food is considered a blessing. Many families begin their meals with a small prayer, expressing gratitude for the food they are about to enjoy. We also believe that eating is an experience for all the senses – the aroma of freshly ground spices, vibrant colours, rich flavours, and different textures all make a meal special.",
      "In many Indian homes, eating with clean hands is also a cherished tradition. It allows us to feel the texture of the food and enjoy every bite more closely.",
      "For us, cooking is never just about preparing a meal; it is about sharing a little piece of our home, our culture, and our joy with you.",
      "We deliver straight from our kitchen to your door, with no middlemen or extra handling. That lets us keep both the quality and the prices in our own hands, so every meal reaches you fresh and just the way we made it.",
      "As we begin this chapter in Oulu, we warmly welcome you to our kitchen and hope every meal from Desi Dawat brings a taste of India – made with love – straight to your table."
    ],
    signOffGreeting: "Warm regards,",
    signOffName: "Ruchi Srivastava",
    signOffTagline: "Desi Dawat – A Taste of Our Indian Home ❤️"
  }
};

export default function AboutPage() {
  const { language, ui } = useLanguage();
  const [about, setAbout] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getAboutPage()
      .then(setAbout)
      .catch((loadError) => setError(loadError.message || "About Us content is unavailable right now."))
      .finally(() => setLoading(false));
  }, []);

  const story = language === "fi" ? STORY_BY_LANGUAGE.fi : STORY_BY_LANGUAGE.en;

  return (
    <section className="about-page">
      <header className="about-heading">
        <span className="eyebrow">{ui("DESI DAWAT · OULU")}</span>
        <h1>{story.title}</h1>
        <p>{story.subtitle}</p>
      </header>

      {loading ? (
        <p className="about-state">{ui("Loading our story…")}</p>
      ) : error ? (
        <p className="notice about-state" role="status">{ui(error)}</p>
      ) : (
        <>
          <div className="about-description">
            {story.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            <p className="about-signoff">
              {story.signOffGreeting}
              <br />
              <strong>{story.signOffName}</strong>
              <br />
              <em>{story.signOffTagline}</em>
            </p>
          </div>

          {about?.media?.length ? (
            <div className="about-media-grid">
              {about.media.map((media) => {
                const src = resolveImageUrl(media.media_url);
                return (
                  <figure className="about-media-card" key={media.media_id}>
                    {media.media_type === "video" ? (
                      <video controls preload="metadata" src={src} aria-label={ui("Desi Dawat video")} />
                    ) : (
                      <img src={src} alt={media.alt_text || "Desi Dawat kitchen and food"} loading="lazy" decoding="async" />
                    )}
                  </figure>
                );
              })}
            </div>
          ) : (
            <div className="about-media-placeholder">
              <div><span aria-hidden="true">📷</span><strong>{ui("Photos coming soon")}</strong></div>
              <div><span aria-hidden="true">▶</span><strong>{ui("Videos coming soon")}</strong></div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
