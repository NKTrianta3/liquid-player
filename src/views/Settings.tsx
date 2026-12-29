import { useState, type ReactNode } from "react";
import { ipc } from "../lib/ipc";
import { useSettings } from "../store/settings";
import { useUi } from "../store/ui";
import { RESOLUTIONS, type Resolution } from "../types";

const LANGUAGES = [
  ["it", "Italiano"],
  ["en", "Inglese"],
  ["ja", "Giapponese"],
  ["es", "Spagnolo"],
  ["fr", "Francese"],
  ["de", "Tedesco"],
] as const;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-white/70">
      {label}
      {children}
    </label>
  );
}

export function Settings() {
  const s = useSettings();
  const notify = useUi((u) => u.notify);
  const [url, setUrl] = useState("");
  const save = (patch: Parameters<typeof s.update>[0]) => void s.update(patch).catch(notify);

  const addAddon = async () => {
    try {
      const name = await ipc.addonCheck(url);
      if (!s.addons.includes(url.trim())) save({ addons: [...s.addons, url.trim()] });
      setUrl("");
      notify(`Addon aggiunto: ${name}`);
    } catch (e) {
      notify(e);
    }
  };

  const keyField = (label: string, name: "tmdbKey" | "openSubtitlesKey" | "subdlKey") => (
    <Field label={label}>
      <input type="password" value={s[name]} onChange={(e) => save({ [name]: e.target.value })} />
    </Field>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-6 pt-24 pb-16">
      <section className="glass space-y-3 rounded-3xl p-6">
        {keyField("API key TMDB", "tmdbKey")}
        {keyField("API key OpenSubtitles (facoltativa)", "openSubtitlesKey")}
        {keyField("API key SubDL (facoltativa)", "subdlKey")}
      </section>

      <section className="glass space-y-3 rounded-3xl p-6">
        <Field label="URL manifest addon">
          <div className="flex gap-2">
            <input className="flex-1" placeholder="https://…/manifest.json" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className="btn btn-primary" onClick={() => void addAddon()}>
              Aggiungi
            </button>
          </div>
        </Field>
        <ul className="space-y-2">
          {s.addons.map((a) => (
            <li key={a} className="flex items-center justify-between gap-3 text-sm">
              {/* Only the host: the path may contain a debrid token. */}
              <span>{a.replace(/^\w+:\/\//, "").split("/")[0]}</span>
              <button className="cursor-pointer text-white/60" onClick={() => save({ addons: s.addons.filter((x) => x !== a) })}>
                Rimuovi
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="glass grid grid-cols-2 gap-3 rounded-3xl p-6">
        {(["audioLang", "subLang"] as const).map((name) => (
          <Field key={name} label={name === "audioLang" ? "Lingua audio" : "Lingua sottotitoli"}>
            <select value={s[name]} onChange={(e) => save({ [name]: e.target.value })}>
              {LANGUAGES.map(([code, text]) => (
                <option key={code} value={code}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
        ))}
        <Field label="Risoluzione preferita">
          <select value={s.resolution} onChange={(e) => save({ resolution: e.target.value as Resolution })}>
            {RESOLUTIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        <Field label="Sottotitoli automatici">
          <select value={s.subtitlesOn ? "1" : "0"} onChange={(e) => save({ subtitlesOn: e.target.value === "1" })}>
            <option value="0">Disattivati</option>
            <option value="1">Attivati</option>
          </select>
        </Field>
      </section>
    </div>
  );
}
