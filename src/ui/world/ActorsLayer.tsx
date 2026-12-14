// Слой акторов: React рисует только состав фигур, кадры анимации пишет движок напрямую в DOM.
import { memo } from 'react';
import type { ActorEngine, Actor } from './actors';
import { BoxBody, lookOf, PersonBody, VanBody } from './parts';

const ORDER: Record<Actor['kind'], number> = { van: 0, person: 1, box: 2 };

export const ActorsLayer = memo(function ActorsLayer({ engine, version, winter }: { engine: ActorEngine; version: number; winter: boolean }) {
  void version;
  const list = [...engine.actors].sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.y - b.y || a.id - b.id);
  return (
    <g className="actors" aria-hidden="true">
      {list.map((a) => (
        <g key={a.id} ref={a.ref} className={`actor actor-${a.kind}`} opacity={0}>
          {a.kind === 'person' ? <PersonBody look={lookOf(a.look, winter)} bag={a.bag} /> : a.kind === 'van' ? <VanBody /> : <BoxBody />}
        </g>
      ))}
    </g>
  );
});
