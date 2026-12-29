import { useEffect, useState } from "react";
import { Card } from "../components/Carousel";
import { favorites } from "../lib/db";
import { useUi } from "../store/ui";
import type { Media } from "../types";

export function Library() {
  const { detail, notify } = useUi();
  const [items, setItems] = useState<Media[]>([]);

  // Reload after closing a detail sheet, where favourites change.
  useEffect(() => {
    if (!detail) favorites().then(setItems).catch(notify);
  }, [detail, notify]);

  return (
    <div className="px-12 pt-24 pb-16">
      {items.length === 0 && <p className="text-white/60">La libreria è vuota. Aggiungi un titolo dalla sua scheda.</p>}
      <div className="flex flex-wrap gap-4">
        {items.map((m) => (
          <Card key={`${m.type}${m.id}`} item={m} />
        ))}
      </div>
    </div>
  );
}
