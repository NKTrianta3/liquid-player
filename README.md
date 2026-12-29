# Liquid Player

App desktop (Tauri v2, React 19, libmpv). Target: **Windows 10/11**. Gli addon li configuri tu: usali solo per contenuti che hai il diritto di guardare.

## Windows

Servono: Node 20+, [Rust](https://rustup.rs) (toolchain MSVC), "Desktop development with C++" (Visual Studio Build Tools), WebView2 (già presente su Windows aggiornati).

1. Scarica un archivio `mpv-dev-x86_64-*.7z` dalle build Windows linkate su https://mpv.io/installation/ ed estrailo in `C:\mpv-dev`.
2. Crea `mpv.lib` dal terminale "x64 Native Tools Command Prompt for VS":

```bat
cd C:\mpv-dev
echo EXPORTS> mpv.def
for /f "tokens=4" %f in ('dumpbin /exports libmpv-2.dll ^| findstr /r "\<mpv_"') do @echo %f>> mpv.def
lib /def:mpv.def /machine:x64 /out:mpv.lib
```

3. Compila (PowerShell, nella cartella del progetto):

```powershell
npm install
$env:MPV_DIR = "C:\mpv-dev"
npm run tauri build -- --no-bundle
copy C:\mpv-dev\libmpv-2.dll src-tauri\target\release\
.\src-tauri\target\release\liquid-player.exe
```

In sviluppo: `npm run tauri dev` (con `libmpv-2.dll` copiata in `src-tauri\target\debug\`).

## Linux (solo per sviluppo, sessione X11)

```bash
sudo apt install libmpv-dev libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev build-essential
npm install && npm run tauri dev
```

La sovrapposizione dei controlli sul video non è garantita. Wayland e macOS non sono supportati.

## Configurazione

- **TMDB** (obbligatoria): crea una chiave su https://www.themoviedb.org/settings/api e incollala in Impostazioni.
- **Addon**: incolla l'URL che termina in `/manifest.json`.
- **OpenSubtitles / SubDL** (facoltative): chiavi API dai rispettivi siti.

Le chiavi sono salvate in chiaro nel database SQLite locale.

## Test

```bash
npm run build
cd src-tauri && cargo test
```

## Limiti noti

- Si riproducono solo stream con URL http(s) diretto (es. addon con Debrid). Non c'è un motore torrent.
- Il player video sta dietro la pagina web: la sfocatura "glass" non può sfocare i fotogrammi video.
- Dolby Vision e HDR dipendono da versione di mpv, GPU e schermo. L'audio multicanale viene decodificato da mpv; il passthrough bitstream non è configurato.
- Il filtro sul frame rate dei sottotitoli non è attivo (l'app non passa ancora gli fps del video).
- Il pulsante Trailer non è incluso, per non introdurre un secondo player.
