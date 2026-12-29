fn main() {
    // Windows: MPV_DIR points to the folder holding mpv.lib.
    println!("cargo:rerun-if-env-changed=MPV_DIR");
    if let Ok(dir) = std::env::var("MPV_DIR") {
        println!("cargo:rustc-link-search=native={dir}");
    }
    tauri_build::build()
}
