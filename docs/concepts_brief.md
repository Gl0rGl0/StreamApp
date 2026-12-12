# StreamApp — Appliance TV su Raspberry Pi Zero 2 W

* **Author:** Giorg
* **Date:** 2026-12-08

## Overview

Un'appliance di streaming collegata via HDMI a una LG Smart TV (webOS) e basata su Raspberry Pi Zero 2 W (512 MB RAM) con **LibreELEC (Kodi) e addon Python dedicato**. Il dispositivo si avvia direttamente in un'interfaccia TV navigabile solo con il telecomando LG tramite HDMI-CEC (Simplink), pensata per un utente primario non tecnico (la madre dell'autore).

Per la prima versione (MVP v1), il sistema gestisce un singolo sito di streaming (anime e live). Invece di eseguire un browser completo (impossibile in 512 MB di RAM con video HD), un addon Python leggero per Kodi legge catalogo, ricerca ed episodi ed estrae il flusso video diretto verso il player nativo di Kodi con accelerazione hardware. Questo elimina popunder e script pubblicitari lato client senza dover mantenere un adblocker completo, riutilizzando OS read-only, HDMI-CEC e controllo remoto web/app già pronti in LibreELEC/Kodi. Una pagina o impostazione accessibile via Wi-Fi dal telefono in rete locale consente di aggiornare manualmente il dominio del sito quando scade, inviare ricerche da tastiera e consultare stato e log.

## Analysis

### 1. YAGNI e Build vs. Reuse (LibreELEC/Kodi vs. UI Custom + `mpv`)
* **Scelta architetturale centrale:** Costruire una UI TV da zero significa reimplementare navigazione a focus, cache delle locandine, OSD video (barra di avanzamento, pausa, sottotitoli, tracce audio), gestione eventi HDMI-CEC e ripristino da crash entro 512 MB di RAM.
* **Opzione LibreELEC + addon Kodi:** LibreELEC (Linux minimale in sola lettura + Kodi) supporta già il Pi Zero 2 W, decodifica hardware H.264, HDMI-CEC LG Simplink collaudato, telecomandi web/telefono integrati (Chorus2, Kore/Yatse) e un'API Python (`xbmcplugin`) dove un adattatore per un singolo sito con URL configurabile richiede circa 150–300 righe di Python. Lo svantaggio è che la UI standard di Kodi espone menu e impostazioni in cui un utente non tecnico può perdersi (va bloccata con la modalità kiosk di Estuary nascondendo le sezioni inutili) e l'avvio degli addon Python su Pi Zero 2 W introduce attese di 2–4 secondi per caricamento menu.
* **Opzione UI custom minimale + `mpv` IPC:** Una UI leggera (es. SDL2/DRM o renderer minimale senza browser) accoppiata a `mpv` è più reattiva e semplice per l'utente finale, ma richiede di scrivere e mantenere l'intero stack di player, bridge CEC e gestione errori.
* **Alternativa hardware di riferimento:** Una chiavetta Android TV / Google TV da 25–35 € (2 GB RAM, decodifica hardware H.265/VP9/AV1, telecomando dedicato) risolve il problema con meno manutenzione; usare il Pi Zero 2 W ha senso soprattutto per riutilizzare hardware già posseduto e mantenere un flusso a telecomando unico LG.
* **Tagli YAGNI per la v1:** Nessun framework generico di discovery plugin (basta un'interfaccia `SiteAdapter` con una sola implementazione) e nessun controllo playback complesso sul telefono se HDMI-CEC copre già Play/Pausa/Avanzamento (sul telefono bastano cambio dominio, invio ricerca e un tasto Stop/Home di emergenza).

### 2. Vincoli Hardware del Raspberry Pi Zero 2 W
* **Tetto di 512 MB di RAM (condivisa tra CPU e GPU VideoCore IV):** I buffer video (CMA/GPU split) assorbono 64–128 MB, lasciando ~380–440 MB per OS, UI, scraper e player. Un OS a 32 bit (Pi OS Lite 32-bit o LibreELEC arm) consuma il 20–30% in meno di RAM rispetto al 64 bit.
* **Niente swap su microSD:** Lo swap su scheda SD provoca blocchi di diversi secondi e usura rapida della flash; servono `zram` (es. 256 MB compressi) e limiti `MemoryMax` / `earlyoom`. Le locandine remote vanno ridimensionate (es. 200x300 JPEG) e limitate in una cache LRU su disco.
* **Limiti di decodifica video (critici per anime e live):** La GPU VideoCore IV decodifica in hardware solo **H.264 (AVC) a 8 bit fino a 1080p30** (1080p60 al limite) tramite V4L2 M2M (`bcm2835-codec`). Non c'è decodifica hardware per H.265 (HEVC), VP9, AV1 o H.264 a 10 bit (Hi10P, diffuso nei fansub anime): in software su Cortex-A53 @ 1 GHz il 1080p perde fotogrammi e va in throttling termico. Anche sottotitoli complessi ASS/SSA possono saturare la CPU. Il flusso verificato sul sito target è un **HLS demuxed (flussi video e audio separati) in segmenti MPEG-TS (`.ts`) a 720p**, formato compatibile con la decodifica hardware del Pi Zero 2 W (resta da fare un controllo rapido su un singolo `.ts` in fase di implementazione per confermare H.264 8-bit).
* **Comportamento di LG Simplink (HDMI-CEC):** Solo i tasti fisici del telecomando passano via CEC (il puntatore/air-mouse del Magic Remote non viene inoltrato). Il tasto `Exit` su alcune versioni webOS toglie il focus CEC o cambia sorgente HDMI: conviene basarsi su D-pad, `OK`, `Back` e tasti Play/Pausa fisici. Con UI custom serve un bridge da `/dev/cec0` (`libcec`) che gestisca anche il reset del bus CEC quando la TV viene spenta e riaccesa.
* **Alimentazione, Wi-Fi e durata SD:** Non alimentare il Pi dalla porta USB della TV (spesso limitata a 500 mA, causa cali di tensione sotto carico Wi-Fi/video e si spegne di colpo corrompendo la SD): serve un alimentatore dedicato da 5V/2.5A. Il Pi Zero 2 W ha solo Wi-Fi 2.4 GHz 802.11n con antenna su PCB: dietro il telaio metallico della TV il segnale si attenua molto, quindi va posizionato con visibilità o tramite breve prolunga HDMI. Conviene usare root filesystem in sola lettura (`overlayfs` o LibreELEC) + `log2ram`, scrivendo su disco solo il file di configurazione con l'URL del sito.

### 3. UX per Utente Non Tecnico
* **Flusso quotidiano senza telefono:** Accendere la TV e selezionare la porta HDMI deve mostrare subito una schermata pronta all'uso. Tutta la visione ordinaria deve funzionare con D-pad, `OK`, `Back` e Play/Pausa del telecomando LG.
* **Attrito della ricerca giornaliera:** Scrivere su tastiera a schermo con il telecomando TV è lento e soggetto a errori. Anche se la watchlist completa è rimandata, una riga automatica **"Visti di recente / Continua a guardare"** (ultime 5–10 serie e ultimo episodio) riduce drasticamente la necessità di cercare la stessa serie ogni sera.
* **Stati di errore leggibili:** Se il dominio scade, cade il Wi-Fi o lo stream fallisce, l'app non deve bloccarsi su uno spinner infinito né mostrare errori tecnici Python/HTTP. Deve mostrare un messaggio chiaro in italiano (es. *"Sito non raggiungibile — aggiorna l'indirizzo dal telefono"*), un pulsante **Riprova** e l'indirizzo IP locale (o codice QR) della pagina di amministrazione.
* **Sicurezza della navigazione:** Serve debounce sulla pressione prolungata dei tasti direzionali (evita code di decine di spostamenti su hardware lento). `Back` durante il video deve fermare la riproduzione e tornare agli episodi; `Back` dalla schermata principale non deve mai chiudere l'app verso la console Linux. Testo grande, alto contrasto e focus ben visibile.

### 4. Fragilità dello Scraping e Pubblicità
* **Estrazione flussi, HLS demuxed e header HTTP:** Il sito target serve flussi **HLS demuxed (tracce video e audio separate in `.ts` a 720p)** con parametri firmati a scadenza (`token` ed `expires`). In Kodi la riproduzione della playlist master `.m3u8` deve passare attraverso **`inputstream.adaptive`** (per muxare le tracce video e audio separate e impostare `stream_headers` come `Referer` e `User-Agent`). La risoluzione di `token`/`expires` va fatta al momento della riproduzione (mai cache lunga degli URL diretti).
* **Protezione anti-DevTools osservata sul sito target:** Il sito target blocca attivamente l'apertura della console di debug del browser. Questo comportamento è spesso associato a player embedded con JS offuscato o controlli dinamici su token/header, rendendo indispensabile la verifica preventiva del flusso reale e dei relativi header prima di progettare il parser.
* **Pubblicità intra-stream (CSAI vs. SSAI):** Bypassare il browser elimina automaticamente popunder e overlay lato client. Tuttavia, se il sito usa **SSAI** (pubblicità inserite lato server dentro i segmenti del manifesto `.m3u8`), il player nativo le riprodurrà comunque a meno che l'adattatore non filtri i segmenti pubblicitari dal manifesto HLS.
* **Rischio escalation anti-bot:** Se il sito target attivasse in futuro challenge JS o CAPTCHA Cloudflare Turnstile, uno scraper HTTP leggero smetterebbe di funzionare e strumenti basati su browser headless (Chromium/FlareSolverr) non entrano nei 512 MB di RAM del Pi. Questo è un limite noto della piattaforma.
* **Contratto isolato dell'adattatore:** Tutta la logica specifica del sito va isolata dietro un'interfaccia stretta (`list_catalog(page)`, `search(query)`, `get_episodes(item_id)`, `resolve_stream(episode_id) -> {url, headers, subtitles}`), leggendo `base_url` da configurazione modificabile a runtime via web remote.

### 5. Operatività e Debug
* **Affidabilità kiosk al boot:** Avvio gestito tramite `systemd` con `Restart=always`, boot non bloccante se il Wi-Fi tarda a connettersi (la UI si avvia e mostra stato di riconnessione), e screen blanking/DPMS disabilitati.
* **Watchdog di riproduzione:** Se `mpv` si blocca all'apertura dello stream (timeout 15s) o esce con errore, il processo va terminato in modo pulito restituendo il focus alla UI TV invece di lasciare uno schermo nero.
* **Scoperta in LAN e debug da divano:** Riconnessione automatica Wi-Fi su caduta link; mDNS (`http://streambox.local`) affiancato dalla visualizzazione dell'IP LAN reale in un angolo della schermata di stato/errore (mDNS non sempre funziona su tutti i telefoni Android/router). Accesso SSH con chiave configurato per interventi rapidi e endpoint leggeri `/health` e `/logs` (ultime ~200 righe) visibili dalla web UI sul telefono per distinguere subito tra dominio scaduto, blocco 403/Cloudflare o selettore HTML cambiato.

## Goals vs. Non-Goals

* **In-Scope Goals (v1 MVP):**
  * Avvio automatico del Pi Zero 2 W direttamente in una UI TV controllabile con telecomando LG (HDMI-CEC), senza esposizione a terminale o desktop.
  * Un singolo adattatore sito funzionante con: navigazione catalogo/home, ricerca, selezione episodio e riproduzione video con accelerazione hardware (senza popunder né annunci web).
  * Pagina web locale per telefono (via Wi-Fi) per aggiornare il `base_url` del sito, inviare testi di ricerca alla TV e leggere stato/log di sistema.
  * Schermate di errore chiare in italiano (dominio non raggiungibile, stream fallito, rete assente) con rientro automatico alla UI se il player fallisce.
  * Funzionamento stabile entro 512 MB di RAM (`zram`, cache locandine limitata, supervisione `systemd`).
* **Out-of-Scope Non-Goals (v1 MVP):**
  * Interfaccia multi-sito (si mantiene solo il contratto `SiteAdapter` pulito per aggiunte future).
  * Watchlist completa, preferiti o sincronizzazione con account esterni del sito.
  * Scraping automatico da canale Telegram per il cambio dominio.
  * Aggiramento di Cloudflare Turnstile/CAPTCHA o flussi protetti da DRM (Widevine).
  * Accesso remoto fuori dalla rete locale domestica.

## Key Decisions & Staging for Next Steps

Stato delle decisioni prima di passare alla progettazione dettagliata (`/egm-draft`):

1. **Stack di base (Deciso):** LibreELEC + addon Python Kodi. Massimizza il riutilizzo di codice esistente (OS in sola lettura, HDMI-CEC LG Simplink, decodifica hardware H.264, interfaccia web/remota), limitando il codice custom all'adattatore del sito e alla gestione dell'URL base configurabile.
2. **Verifica tecnica sul sito target (Parzialmente risolta — formato confermato):** Confermato **HLS demuxed a 720p in `.ts`** con `token` ed `expires` firmati, che richiede `inputstream.adaptive` in Kodi e risoluzione just-in-time della playlist master `.m3u8`. Resta da verificare durante `/egm-draft` solo il meccanismo esatto di estrazione di `token`/`expires` (e relativi header) dalla pagina o dall'iframe dell'episodio.
3. **Ricerca e ripresa visione in v1 (Deciso):** Esclusa la riga automatica "Visti di recente" dalla v1; per la demo bastano navigazione catalogo, ricerca ed episodi.
4. **Alimentazione e integrità SD:** Confermare uso di alimentatore a muro dedicato 5V/2.5A (il filesystem read-only è già coperto da LibreELEC).
5. **Sicurezza e discovery della pagina telefono:** Accesso libero sulla LAN domestica vs semplice PIN per l'interfaccia web Kodi/addon; mDNS (`streambox.local` / `libreelec.local`) + IP LAN mostrato a schermo.
