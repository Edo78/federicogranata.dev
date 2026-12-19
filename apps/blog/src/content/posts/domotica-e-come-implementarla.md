---
title: "Perché la mia domotica resta locale"
description: "Un hub locale richiede più lavoro iniziale, ma evita dipendenze fragili e lascia pieno controllo sulle automazioni."
category: tecnologia
format: nota
tags:
  - home-assistant
  - domotica
published: true
pinned: false
status: evergreen
date: 2022-02-04T18:31:52+01:00
updated: 2026-12-03
lastVerified: 2026-12-03
cover: /img/domotica-e-come-implementarla.jpg
coverAlt: "Un altoparlante intelligente grigio su una superficie chiara."
---

> **Aggiornamento — dicembre 2026**
>
> Ho aggiornato i riferimenti all'infrastruttura e alle automazioni. La scelta di fondo resta quella raccontata nel 2022: mantenere il controllo locale della mia domotica, accettando l'impegno necessario a gestirla.

Ci sono molte strade per ottenere un'abitazione domotica, alcune più facili da ottenere rispetto ad altre, ma spesso la facilità estrema è solo un modo per attirare utenti e in realtà creano più problemi di quanti ne risolvano. A volte vale la pena investire in un po' di impegno iniziale per ottenere risultati molto più significativi.

Molti dispositivi di quelli che considero "facili" richiedono una connessione a internet per interfacciarsi a un server di terze parti. Spesso la configurazione è questione di pochi minuti ma i problemi iniziano a sorgere quando si vuol sfruttare due dispositivi diversi, magari un sensore di movimento e un relè per controllare una lampada.

O ci si lega a uno specifico ecosistema di prodotti che dovrebbero interagire agevolmente tra di loro o inizierà ad essere più laborioso riuscire a farli comunicare e, in ogni caso, si dovrà sottostare alle possibili automazioni messe a disposizione dal servizio online che si sfrutta. Oltre a tutti questi inconvenienti bisogna sempre ricordare che è già successo in diversi casi che un'azienda fallisse o che decidesse di dismettere un servizio e tutti i dispositivi che si collegavano a un certo server sono improvvisamente diventati dei graziosi soprammobili lasciando gli utenti in una spiacevole situazione.

Per le mie esigenze ho scelto un hub locale: preferisco assumermi la responsabilità della sua gestione piuttosto che dipendere dalla continuità di un servizio esterno. Nel mio caso uso [Home Assistant](https://www.home-assistant.io/), che oggi gira su un cluster ad alta disponibilità basato su k3s. Quando scrissi questo articolo lo ospitavo su un Raspberry Pi 4: l'infrastruttura è cambiata, ma la scelta di mantenere il controllo locale è rimasta. Questo mi consente di integrare localmente molti dispositivi compatibili e di definire le automazioni in base alle mie esigenze.

Ad esempio non mi limito a controllare i caloriferi con un sensore di temperatura e un relè wifi ma ho fatto sì che il sistema controllasse nel mio calendario se, per caso dovessi essere in ufficio. Oppure ho impostato il sistema per accendere i climatizzatori nelle camere 25 minuti prima della sveglia del mio cellulare e farli andare per 30 minuti. In questo modo, a qualsiasi ora della mattina imposti la sveglia la temperatura sarà piacevole. In bocca al lupo cercando di ottenere qualcosa di simile con servizi gratuiti online.

Questi comportamenti sono ancora attuali, anche se nel frattempo ho riorganizzato la logica usando una macchina a stati in Node-RED. L'infrastruttura del cluster e il funzionamento delle automazioni meritano approfondimenti separati.

Ho invece sviluppato la riflessione sui criteri con cui scelgo gli strumenti e sui costi delle dipendenze in [La libertà di scegliere, la libertà di abbandonare](/opinioni/la-libertà-di-scegliere-la-libertà-di-abbandonare/). Il controllo locale non è una soluzione migliore in assoluto: è il compromesso che continuo a preferire per la mia domotica.
