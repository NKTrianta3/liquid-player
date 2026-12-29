import { useEffect, useState } from "react";
import { image, person } from "../lib/media";
import { useUi } from "../store/ui";
import { Card } from "./Carousel";

export function PersonView({ id }: { id: number }) {
  const { openPerson, notify } = useUi();
  const [data, setData] = useState<Awaited<ReturnType<typeof person>> | null>(null);

  useEffect(() => {
    let alive = true;
    person(id)
      .then((p) => alive && setData(p))
      .catch(notify);
    return () => {
      alive = false;
    };
  }, [id, notify]);

  return (
    <div data-layer className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-8" onClick={() => openPerson(null)}>
      <div className="glass max-h-full w-full max-w-3xl overflow-y-auto rounded-3xl p-6" onClick={(e) => e.stopPropagation()}>
        <button className="float-right cursor-pointer p-2" aria-label="Chiudi" onClick={() => openPerson(null)}>
          ✕
        </button>
        {!data ? (
          <p>Caricamento…</p>
        ) : (
          <>
            <div className="flex gap-5">
              {data.photo && <img src={image(data.photo, "w185")} alt="" className="h-40 rounded-2xl object-cover" />}
              <div>
                <h2 className="text-2xl font-bold">{data.name}</h2>
                <p className="mt-2 line-clamp-6 text-sm text-white/75">{data.biography}</p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              {data.credits.map((m) => (
                <Card key={`${m.type}${m.id}`} item={m} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
