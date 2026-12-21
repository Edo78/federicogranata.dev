# Core condiviso

`@federicogranata/core` è il pacchetto del monorepo usato dal blog (`apps/blog`) e dal sito personale (`apps/personal`). Entrambe le app registrano il plugin Eleventy di [`index.js`](index.js) dalle proprie configurazioni.

| Cosa vuoi modificare | Dove intervenire |
| --- | --- |
| Struttura comune delle pagine | [`layouts/base.njk`](layouts/base.njk) |
| Layout e componenti del profilo | [`layouts/personal.njk`](layouts/personal.njk) e [`partials/author-profile.njk`](partials/author-profile.njk) |
| Colori, tipografia e componenti del tema | [`css/base.css`](css/base.css) e [`css/site.css`](css/site.css), importato dai due entry point Tailwind |
| Font locali | [`fonts/`](fonts/), pubblicati dal plugin sotto `/fonts/`; le impronte dei file sono in [`fonts-manifest.json`](fonts-manifest.json) |
| Filtri e helper Eleventy condivisi | [`index.js`](index.js) e [`helpers/`](helpers/) |

I contenuti e le configurazioni Decap restano nelle rispettive app. Per un intervento sul tema, controlla il risultato sia sul blog sia sul sito personale: Netlify considera le modifiche a `packages/core` rilevanti per entrambe le build.
