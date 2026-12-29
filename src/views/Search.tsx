import { useEffect, useState } from "react";
import { Card } from "../components/Carousel";
import { search } from "../lib/media";
import { useUi } from "../store/ui";
import type { Media } from "../types";

export function Search() {
  const notify = useUi((s) => s.notify);
  const [text, setText] = useState("");
  const [results, setResults] = useState<Media[]>([]);

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      if (text.trim().length < 2) return setResults([]);
      search(text.trim())
        .then((r) => alive && setResults(r))
        .catch(notify);
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [text, notify]);

  return (
    <div className="px-12 pt-24 pb-16">
      <input autoFocus className="glass w-full max-w-xl text-lg" placeholder="Film o serie TV" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-8 flex flex-wrap gap-4">
        {results.map((m) => (
          <Card key={`${m.type}${m.id}`} item={m} />
        ))}
      </div>
    </div>
  );
}
