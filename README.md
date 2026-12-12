# StreamApp — App nativa per LG webOS TV

Applicazione nativa per Smart TV LG (webOS) progettata per l'uso da salotto con telecomando tradizionale o Magic Remote, composta da un'interfaccia TV `1920×1080` e da un servizio Node.js integrato sullo stesso pacchetto `.ipk`.

---

## Avvertenza e Disclaimer

> **Solo a scopo informativo e didattico.**
>
> Questo progetto è stato realizzato esclusivamente a fini di studio, sperimentazione tecnica e sviluppo su piattaforma **LG webOS** (Web App + JS Service su Luna Bus + streaming HLS).
>
> - L'applicazione **non ospita, non archivia, non trasmette e non distribuisce** alcun file video o contenuto multimediale.
> - Il codice è fornito _"così com'è"_ (_as-is_), senza garanzie di alcun tipo.
> - **L'autore non si assume alcuna responsabilità** per l'utilizzo improprio del software, per eventuali violazioni di termini di servizio o per l'accesso a siti o domini di terze parti. Ogni responsabilità sull'uso dell'applicazione e sulla conformità alle leggi vigenti nel proprio Paese ricade interamente sull'utente finale.

---

## Cos'è e per cosa funziona

**StreamApp** (`com.streamapp.webos`) è una web app LG webOS con backend Node.js locale che consente di navigare un catalogo di film e serie TV direttamente dallo schermo della TV senza browser esterni, popup o pubblicità lato client.

### Funzionalità principali

- **Interfaccia TV `1920×1080` stile Netflix**:
  - **Home**, **Serie TV** e **Film** con banner in evidenza (Hero Billboard) e caroselli orizzontali con miniature 16:9 che si espandono su focus/hover mostrando valutazione, anno/stagioni, qualità e generi.
  - **Filtro Generi** nelle sezioni Serie TV e Film (pannello a 3 colonne navigabile da telecomando).
  - **Ricerca** rapida accessibile dalla lente in alto a destra.
  - **Scheda dettaglio** con trama, metadati, selezione **Stagioni** ed **Episodi**.
- **Player video HLS nativo in-app**:
  - Riproduzione basata su `hls.js` (con fallback `<video>` nativo) per gestire flussi HLS con tracce audio/video separate e sottotitoli.
  - OSD auto-nascosto con avanzamento, salto `-10s` / `+10s`, selettore traccia **Audio** e **Sottotitoli**, e timeout di sicurezza (`15s`) in caso di stream bloccato.
- **Gestione telecomando LG completa**:
  - Frecce direzionali (con debounce anti-ripetizione), `OK/Enter`, `Back`, tasti multimediali (`Play`, `Pausa`, `Stop`, `Riavvolgi`, `Avanti veloce`) e pieno supporto al puntatore del **Magic Remote**.
- **Aggiornamento dominio e manutenzione in-app**:
  - Verifica automatica all'avvio del dominio attivo tramite pagina sorgente configurata, con fallback sull'ultimo dominio salvato in `localStorage`.
  - Schermata **Impostazioni** (icona ingranaggio) per modificare manualmente il dominio, testare la connessione (`health`), forzare la ricerca automatica e consultare i log recenti del servizio TV.
  - **Promemoria Developer Mode**: popup automatico ogni 30 giorni (`720h`) per ricordare il rinnovo del timer di 999 ore nell'app Developer Mode di LG.

---

## Come funziona (Architettura)

L'applicazione gira interamente sulla TV grazie a due componenti impacchettati insieme in un unico `.ipk`:

```text
StreamApp/
├── README.md
└── streamapp-webos/
    ├── package.json              # Script npm (dev, build, deploy)
    ├── dev-server.js             # Server locale PC per anteprima rapida su localhost:8080
    ├── app/                      # Frontend Web App (1920x1080)
    │   ├── appinfo.json          # Metadati app webOS (com.streamapp.webos)
    │   ├── index.html            # Struttura viste e player
    │   ├── styles.css            # Tema darkroom e animazioni focus
    │   ├── app.js                # Logica UI, D-pad, player HLS e chiamate Luna/locali
    │   ├── icon.png              # Icona 80x80
    │   ├── largeIcon.png         # Icona 130x130
    │   └── lib/
    │       ├── webOSTV.js        # SDK ufficiale LG webOS
    │       └── hls.min.js        # Libreria HLS.js locale
    └── service/                  # webOS JS Service (Node.js su Luna Bus)
        ├── .env.example          # Template configurazione domini (copia in .env)
        ├── package.json          # Manifest servizio (com.streamapp.webos.service)
        ├── services.json         # Definizione servizio su Luna Bus
        ├── index.js              # Endpoint Luna (getHome, getSection, browseGenre, search, getTitle, getPreview, resolveStream, resolveDomain, health, getLogs)
        └── adapters/
            └── streamingconnector.js  # Adattatore HTTP/HTML per lettura catalogo ed estrazione playlist .m3u8
```

### Flusso delle richieste

1. **Sulla TV LG (`PalmServiceBridge` presente):** il frontend in `app/app.js` invia richieste via `webOS.service.request('luna://com.streamapp.webos.service', ...)` al servizio Node.js integrato sulla TV, che esegue le chiamate HTTP/HTTPS aggirando i limiti CORS del browser e restituisce JSON pulito alla UI.
2. **In anteprima sul PC (`dev-server.js`):** quando `app.js` gira su un normale browser desktop, devia automaticamente le stesse chiamate verso `/__luna/<metodo>` sul server locale Node.js e scala proporzionalmente il canvas `1920×1080` alla finestra del browser.

---

## Prerequisiti e prima configurazione TV

1. **Node.js** installato sul PC (es. v20+ / v22).
2. **CLI ufficiale LG webOS** installata globalmente:
   ```powershell
   npm install -g @webos-tools/cli
   ```
3. **Sulla TV LG** (stessa rete Wi-Fi/LAN del PC):
   - Installa **Developer Mode** dall'LG Content Store e accedi con un account LG Developer.
   - Attiva **Dev Mode Status** e **Key Server**.
4. **Registra la TV e scarica la chiave SSH sul PC** (da fare una sola volta):
   ```powershell
   ares-setup-device --add lgtv -i "host=<IP_DELLA_TV>" -i "port=9922" -i "username=prisoner"
   ares-novacom --device lgtv --getkey --passphrase <PASSPHRASE_TV>
   ```

---

## Sviluppo sul PC e Deploy sulla TV

Posizionati nella cartella del progetto webOS:

```powershell
cd streamapp-webos
```

### Configurazione `.env` (prima esecuzione)

Copia il file di esempio e imposta il tuo dominio target in `service/.env` (file escluso da Git tramite `.gitignore`):

```powershell
copy service\.env.example service\.env
```

Compila `STREAM_BASE_URL` (e opzionalmente `DOMAIN_SOURCE_URL` per il controllo automatico all'avvio).

### Anteprima veloce sul PC

```powershell
npm run dev
```

Apri `http://localhost:8080` nel browser:

- **Frecce**: sposta il focus tra le schede e i menu
- **Invio**: conferma (`OK`)
- **Esc**: `Back`
- **Spazio**: Play / Pausa nel player

### Compilazione e deploy manuale sulla TV (step by step)

1. **Impacchetta App + Servizio in `.ipk`:**
   ```powershell
   ares-package ./app ./service -o .
   ```
2. **Installa (o aggiorna) sulla TV:**
   ```powershell
   ares-install -d lgtv com.streamapp.webos_1.1.0_all.ipk
   ```
3. **Avvia l'app sullo schermo della TV:**
   ```powershell
   ares-launch -d lgtv com.streamapp.webos
   ```

### Scorciatoia completa

Per compilare, installare e avviare sulla TV con un solo comando:

```powershell
npm run deploy
```

### Comandi utili di gestione

- **Verifica app installate:** `ares-install -d lgtv --list`
- **Chiudi app sulla TV:** `ares-launch -d lgtv -c com.streamapp.webos`
- **Disinstalla app dalla TV:** `ares-install -d lgtv -r com.streamapp.webos`
- **Apri inspector/console di debug:** `ares-inspect -d lgtv -a com.streamapp.webos`

---

## Note operative (Developer Mode)

LG webOS disattiva automaticamente Developer Mode (e rimuove le app installate localmente) allo scadere del timer di **999 ore** (~41 giorni). È sufficiente aprire periodicamente l'app **Developer Mode** sulla TV e premere **Extend** per azzerare nuovamente il contatore.
