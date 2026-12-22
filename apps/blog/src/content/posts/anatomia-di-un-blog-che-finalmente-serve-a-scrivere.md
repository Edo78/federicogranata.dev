---
title: Anatomia di un blog che finalmente serve a scrivere
description: "Come sono approdato a Eleventy e Decap CMS: storia di un blog,
  delle sue architetture e di un programmatore che ogni tanto dovrebbe
  ricordarsi di scrivere."
category: tecnologia
format: nota
tags:
  - blog
  - eleventy
  - architettura-software
published: true
pinned: false
status: current
date: 2026-11-29T19:12:00.000+01:00
cover: /img/dal-caos-al-flusso-statico.png
coverAlt: "Un groviglio di server e cavi lascia il posto a un flusso lineare che trasforma file Markdown in un sito statico."
---
Come anticipato nel precedente articolo, negli ultimi anni ho tralasciato questo blog, dedicando decisamente più tempo allo sviluppo di una versione che mi soddisfacesse dal punto di vista tecnico che alla stesura dei suoi contenuti. Il che sarebbe perfettamente ragionevole se l'obiettivo fosse stato quello di sviluppare una piattaforma di blogging e non, come ingenuamente sostenevo, quello di avere un blog.

Non ostante questo piccolo fraintendimento tra me e me stesso, il percorso è stato interessante e mi ha dato modo di sperimentare diverse tecnologie, rivedere alcune delle mie convinzioni e, soprattutto, interrogarmi su quali fossero le mie effettive esigenze.

## Da dove sono partito

Negli anni ho sperimentato diverse soluzioni, utilizzando, tra gli altri, [Ghost](https://ghost.org/) e [WordPress](https://wordpress.org/) in modalità self-hosted come CMS headless, [Eleventy](https://www.11ty.dev/) (o 11ty, per gli amici) come generatore di siti statici e [Netlify](https://www.netlify.com/) per l'hosting.

Indipendentemente dal CMS utilizzato, l'architettura era sostanzialmente la stessa.

Il CMS si occupava, ovviamente, della gestione dei contenuti, Eleventy li recuperava tramite API e generava le pagine HTML e Netlify si occupava di eseguire la build e pubblicarne il risultato ogni volta che veniva notificata una modifica.

Le soluzioni che avevo sperimentato funzionavano. Questo è un dettaglio che ritengo importante sottolineare perché non sempre la decisione di abbandonare una soluzione è conseguenza del fatto che questa non funzioni. A volte ci si rende semplicemente conto che si sta risolvendo un problema più complesso di quello che si ha effettivamente.

Nel mio caso, indipendentemente dalla scelta del CMS, avevo un'applicazione, un database, un sistema di comunicazione tra servizi e la relativa infrastruttura da mantenere per consentirmi, in ultima analisi, di pubblicare del testo corredato da qualche immagine.

Il problema, quindi, non era tanto individuare un CMS migliore di quelli che avevo già sperimentato, quanto capire se avesse senso continuare a cercarlo tra quelli che si basavano sulla stessa architettura.

Forse si poteva fare di meglio.

## Cosa mi serve realmente?

Uno degli aspetti curiosi dello sviluppare qualcosa per sé stessi è che si ha il privilegio di essere contemporaneamente il committente e lo sviluppatore. Il che non implica necessariamente che le due figure vadano d'accordo.

Ho quindi cercato di definire alcuni requisiti:

- I contenuti devono essere miei e devo potervi accedere indipendentemente dagli strumenti che utilizzo per pubblicarli.
- Voglio poter tenere traccia delle modifiche apportate agli articoli nel corso del tempo.
- Voglio poter lavorare in locale, anche senza una connessione a internet, e verificare il risultato prima di pubblicarlo.
- Voglio avere a disposizione un'interfaccia per la gestione dei contenuti senza dover necessariamente aprire un IDE ogni volta che voglio correggere un refuso.
- Non voglio essere vincolato a uno specifico servizio di hosting.
- Non voglio dover mantenere un database per un sito i cui contenuti sono, nella quasi totalità dei casi, testuali.

Essendo uno sviluppatore software, avevo già a disposizione uno strumento che utilizzo quotidianamente e che soddisfaceva buona parte di questi requisiti: Git.

## Git come fonte dei contenuti

Se un articolo è sostanzialmente del testo con alcune informazioni a corredo, perché non rappresentarlo semplicemente con un file?

Ho quindi scelto di utilizzare Markdown per i contenuti e YAML, attraverso il *front matter* dei file, per le informazioni aggiuntive come il titolo, la categoria, i tag e le date di pubblicazione e aggiornamento.

Tutto risiede nello stesso repository Git in cui risiede il codice del sito, comprese le immagini, gli eventuali allegati agli articoli e le impostazioni del blog.

Questo mi consente non solo di avere uno storico delle modifiche al codice ma anche di poter ricostruire l'evoluzione di un articolo, confrontarne diverse versioni o recuperare qualcosa che ho erroneamente cancellato.

Inoltre, se domani decidessi di abbandonare tutte le tecnologie che sto attualmente utilizzando, mi rimarrebbe una raccolta di file di testo leggibili con un qualsiasi editor, insieme alle relative immagini e agli allegati.

Può sembrare una considerazione banale ma, in un'epoca in cui siamo sempre più abituati ad affidare i nostri dati ad applicazioni e servizi di terze parti, ritengo che la facilità con cui possiamo recuperare e riutilizzare questi dati meriti almeno altrettanta attenzione di quella che dedichiamo alle funzionalità offerte da tali strumenti.

**La possibilità di abbandonare uno strumento dovrebbe essere uno dei criteri con cui lo si sceglie.**

## Eleventy: il generatore di siti statici

Una delle poche costanti nelle varie incarnazioni di questo blog è stata Eleventy.

Per chi non avesse familiarità con il concetto di *Static Site Generator*, l'idea alla base è quella di generare le pagine del sito prima che qualcuno ne faccia richiesta, anziché generarle dinamicamente ogni volta che un utente vuole visualizzarle.

Nel caso di questo blog, Eleventy legge i file Markdown, li organizza in collezioni, applica i template e genera le pagine HTML che il visitatore visualizzerà.

Anche la suddivisione degli articoli per categoria, le pagine relative ai singoli tag (che ho preferito chiamare *topic* nell'interfaccia del sito), la paginazione e i feed Atom, sia quello generale del blog sia quelli delle singole categorie, vengono gestiti in fase di build.

Lo stesso vale per l'ottimizzazione delle immagini. Non devo preoccuparmi di produrre manualmente le varie versioni di un'immagine da utilizzare nelle anteprime degli articoli o negli articoli stessi. Partendo dall'immagine originale, durante la build ne vengono generate diverse varianti, sia in termini di dimensioni sia di formato.

Il risultato è un insieme di file statici che possono essere serviti da un qualsiasi web server senza che questo debba sapere alcunché di come siano stati generati.

Nessun database da interrogare, nessuna applicazione server-side da mantenere in esecuzione per consentirvi di leggere le mie farneticazioni.

In realtà questo era vero anche nelle precedenti incarnazioni del blog, almeno dal punto di vista del visitatore. La differenza è che adesso non ho più bisogno di mantenere in esecuzione un'applicazione e il relativo database nemmeno per generare il sito.

Avendo a disposizione una copia locale del repository e le dipendenze necessarie già installate posso, indipendentemente dalla disponibilità di servizi esterni, modificare i contenuti, generare il sito e verificare il risultato.

## Decap CMS: perché anche i programmatori possono apprezzare le interfacce grafiche

A questo punto avrei potuto limitarmi a scrivere gli articoli direttamente in Markdown, fare un commit, un push e considerare conclusa la questione.

Non che ci sia qualcosa di particolarmente oneroso in questa procedura ma, quando voglio scrivere un articolo o un racconto, preferirei potermi concentrare sulla scrittura e non sulla struttura dei dati che lo rappresentano.

C'è inoltre un altro aspetto, tutt'altro che marginale, da considerare: la coerenza dei dati.

Se, per esempio, voglio associare uno o più tag a un articolo, preferisco poterli selezionare tra quelli già definiti piuttosto che doverli riscrivere ogni volta, rischiando di introdurre degli errori di battitura e ritrovarmi con due tag distinti per quello che dovrebbe essere lo stesso argomento.

Dopo aver valutato diverse soluzioni, tra cui [TinaCMS](https://tina.io/), ho optato per [Decap CMS](https://decapcms.org/), precedentemente conosciuto come Netlify CMS.

Decap è un CMS open source che, invece di salvare i contenuti in un proprio database, interagisce direttamente con un repository Git.

Si tratta, di fatto, di un'applicazione web eseguita nel browser e la cui pagina di accesso viene distribuita insieme al sito.

Attraverso un file di configurazione posso definire la struttura dei contenuti, i campi che li compongono e alcuni dei vincoli che questi devono rispettare. Decap mi mette quindi a disposizione un'interfaccia per crearli e modificarli.

Quando salvo una modifica attraverso il CMS in produzione, questa si traduce in un commit sul repository.

Posso inoltre utilizzare Decap anche in locale, dove le modifiche vengono apportate direttamente ai file senza passare da GitHub e senza che sia necessario autenticarmi presso un servizio esterno.

Peraltro non ho limitato l'utilizzo di Decap alla gestione degli articoli e delle pagine. Anche diverse impostazioni del sito sono gestibili attraverso la stessa interfaccia.

### Chi configura il configuratore?

Le impostazioni del blog risiedono in un file JSON che contiene, tra le altre cose, le categorie, i relativi topic, i formati degli articoli e parametri come il numero di articoli da mostrare in ciascuna pagina.

Non avrebbe avuto molto senso dover replicare parte di queste informazioni nella configurazione di Decap, dovendomi poi preoccupare di mantenerle allineate.

Ho quindi fatto in modo che fosse Eleventy stesso a generare la configurazione del CMS a partire dalle impostazioni del sito.

Ho anche esteso Decap con alcuni widget personalizzati per la gestione delle categorie e dei relativi topic. Quando seleziono la categoria di un articolo, mi vengono proposti esclusivamente i topic associati a quella categoria.

Qualora decidessi di modificare direttamente un file Markdown, aggirando di fatto i controlli effettuati dal CMS, la validità dei dati verrebbe comunque verificata durante la build.

Il CMS mi agevola quindi nel rispetto di alcuni vincoli che non sono, però, di sua esclusiva competenza.

Un aspetto che apprezzo particolarmente è che Decap non diventa indispensabile nemmeno per la generazione del blog. Posso usarlo, posso modificare direttamente i file o posso decidere di sostituirlo con un altro CMS.

I contenuti rimangono gli stessi ed Eleventy continua a fare il suo lavoro.

## Tailwind CSS e le mie velleità da frontend developer

Sono principalmente uno sviluppatore backend e, non ostante negli anni mi sia trovato più volte a dovermi occupare anche di frontend, non è certo l'ambito in cui ritengo di esprimere al meglio le mie capacità.

Per la gestione dello stile del sito ho scelto [Tailwind CSS](https://tailwindcss.com/), un framework CSS basato sull'utilizzo di classi di utilità che consente di comporre lo stile degli elementi direttamente nei template.

Uno degli aspetti su cui volevo lavorare era quello di rendere il blog facilmente leggibile sia da desktop sia da dispositivi mobili, mantenendo una certa coerenza visiva tra contenuti di natura anche molto diversa.

Un articolo in cui parlo di Kubernetes e un racconto di orrore cosmico difficilmente susciteranno nel lettore le stesse emozioni (anche se, in certe circostanze, Kubernetes riesce a essere fonte di orrore non indifferente).

Volevo però che entrambi risultassero chiaramente parte dello stesso sito, senza sacrificare la possibilità di caratterizzare le diverse tipologie di contenuti.

## Dalla scrittura alla pubblicazione

Anche Netlify, come Eleventy, è sopravvissuto alle mie elucubrazioni architetturali.

Il processo di pubblicazione è però diventato più lineare:

1. Scrivo o modifico un articolo, direttamente o, per i motivi di cui sopra, preferibilmente tramite Decap CMS.
2. Le modifiche vengono salvate nel repository su GitHub.
3. Netlify rileva le modifiche sul branch di produzione e avvia il processo di build.
4. Vengono eseguiti i test, generato il sito e verificato il risultato della build.
5. Se i controlli hanno esito positivo, il risultato viene pubblicato.

Salvare un articolo nel repository non implica necessariamente pubblicarlo. Posso infatti mantenere degli articoli allo stato di bozza, beneficiando del versionamento anche durante la loro stesura e potendoli visualizzare nell'ambiente di sviluppo senza che vengano inclusi nel sito di produzione.

Questo non significa che siano riservati (il repository è pubblico), ma semplicemente che non sono ancora destinati ai lettori del blog.

Anche per un progetto relativamente piccolo come questo ho voluto introdurre dei test automatici e delle verifiche sul risultato della build. Gli stessi controlli che eseguo in locale vengono eseguiti da GitHub Actions e da Netlify.

Il fatto che si tratti di un progetto personale non è, a mio parere, un buon motivo per rinunciare a delle pratiche di sviluppo che ritengo valide. Anzi, è proprio nei progetti personali che ho la possibilità di sperimentare e affinare certe metodologie senza dover sottostare a vincoli imposti da altri.

Netlify mi permette inoltre di avere delle istanze del sito associate a branch diversi da quello di produzione e di visualizzare il risultato delle modifiche proposte attraverso una pull request prima di integrarle.

Per quanto riguarda Netlify, il fatto che sia il servizio che utilizzo attualmente non implica che debba esserlo anche in futuro.

Se dovessi decidere di spostare il sito altrove, dovrei occuparmi della configurazione del nuovo servizio di hosting, del processo di pubblicazione e dell'autenticazione del CMS, che attualmente si appoggia anch'essa a Netlify per interagire con GitHub.

Non dovrei invece preoccuparmi di esportare i contenuti da una piattaforma per importarli in un'altra. Li ho già tutti a disposizione.

Non credo che l'indipendenza da uno strumento debba necessariamente tradursi nell'assenza di dipendenze da esso, quanto piuttosto nella possibilità di sostituirlo senza che questa scelta abbia ripercussioni su tutto ciò che gli sta intorno.

## Ho finalmente finito?

Ovviamente no.

Ci sono ancora funzionalità che vorrei implementare, aspetti che vorrei migliorare e tecnologie che vorrei sperimentare.

Ma credo di essere arrivato a un punto in cui queste cose possono essere considerate delle evoluzioni del progetto e non dei prerequisiti per iniziare a utilizzarlo.

A posteriori, buona parte delle scelte architetturali che ho fatto sono riconducibili al desiderio di mantenere separati i contenuti dagli strumenti che utilizzo per gestirli e pubblicarli.

Il CMS deve facilitarmi la gestione dei contenuti, non determinarne l'esistenza. Il generatore deve occuparsi di renderli fruibili, il servizio di hosting di renderli accessibili.

E io, teoricamente, dovrei occuparmi di scriverli.

Proverò a fare la mia parte.

Per chi fosse interessato ad approfondire gli aspetti implementativi, il [repository del sito](https://github.com/Edo78/federicogranata.dev) è pubblico.
