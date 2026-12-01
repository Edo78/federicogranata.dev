---
title: Un blog statico, delle conversazioni dinamiche
description: Come ho integrato le conversazioni del fediverso in un blog
  statico, delegando a Mastodon la gestione dei commenti e ritrovandomi, quasi
  inevitabilmente, a ragionare di sistemi distribuiti.
category: tecnologia
format: nota
tags:
  - blog
  - architettura-software
  - fediverso
published: true
pinned: false
status: current
date: 2026-12-01T08:50:00.000+01:00
cover: /img/rete-federata-attorno-al-blog.png
coverAlt: Illustrazione di un blog statico collegato a una rete decentralizzata
  di conversazioni, rappresentativa dell'integrazione con il fediverso.
---
Uno degli aspetti che ho particolarmente apprezzato dei blog, soprattutto quando hanno iniziato a diffondersi, è la possibilità di instaurare un dialogo tra chi scrive e chi legge.

Per quanto il nome di questo blog possa suggerire che io sia particolarmente incline a farneticare in solitudine, non mi dispiacerebbe affatto che qualcuno contribuisse alle mie elucubrazioni, magari facendomi notare che alcune delle mie convinzioni sono meno fondate di quanto io ritenga.

Nei precedenti articoli vi ho raccontato alcune delle scelte architetturali alla base di questo sito, tra cui quella di non avere un'applicazione server-side e un database da mantenere in esecuzione per consentirvi di leggerne i contenuti.

Volendo introdurre la possibilità di commentare gli articoli, mi sono quindi ritrovato a dover conciliare due esigenze apparentemente contrastanti: quella di mantenere statico il blog e quella di consentire ai lettori di interagire dinamicamente con i suoi contenuti.

Avrei potuto implementare un sistema di gestione dei commenti.

Avrei anche potuto ricordarmi che l'obiettivo era quello di avere un blog e non di sviluppare una piattaforma di blogging.

Incredibilmente, questa volta me ne sono ricordato.

## Non tutto deve essere di mia competenza

Implementare un sistema di commenti significa occuparsi di qualcosa di più che consentire a qualcuno di scrivere del testo da associare a un articolo.

Bisogna interrogarsi su come identificare gli autori dei commenti, come gestire le risposte, come contrastare lo spam, come moderare le conversazioni, come conservare i dati e come consentire agli utenti di modificare o cancellare ciò che hanno scritto.

Si tratta di problematiche interessanti dal punto di vista dello sviluppo software, ma non vedevo particolari motivi per cui dovessero diventare delle problematiche di questo blog.

Esistono già applicazioni il cui scopo è, tra le altre cose, consentire alle persone di interagire attraverso delle conversazioni pubbliche.

Una di queste è [Mastodon](https://joinmastodon.org/).

## Mastodon e il fediverso

Per chi non lo conoscesse, Mastodon è un software open source per la realizzazione di piattaforme di microblogging che, attraverso il protocollo ActivityPub, possono comunicare tra loro e con altre applicazioni che supportano lo stesso protocollo.

A differenza di quanto avviene con buona parte dei social network a cui siamo abituati, non esiste un unico servizio Mastodon presso il quale sia necessario registrarsi.

Esistono diverse istanze, gestite da soggetti diversi, ciascuna con le proprie regole e la propria comunità di utenti.

Gli utenti di queste istanze possono, compatibilmente con le politiche di federazione delle rispettive istanze, interagire tra loro.

Mastodon fa infatti parte di quello che viene comunemente chiamato *fediverso*, un insieme di servizi indipendenti che possono interoperare attraverso protocolli condivisi.

Ho già da tempo un [account personale su Mastodon](https://mastodon.uno/@edo78) e ho quindi pensato di sfruttare questa infrastruttura per consentire ai lettori del blog di commentarne gli articoli.

L'idea alla base della soluzione è piuttosto semplice: a ciascun nuovo articolo del blog viene associato un post su Mastodon e le risposte a quel post costituiscono, di fatto, i commenti all'articolo.

Non ho bisogno di implementare un sistema di autenticazione, né di definire come debbano essere memorizzati i commenti o come debbano essere gestite le risposte.

Sono tutte responsabilità di un sistema che già esiste e che è stato progettato per assolverle.

## Un account per il blog

Non volevo però che il mio account personale diventasse un semplice strumento per la distribuzione automatica dei contenuti del blog.

Ho quindi creato un [account dedicato a Edo e le sue Farneticazioni](https://mastodon.uno/@edo_e_le_sue_farneticazioni), contrassegnato come bot, il cui compito è quello di pubblicare un annuncio ogni volta che viene pubblicato un nuovo articolo.

Chi fosse interessato ai contenuti di questo blog può seguire direttamente quell'account, indipendentemente dall'interesse che possa avere nei confronti delle mie altre attività sul fediverso.

Chi volesse commentare un articolo può invece rispondere al relativo post utilizzando il proprio account Mastodon o, laddove l'interoperabilità lo consenta, un account su un altro servizio del fediverso.

Ho inoltre associato entrambi gli account al blog attraverso il meccanismo di verifica dei collegamenti offerto da Mastodon, che si basa sull'attributo HTML `rel="me"`.

Non è stato necessario sottoporre dei documenti a qualcuno per ottenere una spunta. È sufficiente poter dimostrare di avere il controllo sia del profilo Mastodon sia del sito a cui quel profilo fa riferimento.

## Quando un articolo è effettivamente pubblicato?

A questo punto mi serviva un meccanismo per automatizzare la pubblicazione degli annunci.

Come vi ho raccontato in un precedente articolo, quando salvo un articolo attraverso Decap CMS, viene effettuato un commit sul repository GitHub del sito.

Avrei quindi potuto implementare un workflow di GitHub Actions che, a fronte di un commit contenente un nuovo articolo, si occupasse di pubblicare il relativo annuncio su Mastodon.

C'è però un piccolo problema.

Il fatto che un articolo sia presente nel repository non implica che sia stato pubblicato.

Potrebbe essere ancora allo stato di bozza, potrebbe avere una data di pubblicazione futura o, più semplicemente, potrebbe essere fallita la build del sito.

Non mi sembrava particolarmente elegante annunciare la pubblicazione di un articolo invitando i lettori a visitare una pagina che non esiste.

Ho quindi deciso che l'automazione non dovesse determinare quali articoli annunciare sulla base del contenuto del repository, bensì sulla base del sito effettivamente pubblicato.

Ed è qui che torna a esserci utile Eleventy.

Come ho già avuto modo di raccontarvi, Eleventy non genera necessariamente file HTML.

Durante la build del sito viene quindi generato anche un file JSON contenente un elenco degli articoli pubblicati, con alcune informazioni a corredo, tra cui il loro identificativo, il titolo, l'URL e la data di pubblicazione.

Il file contiene inoltre la revisione Git utilizzata per generare il sito e un'indicazione relativa all'ambiente in cui è avvenuta la build.

Il workflow, eseguito indicativamente ogni quindici minuti, recupera questo file dal sito pubblico, verifica che si tratti di un deploy di produzione e che la revisione appartenga alla storia del branch `main`.

Solo a quel punto valuta quali articoli debbano essere annunciati, tenendo conto anche della loro data di pubblicazione e del loro stato editoriale.

Gli ambienti di sviluppo e di collaudo non devono infatti poter generare annunci su Mastodon.

Anche in questo caso preferisco che l'assenza di effetti collaterali indesiderati sia garantita dall'implementazione anziché dalla mia capacità di ricordarmi di non fare qualcosa.

## Come faccio a sapere cosa ho già annunciato?

Naturalmente non voglio che, ogni quindici minuti, il bot annunci nuovamente tutti gli articoli del blog.

Ho quindi bisogno di mantenere traccia degli articoli per i quali è già stato pubblicato un annuncio e, soprattutto, di conservare l'identificativo del post Mastodon associato a ciascuno di essi.

Dove salvare queste informazioni?

Mi verrebbe quasi da proporvi un indovinello ma, se avete letto i miei precedenti articoli, non credo sarebbe particolarmente difficile indovinarne la soluzione.

In un file JSON all'interno del repository Git del sito.

Ho però preferito mantenere queste informazioni separate dai file Markdown che rappresentano gli articoli.

L'associazione tra un articolo e un post su Mastodon è un'informazione relativa a una specifica integrazione, non una proprietà intrinseca del contenuto dell'articolo.

Se domani decidessi di abbandonare Mastodon, non vorrei dover modificare tutti gli articoli del blog per eliminare le informazioni relative a questa integrazione.

Ciascun articolo ha inoltre un identificativo che non dipende dal suo titolo o dalla categoria di appartenenza. Di default viene utilizzato il nome del file Markdown, ma è possibile esplicitare un identificativo nel front matter qualora si renda necessario rinominare il file.

Posso quindi modificare un articolo senza che il sistema lo consideri un nuovo contenuto da annunciare.

Alla prima esecuzione dell'automazione vengono registrati gli articoli già pubblicati, senza che vengano generati degli annunci per ciascuno di essi.

Non volevo che la prima attività del bot fosse quella di inondare la timeline dei suoi eventuali follower con l'intero archivio del blog.

## Le gioie dei sistemi distribuiti

Fin qui il processo potrebbe sembrare relativamente banale:

1. Individuo un articolo che non è ancora stato annunciato.
2. Pubblico un post su Mastodon.
3. Salvo nel repository l'identificativo del post appena pubblicato.

Cosa succede, però, se la seconda operazione va a buon fine e la terza fallisce?

Alla successiva esecuzione del workflow l'articolo risulterebbe ancora da annunciare, non ostante l'annuncio esista già su Mastodon.

Lo stesso problema si presenterebbe se la richiesta di pubblicazione andasse in timeout dopo essere stata elaborata dal server ma prima che il client abbia ricevuto la risposta.

Il fatto che un client non abbia ricevuto una conferma del successo di un'operazione non implica che questa non sia stata eseguita.

Potrei approfittarne per parlarvi diffusamente di transazioni distribuite ma cercherò, almeno per questa volta, di contenermi.

Non avendo la possibilità di effettuare atomicamente una modifica al repository GitHub e la pubblicazione di un post su Mastodon, ho implementato un meccanismo che consente di riconciliare lo stato dei due sistemi.

Prima di effettuare la richiesta a Mastodon, registro nel repository l'intenzione di pubblicare un annuncio, associando all'articolo lo stato `pending`.

La richiesta di pubblicazione contiene inoltre una *Idempotency-Key*, derivata dall'identificativo dell'articolo.

Mastodon supporta questo meccanismo per evitare che la ripetizione di una richiesta di pubblicazione comporti la creazione di più post, se effettuata entro un determinato intervallo di tempo.

Una volta ottenuta la conferma della pubblicazione, aggiorno il registro associando all'articolo lo stato `posted` e conservando l'identificativo e l'URL del post.

Se, alla successiva esecuzione del workflow, dovessi trovare un articolo ancora nello stato `pending`, non procederei immediatamente a pubblicarne un nuovo annuncio.

Cercherei prima nella timeline pubblica del bot un post che contenga l'esatto URL dell'articolo.

Se lo trovassi, potrei recuperare le informazioni necessarie a completare la registrazione senza pubblicare alcunché.

In caso contrario, potrei ripetere la richiesta utilizzando la stessa chiave di idempotenza, purché non sia trascorso troppo tempo dal precedente tentativo.

Mastodon conserva infatti queste chiavi per un periodo limitato. Trascorso un intervallo prudenziale di cinquanta minuti, preferisco che l'automazione si interrompa e richieda un mio intervento piuttosto che rischiare di pubblicare un duplicato.

Non credo che automatizzare un processo implichi necessariamente delegare a un automatismo tutte le decisioni relative a quel processo.

Soprattutto quando non si dispone delle informazioni necessarie per prendere una decisione con ragionevole certezza.

## Git come strumento di integrazione

Una volta registrata l'associazione tra un articolo e il relativo post su Mastodon, devo rendere questa informazione disponibile al lettore.

Essendo il blog un sito statico, è necessario generare nuovamente le pagine interessate.

Il workflow, dopo aver aggiornato il registro sul repository, richiede quindi esplicitamente a Netlify di effettuare una nuova build del sito attraverso un *build hook*.

Anche questa operazione può, ovviamente, fallire.

Nel file JSON pubblicato dal sito ho quindi incluso anche un hash del registro delle pubblicazioni utilizzato durante la build.

Il workflow può confrontarlo con quello del registro presente nel repository e determinare se il sito debba ancora essere aggiornato, eventualmente richiedendo nuovamente una build.

Non è necessario che tutte le operazioni abbiano successo durante la stessa esecuzione del workflow.

È sufficiente che, una volta ripristinate le condizioni necessarie al loro funzionamento, i diversi sistemi possano convergere verso uno stato coerente.

È un esempio, per quanto relativamente semplice, di quello che viene definito un modello di *eventual consistency*.

Il fatto che la possibilità di commentare un articolo non compaia contestualmente alla sua pubblicazione è un compromesso che, per questo specifico progetto, ritengo assolutamente accettabile.

## Ma i commenti dove sono?

Fino a questo momento vi ho raccontato come ho fatto ad associare un post su Mastodon a ciascun nuovo articolo del blog.

Potrei considerare sufficiente mostrare, in fondo all'articolo, un link attraverso il quale raggiungere la relativa conversazione.

Mi faceva però piacere consentire ai lettori di leggere i commenti senza dover necessariamente abbandonare il blog e senza che fosse necessario avere un account sul fediverso.

Mastodon espone delle API attraverso le quali è possibile recuperare il contesto di un post, comprese le risposte pubbliche conosciute dall'istanza interrogata.

Avrei potuto recuperare queste informazioni durante la build del sito, ma questo avrebbe implicato la necessità di effettuare una nuova build ogni volta che qualcuno avesse aggiunto, modificato o cancellato un commento.

Avrei anche potuto fare in modo che il browser del lettore interrogasse direttamente l'istanza Mastodon.

Ho preferito evitare entrambe le soluzioni.

Non volevo introdurre una dipendenza dalla disponibilità di Mastodon durante la generazione del sito, né volevo che il browser dei lettori dovesse comunicare direttamente con un servizio esterno per visualizzare i commenti.

Ho quindi implementato una piccola funzione serverless, ospitata su Netlify, che si occupa di recuperare le risposte da Mastodon e di restituirle al browser.

La funzione non richiede alcuna autenticazione presso Mastodon perché si limita a recuperare informazioni pubbliche.

Le risposte vengono inoltre mantenute in cache per un breve periodo di tempo, evitando di dover interrogare Mastodon a fronte di ogni richiesta dei lettori.

Il blog continua a essere un sito statico. Ho semplicemente affiancato alla parte statica una funzionalità dinamica, circoscritta a una specifica esigenza.

## Ricordatevi, MAI fidarsi di un client

Nel precedente articolo ho avuto modo di esprimere questa mia convinzione.

Mi sembra un'ottima occasione per mostrarvi un'altra delle sue applicazioni.

La funzione che ho implementato per recuperare i commenti non consente al client di specificare arbitrariamente l'istanza Mastodon da interrogare o l'identificativo del post di cui recuperare le risposte.

Il client si limita a fornire l'identificativo dell'articolo del blog.

È responsabilità della funzione verificare che esista una conversazione associata a quell'articolo e determinare, sulla base delle informazioni presenti nel registro, quale istanza interrogare e quali informazioni richiedere.

Non mi interessa che il JavaScript del sito sia stato implementato correttamente e che non preveda la possibilità di effettuare richieste diverse da quelle previste.

Quel JavaScript viene eseguito sul computer del lettore, non sul mio.

Non posso quindi assumerne il comportamento come una precondizione per il corretto funzionamento della funzione.

Ma c'è anche un altro aspetto da considerare: le informazioni restituite dalle API di Mastodon sono dati provenienti da un sistema esterno, in parte generati da utenti sui quali non ho alcun controllo.

Ho quindi preferito non utilizzare direttamente l'HTML restituito da Mastodon per visualizzare i commenti, limitandomi a estrarne il contenuto testuale.

Non vengono visualizzati gli avatar, le immagini o gli altri contenuti multimediali eventualmente presenti nelle risposte.

Vengono invece mantenute, per quanto possibile, le relazioni tra i commenti e le relative risposte, così come gli eventuali avvisi relativi alla natura sensibile dei contenuti.

Per una fruizione più completa della conversazione è sempre disponibile il link al post originale.

## Una scelta anche per chi legge

Non tutti coloro che leggono un articolo sono necessariamente interessati a leggerne i commenti.

Non vedo quindi particolari motivi per effettuare delle richieste a un servizio esterno ogni volta che qualcuno apre una pagina del blog.

In fondo agli articoli per i quali esiste una conversazione su Mastodon troverete un pulsante che vi consentirà di caricare le risposte.

Fino a quando non deciderete di utilizzarlo, non verrà effettuata alcuna richiesta per recuperare i commenti.

Se avete disabilitato JavaScript nel vostro browser, o se per qualche motivo il servizio non dovesse essere disponibile, potrete comunque raggiungere la conversazione attraverso il relativo link.

È bene precisare che, data la natura federata di Mastodon, le risposte visualizzate sul blog potrebbero non rappresentare l'intera conversazione, ma solo la parte di essa conosciuta dall'istanza che sto interrogando e resa disponibile attraverso le sue API.

Anche per questo motivo non considero la sezione dei commenti del blog come una rappresentazione necessariamente esaustiva della conversazione.

## Un'altra dipendenza?

Nel primo articolo di questa serie ho scritto che la possibilità di abbandonare uno strumento dovrebbe essere uno dei criteri con cui lo si sceglie.

Qualcuno potrebbe quindi obiettare che, introducendo Mastodon e una funzione serverless ospitata su Netlify, io abbia introdotto nuove dipendenze rispetto all'architettura originale del blog.

Ed avrebbe perfettamente ragione.

Non è però tanto la presenza di dipendenze a preoccuparmi quanto le conseguenze che avrebbe la loro eventuale indisponibilità o la mia decisione di sostituirle.

Se Mastodon non fosse disponibile, potreste comunque leggere tutti gli articoli del blog.

Se la funzione serverless smettesse di funzionare, potreste comunque partecipare alle conversazioni direttamente su Mastodon.

Se decidessi di cambiare il servizio di hosting del blog, dovrei occuparmi di migrare quella funzione e riconfigurare il meccanismo di pubblicazione, ma non di migrare i commenti.

Se decidessi invece di abbandonare Mastodon, dovrei valutare come conservare o rendere accessibili le conversazioni già avvenute, che non risiedono nel repository del blog.

Non ho quindi eliminato tutte le dipendenze, né pretendo di avere il controllo su tutti i dati coinvolti.

Ho deliberatamente circoscritto le responsabilità dei diversi sistemi e accettato le relative implicazioni.

Mi sembra un compromesso ragionevole per consentirvi di commentare le mie farneticazioni.

A questo punto potrei anche aver esaurito l'argomento.

Se così non fosse, per fortuna, adesso avete un modo per farmelo notare.

Ci leggiamo su Mastodon.
