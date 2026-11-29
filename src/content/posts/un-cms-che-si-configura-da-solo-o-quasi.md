---
title: Un CMS che si configura da solo. O quasi.
description: Come ho fatto in modo che Eleventy generasse la configurazione del
  CMS che utilizzo per configurare Eleventy, senza necessariamente incorrere in
  una crisi esistenziale.
category: tecnologia
format: nota
tags:
  - blog
  - eleventy
  - architettura-software
published: false
pinned: false
status: current
date: 2026-11-29T19:54:00.000+01:00
cover: /img/cms-autoconfigurante_-automazione-in-primo-piano.png
coverAlt: Illustrazione del flusso di configurazione tra un CMS, un file JSON di
  impostazioni e un generatore di siti statici.
---
Nel precedente articolo vi ho raccontato come sono approdato all'utilizzo di Eleventy e Decap CMS per la realizzazione di questo blog, soffermandomi prevalentemente sulle motivazioni che mi hanno portato a scegliere queste tecnologie.

In quell'occasione ho accennato al fatto che fosse Eleventy stesso a generare la configurazione di Decap CMS, attraverso il quale posso, tra le altre cose, modificare alcune delle impostazioni utilizzate da Eleventy per generare il sito.

Se la frase precedente vi ha costretto a rileggerla almeno una volta, sappiate che è costata qualche rilettura anche a me.

Al di là dell'apparente circolarità della soluzione, vorrei approfondire le motivazioni che mi hanno portato a implementarla perché ritengo che rappresenti un discreto esempio di come alcuni principi di sviluppo software possano trovare applicazione anche in progetti relativamente semplici come questo blog.

## Tutto è iniziato con le categorie

Come avrete avuto modo di notare, gli articoli di questo blog sono suddivisi in tre categorie: Tecnologia, Narrativa e Opinioni.

Ciascuna categoria ha un nome, uno slug (utilizzato per la composizione degli URL), una descrizione e alcune altre proprietà.

Avrei potuto definire queste categorie direttamente nel codice di Eleventy, ma non vedevo particolari motivi per cui aggiungere una categoria al blog dovesse essere considerata una modifica al codice del sito.

Ho quindi deciso di far confluire queste informazioni in un file JSON, insieme ad altre impostazioni come il titolo del sito, il numero di articoli da mostrare in ciascuna pagina, i formati dei contenuti e alcune indicazioni sulle dimensioni delle immagini.

Eleventy utilizza queste informazioni per generare il sito. Il menu di navigazione, per esempio, viene costruito dinamicamente sulla base delle categorie definite e del loro ordine.

Fin qui nulla di particolarmente interessante.

Decap CMS, però, deve a sua volta conoscere le categorie disponibili per consentirmi di associarne una a ciascun articolo.

E Decap CMS si configura attraverso un file YAML.

Mi sono quindi ritrovato nella condizione di dover rappresentare la stessa informazione in due file diversi, in due formati diversi e per due applicazioni diverse.

Non mi piaceva.

## Don't Repeat Yourself

Il principio DRY (*Don't Repeat Yourself*) viene spesso associato alla necessità di evitare duplicazioni di codice.

Ritengo però che sia particolarmente interessante quando applicato alla rappresentazione delle informazioni e non necessariamente alla loro implementazione.

Il problema, infatti, non era tanto quello di dover scrivere due volte il nome di una categoria, quanto quello di avere due rappresentazioni indipendenti della stessa informazione, entrambe potenzialmente considerate valide dalle rispettive applicazioni.

Cosa sarebbe successo se avessi aggiunto una categoria alla configurazione di Eleventy dimenticandomi di aggiungerla a quella di Decap? O, peggio ancora, se avessi fatto il contrario?

Nel primo caso non avrei potuto selezionare dal CMS una categoria che il sito era perfettamente in grado di gestire. Nel secondo avrei potuto creare un articolo associandolo a una categoria che il sito non conosceva.

Certo, avrei potuto semplicemente ricordarmi di modificare entrambi i file ogni volta.

Avendo però avuto modo, negli anni, di constatare quanto possa essere fallace la mia memoria, non ritengo particolarmente saggio utilizzarla come meccanismo per garantire la coerenza dei dati di un'applicazione.

Avevo bisogno di quella che viene comunemente definita una *Single Source of Truth*, ovvero un'unica fonte autorevole per una determinata informazione.

Nel mio caso quella fonte esisteva già: il file contenente le impostazioni del sito.

Dovevo solo trovare un modo per far sì che anche Decap ne beneficiasse.

## Eleventy non genera necessariamente HTML

Eleventy è uno *Static Site Generator* e il suo utilizzo più comune è, comprensibilmente, quello di generare pagine HTML.

Ma se ci si astrae per un istante dalla finalità per cui viene prevalentemente utilizzato, quello che fa Eleventy è elaborare dei dati attraverso dei template per produrre dei file.

Che questi file contengano HTML, XML, JSON o YAML è, ai fini della soluzione che stavo cercando, relativamente ininfluente.

Del resto stavo già utilizzando Eleventy per generare i feed Atom del blog e la sitemap, tutti file XML.

Perché non utilizzarlo anche per generare il file di configurazione di Decap?

Ho quindi sostituito il file statico `config.yml` con un template Nunjucks, `config.yml.njk`, attraverso il quale Eleventy genera il file YAML che Decap si aspetta di trovare.

Nel template rimane la definizione della struttura dei contenuti, dei campi che li compongono e dei widget da utilizzare per modificarli. Le informazioni che sono invece già presenti nelle impostazioni del sito vengono recuperate da queste ultime.

Le opzioni del campo Categoria, per esempio, vengono generate iterando sulle categorie definite nelle impostazioni del sito.

Lo stesso avviene per i formati degli articoli.

Non ho quindi eliminato la configurazione di Decap, né ho cercato di renderne generica e dinamica ogni singola parte. Ho semplicemente evitato di definire al suo interno informazioni che erano già definite altrove.

Una distinzione che ritengo tutt'altro che marginale.

## I topic e le complicazioni che mi piace procurarmi

Le categorie, da sole, non sono sufficienti per organizzare adeguatamente i contenuti del blog.

Un articolo della categoria Tecnologia potrebbe parlare di JavaScript, di domotica o di stampa 3D. Per consentire al lettore di individuare altri articoli relativi a uno specifico argomento ho quindi introdotto quelli che nell'interfaccia del blog ho chiamato *topic*, tecnicamente rappresentati da dei tag.

Non volevo però che questi fossero delle semplici stringhe di testo liberamente associabili agli articoli.

Volevo poter definire un insieme di topic per ciascuna categoria e poter associare a un articolo un massimo di tre topic tra quelli previsti per la categoria di appartenenza.

Il limite di tre non è, ovviamente, una necessità tecnica. È una scelta editoriale. Se mi trovo nella condizione di voler associare un articolo a una decina di argomenti diversi, forse dovrei interrogarmi su quale sia effettivamente l'argomento di cui sto scrivendo.

La configurazione di Decap mi consente abbastanza agevolmente di definire un campo con un insieme predefinito di valori tra cui scegliere.

Nel mio caso, però, l'insieme dei valori selezionabili dipende dal valore di un altro campo dello stesso articolo: la categoria.

La semplice generazione del file di configurazione non era quindi più sufficiente.

## Estendere Decap CMS

Uno degli aspetti interessanti di Decap è la possibilità di implementare dei widget personalizzati.

Ho quindi implementato due widget, rispettivamente per la selezione della categoria e dei topic, facendo in modo che potessero comunicare tra loro.

Il primo è sostanzialmente un'estensione del widget di selezione già disponibile in Decap. Oltre a svolgere le sue normali funzioni, notifica eventuali variazioni della categoria selezionata.

Il secondo utilizza questa informazione per determinare quali topic rendere selezionabili.

Se cambio la categoria di un articolo, il widget dei topic aggiorna le opzioni disponibili e rimuove quelli precedentemente selezionati che non risultano più validi.

Rimaneva da capire come fornire al widget le informazioni sulle associazioni tra categorie e topic.

Indovinate un po' a chi ho chiesto di generare un altro file?

Eleventy, oltre al file di configurazione di Decap, genera un file JSON contenente l'associazione tra ciascuna categoria e i relativi topic.

Il widget recupera questo file quando ne ha bisogno, senza che sia necessario implementare un servizio che esponga tali informazioni attraverso delle API.

Anche in questo caso si tratta semplicemente di un file statico, generato a partire dalle impostazioni del sito.

## Non fidarsi dell'interfaccia utente

A questo punto potrei essere ragionevolmente sicuro del fatto che, utilizzando Decap, non mi ritroverò con un articolo della categoria Narrativa associato a un topic relativo alla stampa 3D.

Per quanto possa essere interessante un racconto dell'orrore ambientato all'interno di una stampante 3D, non è questa la sede in cui approfondirne il potenziale narrativo.

Ho però fatto una scelta architetturale ben precisa, di cui ho parlato nel precedente articolo: Decap non deve essere indispensabile per la gestione dei contenuti del blog.

Posso modificare direttamente i file Markdown, posso farli modificare da altri strumenti e posso, eventualmente, sostituire Decap con un altro CMS.

Non posso quindi delegare esclusivamente a Decap la responsabilità di garantire la validità dei dati.

Ho implementato dei controlli che vengono effettuati da Eleventy durante la build, verificando, tra le altre cose, che:

- La categoria associata a un articolo esista.
- Il formato dell'articolo sia tra quelli previsti.
- I topic associati all'articolo appartengano alla categoria selezionata.
- Non ci siano topic duplicati.
- Il numero massimo di topic non venga superato.

Se uno di questi controlli fallisce, fallisce la build e il sito non viene aggiornato.

Decap cerca di evitarmi la possibilità di commettere determinati errori, mentre Eleventy verifica che questi errori non siano stati commessi, indipendentemente dallo strumento che ho utilizzato per modificare i contenuti.

Per quanto i due meccanismi possano sembrare ridondanti, assolvono a due responsabilità differenti.

L'interfaccia utente dovrebbe agevolare la produzione di dati validi, non essere l'unico strumento attraverso il quale ne viene garantita la validità.

Ricordatevi, MAI fidarsi di un client.

## Il CMS che configura sé stesso

Torniamo quindi al titolo di questo articolo.

Attraverso Decap posso modificare non solo gli articoli e le pagine del blog, ma anche il file contenente le impostazioni del sito.

Posso aggiungere una categoria, definirne i topic, modificare l'ordine delle categorie nel menu di navigazione o aggiungere un nuovo formato per i contenuti.

Quando salvo le modifiche, queste vengono registrate attraverso un commit sul repository GitHub, Netlify avvia una nuova build ed Eleventy genera il sito, la nuova configurazione di Decap e il file contenente la tassonomia.

Una volta completata la pubblicazione e ricaricato il CMS, avrò quindi a disposizione un'interfaccia che riflette le modifiche apportate attraverso quella stessa interfaccia.

Non c'è alcuna dipendenza circolare durante l'esecuzione delle due applicazioni. Decap modifica dei dati ed Eleventy, in un momento successivo, utilizza quei dati per generare dei file, uno dei quali è la configurazione di Decap.

È bene precisare che non tutte le modifiche alle impostazioni sono necessariamente compatibili con i contenuti già esistenti.

Se, per esempio, rimuovo un topic che risulta ancora associato a uno o più articoli, dovrò occuparmi anche di questi ultimi. I controlli effettuati durante la build mi impediranno di pubblicare un sito con dati incoerenti, ma non prenderanno al posto mio le decisioni editoriali necessarie per risolvere il problema.

## Ne valeva la pena?

È una domanda che mi pongo spesso quando sviluppo qualcosa per me stesso, soprattutto considerando la mia spiccata propensione a investire diverse ore per automatizzare un'operazione che mi avrebbe richiesto qualche minuto.

Se il mio unico obiettivo fosse stato quello di evitarmi la fatica di modificare due file ogni volta che aggiungo una categoria, probabilmente no.

Ma l'obiettivo era leggermente diverso.

Volevo che le impostazioni del blog fossero rappresentate come dati, che gli strumenti che ne hanno bisogno attingessero alla stessa fonte e che la coerenza di questi dati non dipendesse né dalla mia memoria né dallo strumento utilizzato per modificarli.

Ho introdotto un po' di complessità nell'implementazione per ridurre quella necessaria alla gestione del sito.

Se il compromesso sia vantaggioso lo scoprirò, presumibilmente, utilizzandolo.

Sempre che, nel frattempo, non mi venga in mente qualche altra interessante funzionalità da implementare al posto di scrivere.
