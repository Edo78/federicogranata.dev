# Annunci e commenti Mastodon

## Flusso

Il sito pubblica `/mastodon-posts.json`, un elenco dei soli articoli pubblicati,
con identificativo, URL canonico, data, revisione Git e hash del registro.
Solo i deploy Netlify con `CONTEXT=production` producono un manifest utilizzabile
dal bot. Il build non contatta Mastodon e non necessita di token.

Il workflow **Mastodon publication**, eseguito manualmente o circa ogni 15 minuti,
legge il manifest **dal dominio pubblico di produzione**, verifica che la sua
revisione appartenga alla cronologia di `main`, poi confronta gli articoli con
`src/_data/mastodon.json` su `main`. I tempi delle esecuzioni pianificate GitHub
non sono garantiti: gli annunci possono arrivare più tardi.

Alla **prima attivazione** tutti gli articoli già pubblicati vengono registrati
come `baseline`, senza annunciarli. Eseguire quindi la prima sincronizzazione
prima di pubblicare il primo articolo da annunciare. Non è previsto backfill
automatico dell'archivio. I nuovi articoli futuri attendono la propria data;
quelli archiviati non vengono annunciati.

Per ciascun nuovo articolo, l'automazione:

1. salva un'intenzione `pending` nel registro, prima di chiamare Mastodon;
2. pubblica titolo e link, con visibilità pubblica e lingua italiana;
3. salva ID e URL restituiti da Mastodon nello stato `posted`;
4. richiede un build Netlify di `main` per pubblicare il collegamento ai commenti.

Il registro è separato dagli articoli e ogni aggiornamento usa un controllo SHA
ottimistico dell'API GitHub, preservando i salvataggi CMS contemporanei. I commit
automatici hanno prefisso `content:`. Non servono branch aggiuntivi.

Il build hook è esplicito perché i commit effettuati con `GITHUB_TOKEN` non
innescano altri workflow GitHub. L'hash del registro nel manifest consente di
ritentare il rebuild nelle esecuzioni successive se il deploy non è ancora
aggiornato. Le preview non vengono mai usate per gli annunci.

## Configurazione

### Collegamenti verificati con il blog

Il `<head>` di ogni pagina contiene link HTML statici `rel="me"` sia verso
`https://mastodon.uno/@edo78` sia verso
`https://mastodon.uno/@edo_e_le_sue_farneticazioni`.
Il link personale visibile nel footer ha anch'esso `rel="me"`. Il profilo del bot
è configurato in `src/_data/fediverse.json`; non sostituisce l'autore del blog.

Dopo il deploy, aggiungere nei **metadati del profilo di entrambi gli account**
un campo, ad esempio `Blog`, con valore `https://blog.federicogranata.dev/`.
Salvare nuovamente ciascun profilo dopo che il sito aggiornato è online:
la verifica viene avviata dal salvataggio e può richiedere tempo. Se non parte,
rimuovere il campo, salvare, reinserirlo e salvare ancora.

Entrambi gli account possono verificare lo stesso sito: la spunta verifica il
collegamento al dominio, non attribuisce un'identità esclusiva a un solo account.
Per esplicitare anche il rapporto personale ↔ bot, si possono aggiungere nei
rispettivi metadati i link al profilo personale e a quello automatizzato.
La verifica del blog è comunque separata e va effettuata su entrambi i profili.

### Account Mastodon

1. Creare l'account dedicato e contrassegnarlo come account automatizzato/bot.
2. Verificare che le regole dell'istanza consentano questo utilizzo.
3. Nelle preferenze sviluppatore, creare un'applicazione e generare un token con
   gli scope **`read:accounts` e `write:statuses`**. Il primo verifica l'identità
   dell'account; il secondo pubblica gli annunci. La riconciliazione legge i soli
   post pubblici dell'account.
4. Non inserire il token nel CMS, nel repository o nel JavaScript del sito.

### Netlify

Creare un build hook nelle impostazioni di deploy del sito, associato al branch
`main`. L'automazione forza comunque `trigger_branch=main` nella richiesta.
Conservare l'URL completo come secret: può avviare build.

La funzione `mastodon-comments` viene distribuita insieme al sito. Non richiede
token Mastodon nelle variabili Netlify: legge solo conversazioni pubbliche.

### GitHub — Settings → Secrets and variables → Actions

**Repository variables:**

| Nome | Valore |
| --- | --- |
| `MASTODON_INSTANCE` | Origine HTTPS dell'istanza, ad esempio `https://mastodon.example` |
| `MASTODON_USERNAME` | Nome locale dell'account, senza `@` e senza dominio |
| `MASTODON_ENABLED` | `true` per attivare; assente o `false` per sospendere |

**Repository secrets:**

| Nome | Valore |
| --- | --- |
| `MASTODON_TOKEN` | Token dell'applicazione dell'account bot |
| `MASTODON_NETLIFY_BUILD_HOOK` | URL del build hook Netlify per questo sito |

`GITHUB_TOKEN` è fornito da Actions. Il workflow richiede `contents: write` per
aggiornare il solo registro. Le protezioni di `main` devono consentire queste
scritture automatiche, come devono consentire i salvataggi diretti del CMS.
La funzionalità resta disattivata finché `MASTODON_ENABLED` non è `true`.

## Commenti

Solo gli articoli con una registrazione `posted` mostrano la sezione
**Continuiamo su Mastodon**. Il collegamento al thread funziona senza JavaScript.
Il pulsante **Carica le risposte** interroga una funzione sul dominio del blog;
non ci sono richieste a Mastodon durante il caricamento iniziale della pagina.

La funzione accetta soltanto identificativi presenti nel registro incluso nel
deploy, recupera il contesto pubblico senza token e conserva in cache le risposte
per alcuni minuti. Non permette di interrogare host o status arbitrari.
Il browser mostra autori, testo, data e link originale; non include HTML remoto,
avatar o media. Le risposte con avviso contenuti vengono inizialmente chiuse.
Il renderer mantiene la struttura delle risposte, limita l'annidamento grafico
e recupera in forma piatta eventuali risposte con genitori non disponibili.
La CSP del sito rimane invariata.

Il contesto pubblico Mastodon ha limiti di quantità e profondità e può essere
incompleto per effetto della federazione. Il link originale resta sempre
disponibile, anche in caso di errori, thread cancellato o istanza non raggiungibile.
Le cancellazioni/modifiche dei commenti sono visibili dopo la scadenza della cache.

## Identità degli articoli e manutenzione

L'identificativo predefinito è il nome del file senza `.md` (`page.fileSlug`):
cambiare titolo o categoria non crea un secondo annuncio. Se si rinomina il file,
aggiungere al frontmatter `fediverseId: nome-originale` **prima** della rinomina.
Gli ID devono essere univoci. Il campo è tecnico e non viene generato dal bot.
Per annunciare nuovamente un articolo serve una scelta esplicita: gli aggiornamenti
non pubblicano nuovi post e non modificano il post Mastodon originale.

Se l'esecuzione si interrompe dopo la pubblicazione, lo stato `pending` permette
di ritrovare l'annuncio nella timeline pubblica del bot tramite il link esatto.
I retry recenti riutilizzano la medesima `Idempotency-Key`. Mastodon conserva
queste chiavi fino a un'ora; il codice usa una finestra prudenziale di 50 minuti.
Per un tentativo più vecchio non ritrovato, il workflow si ferma senza ripubblicare:

- se il post esiste, completare la voce del registro con `state: posted`,
  `statusId`, `statusUrl`, `articleUrl` e `publishedAt`;
- se si è verificato che il post non esiste, rimuovere la sola voce `pending`
  per autorizzare un nuovo tentativo;
- rieseguire il workflow e verificare il deploy successivo.

Non eliminare il registro e non azzerare `initializedAt` durante il normale uso.
Il cambio di account/istanza richiede una migrazione esplicita: l'automazione
si ferma se l'account configurato non coincide con quello del registro.

## Verifiche

`npm run check` esegue test di baseline, idempotenza, interruzioni, riconciliazione,
filtri di pubblicazione, validazione del manifest e proxy commenti, oltre ai
controlli esistenti di build/output. I test usano API simulate e non pubblicano
post. Il collaudo reale richiede account, secret, merge e deploy di produzione.
