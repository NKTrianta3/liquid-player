//! The single video engine: libmpv rendering into the app window, behind the webview.
use crate::error::{AppError, Result};
use base64::Engine;
use libmpv2::Mpv;
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use serde::Serialize;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct PlayerState {
    mpv: Mutex<Option<Arc<Mpv>>>,
    /// Bumped by every load/stop so that an older load loop gives up.
    generation: AtomicU64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    position: f64,
    duration: f64,
    paused: bool,
    buffering: bool,
    ended: bool,
    volume: f64,
    sub_delay: f64,
}

#[derive(Serialize)]
pub struct Track {
    id: i64,
    kind: String,
    lang: Option<String>,
    title: Option<String>,
    codec: Option<String>,
    channels: Option<i64>,
    external: bool,
    selected: bool,
}

fn window_id(app: &AppHandle) -> Result<i64> {
    let window = app.get_webview_window("main").ok_or_else(|| AppError::Msg("finestra assente".into()))?;
    let handle = window.window_handle().map_err(|e| AppError::Msg(e.to_string()))?;
    match handle.as_raw() {
        RawWindowHandle::Win32(h) => Ok(h.hwnd.get() as i64),
        RawWindowHandle::Xlib(h) => Ok(h.window as i64),
        RawWindowHandle::Xcb(h) => Ok(i64::from(h.window.get())),
        _ => Err(AppError::Msg("piattaforma non supportata (serve Windows o X11)".into())),
    }
}

fn create(app: &AppHandle) -> Result<Arc<Mpv>> {
    let wid = window_id(app)?;
    #[cfg(unix)]
    // libmpv refuses to start unless numeric formatting uses the C locale.
    unsafe {
        extern "C" {
            fn setlocale(category: i32, locale: *const u8) -> *const u8;
        }
        setlocale(1 /* LC_NUMERIC on Linux */, c"C".as_ptr().cast());
    }
    let mpv = Arc::new(Mpv::with_initializer(|init| {
        init.set_property("wid", wid)?;
        init.set_property("vo", "gpu-next")?;
        init.set_property("hwdec", "auto-safe")?;
        init.set_property("target-colorspace-hint", "yes")?; // HDR passthrough where supported
        init.set_property("audio-channels", "auto-safe")?;
        init.set_property("keep-open", "yes")?;
        init.set_property("hr-seek", "yes")?;
        // Remote input: no user scripts, no external downloaders.
        init.set_property("load-scripts", "no")?;
        init.set_property("ytdl", "no")?;
        init.set_property("osc", "no")?;
        init.set_property("input-default-bindings", "no")?;
        Ok(())
    })?);

    let (app, weak) = (app.clone(), Arc::downgrade(&mpv));
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(250));
        let Some(mpv) = weak.upgrade() else { break };
        if mpv.get_property::<bool>("idle-active").unwrap_or(true) {
            continue;
        }
        let num = |n: &str| mpv.get_property::<f64>(n).unwrap_or(0.0);
        let flag = |n: &str| mpv.get_property::<bool>(n).unwrap_or(false);
        let snapshot = Snapshot {
            position: num("time-pos"),
            duration: num("duration"),
            paused: flag("pause"),
            buffering: flag("paused-for-cache") || flag("seeking"),
            ended: flag("eof-reached"),
            volume: num("volume"),
            sub_delay: num("sub-delay"),
        };
        // A closed window is not an error worth reporting.
        let _ = app.emit("player://state", snapshot);
    });
    Ok(mpv)
}

fn get(state: &PlayerState) -> Result<Arc<Mpv>> {
    state
        .mpv
        .lock()
        .map_err(|_| AppError::Msg("player bloccato".into()))?
        .clone()
        .ok_or_else(|| AppError::Msg("player non avviato".into()))
}

/// Tries each candidate in order and returns the index of the first that starts.
#[tauri::command]
pub async fn player_load(
    app: AppHandle,
    urls: Vec<String>,
    start: f64,
    alang: String,
    slang: String,
    timeout_secs: u64,
) -> Result<usize> {
    let state = app.state::<PlayerState>();
    let mpv = {
        let mut slot = state.mpv.lock().map_err(|_| AppError::Msg("player bloccato".into()))?;
        match slot.as_ref() {
            Some(m) => m.clone(),
            None => slot.insert(create(&app)?).clone(),
        }
    };
    let mine = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    mpv.set_property("alang", alang.as_str())?;
    mpv.set_property("slang", slang.as_str())?;
    mpv.set_property("sub-delay", 0.0)?;
    mpv.set_property("pause", false)?;

    for (index, url) in urls.iter().enumerate() {
        if !(url.starts_with("http://") || url.starts_with("https://")) {
            continue;
        }
        if state.generation.load(Ordering::SeqCst) != mine {
            break;
        }
        mpv.command("stop", &[])?;
        let from = if start > 1.0 { format!("{start:.3}") } else { "none".into() };
        mpv.set_property("start", from.as_str())?;
        mpv.command("loadfile", &[url, "replace"])?;

        let began = Instant::now();
        while began.elapsed() < Duration::from_secs(timeout_secs) {
            tokio::time::sleep(Duration::from_millis(200)).await;
            if state.generation.load(Ordering::SeqCst) != mine {
                return Err(AppError::Msg("annullato".into()));
            }
            if mpv.get_property::<f64>("time-pos").is_ok() && mpv.get_property::<f64>("duration").is_ok() {
                mpv.set_property("start", "none")?;
                return Ok(index);
            }
            // Back to idle after a grace period means the file failed to open.
            if began.elapsed() > Duration::from_secs(2) && mpv.get_property::<bool>("idle-active").unwrap_or(false) {
                break;
            }
        }
    }
    mpv.command("stop", &[])?;
    Err(AppError::Msg("nessuna sorgente si è avviata".into()))
}

#[tauri::command]
pub fn player_stop(state: tauri::State<'_, PlayerState>) -> Result<()> {
    state.generation.fetch_add(1, Ordering::SeqCst);
    if let Ok(mpv) = get(&state) {
        mpv.command("stop", &[])?;
    }
    Ok(())
}

#[tauri::command]
pub fn player_set(state: tauri::State<'_, PlayerState>, name: String, value: String) -> Result<()> {
    const ALLOWED: [&str; 9] = [
        "pause", "volume", "aid", "sid", "sub-delay", "sub-font-size", "sub-pos", "sub-back-color", "sub-border-style",
    ];
    if !ALLOWED.contains(&name.as_str()) {
        return Err(AppError::Msg("proprietà non consentita".into()));
    }
    get(&state)?.set_property(&name, value.as_str())?;
    Ok(())
}

#[tauri::command]
pub fn player_seek(state: tauri::State<'_, PlayerState>, seconds: f64, absolute: bool) -> Result<()> {
    let mode = if absolute { "absolute+exact" } else { "relative+exact" };
    get(&state)?.command("seek", &[&seconds.to_string(), mode])?;
    Ok(())
}

#[tauri::command]
pub fn player_tracks(state: tauri::State<'_, PlayerState>) -> Result<Vec<Track>> {
    let mpv = get(&state)?;
    let count = mpv.get_property::<i64>("track-list/count").unwrap_or(0);
    Ok((0..count)
        .filter_map(|i| {
            let key = |k: &str| format!("track-list/{i}/{k}");
            let text = |k: &str| mpv.get_property::<String>(&key(k)).ok();
            Some(Track {
                id: mpv.get_property(&key("id")).ok()?,
                kind: text("type")?,
                lang: text("lang"),
                title: text("title"),
                codec: text("codec"),
                channels: mpv.get_property(&key("demux-channel-count")).ok(),
                external: mpv.get_property(&key("external")).unwrap_or(false),
                selected: mpv.get_property(&key("selected")).unwrap_or(false),
            })
        })
        .collect())
}

#[tauri::command]
pub fn player_sub_add(state: tauri::State<'_, PlayerState>, path: String, lang: String) -> Result<()> {
    let p = std::path::Path::new(&path);
    let ext = p.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    if !matches!(ext.as_deref(), Some("srt" | "vtt" | "ass" | "ssa")) || !p.is_file() {
        return Err(AppError::Msg("usa un file .srt, .vtt o .ass".into()));
    }
    get(&state)?.command("sub-add", &[&path, "select", "Esterno", &lang])?;
    Ok(())
}

/// Current frame as a data URL, shown while the next stream opens.
#[tauri::command]
pub fn player_snapshot(app: AppHandle, state: tauri::State<'_, PlayerState>) -> Result<String> {
    let dir = app.path().app_cache_dir().map_err(|e| AppError::Msg(e.to_string()))?;
    std::fs::create_dir_all(&dir)?;
    let file = dir.join("frame.jpg");
    get(&state)?.command("screenshot-to-file", &[&file.to_string_lossy(), "video"])?;
    let bytes = std::fs::read(&file)?;
    Ok(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}
