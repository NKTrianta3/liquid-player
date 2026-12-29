import { image } from "../lib/media";
import { useUi } from "../store/ui";
import type { Media } from "../types";

export interface CardItem extends Media {
  /** 0..1, shows a thin progress bar. */
  progress?: number;
}

export function Card({ item, wide = false }: { item: CardItem; wide?: boolean }) {
  const open = useUi((s) => s.open);
  const src = wide ? image(item.backdrop, "w780") : image(item.poster, "w342");
  return (
    <button
      className={`card relative overflow-hidden rounded-2xl bg-white/5 text-left ${wide ? "aspect-video w-72" : "aspect-[2/3] w-40"}`}
      onClick={() => open(item)}
      title={item.title}
    >
      {src ? (
        <img src={src} alt={item.title} loading="lazy" className="size-full object-cover" />
      ) : (
        <span className="grid size-full place-items-center p-3 text-center text-sm">{item.title}</span>
      )}
      {item.progress !== undefined && (
        <span className="glass absolute inset-x-3 bottom-3 block h-1.5 overflow-hidden rounded-full">
          <span className="block h-full bg-white" style={{ width: `${Math.min(1, item.progress) * 100}%` }} />
        </span>
      )}
    </button>
  );
}

export function Carousel({ title, items, wide }: { title: string; items: CardItem[]; wide?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="mt-6">
      <h2 className="px-12 text-lg font-semibold">{title}</h2>
      <div className="row">
        {items.map((m) => (
          <Card key={`${m.type}${m.id}`} item={m} wide={wide} />
        ))}
      </div>
    </section>
  );
}
