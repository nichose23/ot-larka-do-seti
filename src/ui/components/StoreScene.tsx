import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, FORMATS, PRODUCT_MAP } from '../../engine/catalog';
import { serviceCapacity } from '../../engine/game';
import type { GameState, Store, VisualEvent } from '../../engine/types';
import { fmtMoney } from '../../engine/util';
import { game } from '../../state/gameStore';

interface Actor {
  id: number;
  kind: 'walker' | 'floater' | 'bubble' | 'truck';
  emoji?: string;
  bag?: boolean;
  from?: number;
  to?: number;
  dur?: number;
  x?: number;
  y?: number;
  text?: string;
  cls?: string;
}

const PEOPLE = ['🧑', '👩', '👨', '👵', '🧔', '👱‍♀️', '🧑‍🎓', '👨‍🦱', '👩‍🦰', '🧒', '👴', '🧑‍💼'];
const DOOR = 50;

function skyColors(minute: number): [string, string] {
  const h = minute / 60;
  if (h < 9) return ['#f9c784', '#6c8fd6'];
  if (h < 16) return ['#9fd8ff', '#4f8be8'];
  if (h < 19) return ['#ffb38a', '#7b6fd6'];
  if (h < 20.5) return ['#ff8a5c', '#4b3d8f'];
  return ['#3a3f86', '#12153a'];
}

export function StoreScene({ s, store }: { s: GameState; store: Store }) {
  const [actors, setActors] = useState<Actor[]>([]);
  const seq = useRef(0);
  const lastTruck = useRef(0);

  useEffect(() => {
    setActors([]);
    return game.onVisual((events: VisualEvent[]) => {
      const mine = events.filter((e) => e.storeId === store.id);
      if (!mine.length) return;
      const add: Actor[] = [];
      let walkers = 0;
      let floaters = 0;
      for (const e of mine) {
        const id = ++seq.current;
        const person = PEOPLE[id % PEOPLE.length]!;
        if (e.type === 'customer' && walkers < 3) {
          walkers++;
          add.push({ id, kind: 'walker', emoji: person, from: -6, to: DOOR - 3, dur: 2200 + (id % 5) * 250 });
        } else if (e.type === 'sale' && floaters < 3) {
          floaters++;
          add.push({ id, kind: 'walker', emoji: person, bag: true, from: DOOR + 2, to: 106, dur: 2600 + (id % 4) * 200 });
          add.push({ id: ++seq.current, kind: 'floater', x: DOOR - 6 + (id % 5) * 3, y: 46 + (id % 3) * 6, text: `+${fmtMoney(e.amount ?? 0)}`, cls: 'pos' });
        } else if (e.type === 'stockout') {
          add.push({ id, kind: 'bubble', x: DOOR - 14 + (id % 4) * 4, y: 52, text: `Нет ${e.emoji ?? ''} 😞` });
        } else if (e.type === 'queue' && walkers < 3) {
          walkers++;
          add.push({ id, kind: 'walker', emoji: '😤', from: DOOR - 10, to: -8, dur: 2000 });
        } else if (e.type === 'delivery' || e.type === 'automation') {
          const now = Date.now();
          if (now - lastTruck.current > 3300) {
            lastTruck.current = now;
            add.push({ id, kind: 'truck', dur: 3200 });
          }
          add.push({ id: ++seq.current, kind: 'floater', x: 62, y: 40, text: `🚚 ${fmtMoney(e.amount ?? 0)}`, cls: 'neg' });
        }
      }
      if (!add.length) return;
      setActors((prev) => [...prev, ...add].slice(-28));
      for (const a of add) {
        setTimeout(() => setActors((prev) => prev.filter((x) => x.id !== a.id)), (a.dur ?? 1800) + 200);
      }
    });
  }, [store.id]);

  const [sky1, sky2] = skyColors(s.minute);
  const night = s.minute >= 20 * 60;
  const f = FORMATS[store.format];
  const items = store.assortment
    .map((pid) => ({ pid, qty: store.inventory[pid]?.qty ?? 0 }))
    .sort((a, b) => PRODUCT_MAP[a.pid]!.category.localeCompare(PRODUCT_MAP[b.pid]!.category));
  const marketing = store.marketingUntilDay >= s.day;
  const served = store.hourServed;
  const cap = serviceCapacity(store);

  return (
    <div className="scene">
      <svg viewBox="0 0 1000 330" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sky2} />
            <stop offset="1" stopColor={sky1} />
          </linearGradient>
          <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={night ? '#ffe9a8' : '#cdeaff'} stopOpacity="0.95" />
            <stop offset="1" stopColor={night ? '#ffc86b' : '#8ec5ff'} stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <rect width="1000" height="330" fill="url(#sky)" />
        {night ? (
          <g fill="#fff" opacity="0.8">
            {[60, 180, 320, 470, 640, 780, 900].map((x, i) => (
              <circle key={i} cx={x} cy={30 + (i % 3) * 22} r={1.6} />
            ))}
            <circle cx="880" cy="50" r="18" fill="#fdf3c4" />
          </g>
        ) : (
          <circle cx={150 + ((s.minute - 480) / 840) * 700} cy={60} r="26" fill="#ffe27a" opacity="0.9" />
        )}
        {/* городской фон */}
        <g fill={night ? '#20244f' : '#7d8fc9'} opacity="0.55">
          <rect x="0" y="120" width="90" height="140" />
          <rect x="100" y="90" width="70" height="170" />
          <rect x="820" y="100" width="80" height="160" />
          <rect x="910" y="130" width="90" height="130" />
          <rect x="180" y="140" width="60" height="120" />
          <rect x="750" y="150" width="60" height="110" />
        </g>
        {/* тротуар и дорога */}
        <rect x="0" y="262" width="1000" height="30" fill={night ? '#3a3d5c' : '#c9c3b8'} />
        <rect x="0" y="292" width="1000" height="38" fill={night ? '#22243a' : '#55596e'} />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect key={i} x={i * 150 + 30} y="309" width="70" height="4" fill="#f5f5f5" opacity="0.6" />
        ))}
        {store.format === 'kiosk' && <Kiosk night={night} items={items} />}
        {store.format === 'shop' && <Shop night={night} items={items} name={store.name} />}
        {store.format === 'chain' && <Supermarket night={night} items={items} name={store.name} />}
        {/* фонари */}
        {[120, 880].map((x) => (
          <g key={x}>
            <rect x={x} y="170" width="5" height="92" fill="#2b2f55" />
            <circle cx={x + 2.5} cy="168" r="8" fill={night ? '#ffe9a0' : '#d8dcf0'} />
            {night && <circle cx={x + 2.5} cy="168" r="30" fill="#ffe9a0" opacity="0.18" />}
          </g>
        ))}
      </svg>
      <div className="scene-overlay">
        {actors.map((a) => {
          if (a.kind === 'walker')
            return (
              <div
                key={a.id}
                className="walker"
                style={{ ['--from' as string]: `${a.from}%`, ['--to' as string]: `${a.to}%`, animation: `walk ${a.dur}ms linear forwards` }}
              >
                {a.emoji}
                {a.bag && <span className="bag">🛍️</span>}
              </div>
            );
          if (a.kind === 'truck') return <div key={a.id} className="truck">🚚</div>;
          if (a.kind === 'floater')
            return (
              <div key={a.id} className={`floater ${a.cls ?? ''}`} style={{ left: `${a.x}%`, top: `${a.y}%` }}>
                {a.text}
              </div>
            );
          return (
            <div key={a.id} className="bubble" style={{ left: `${a.x}%`, top: `${a.y}%` }}>
              {a.text}
            </div>
          );
        })}
      </div>
      <div className="scene-badges">
        <span className="scene-badge">
          {f.emoji} {f.name}
        </span>
        <span className="scene-badge">😊 {Math.round(store.satisfaction)}/100</span>
        {marketing && <span className="scene-badge">📣 Реклама до дня {store.marketingUntilDay}</span>}
        {s.minute >= 22 * 60 - 1 && <span className="scene-badge">🌙 Закрыто</span>}
      </div>
      <div className="scene-queue">
        <span className="scene-badge" title="Обслужено покупателей в текущем часе / пропускная способность кассы">
          🧾 {served}/{cap} в час
        </span>
      </div>
    </div>
  );
}

type Items = { pid: string; qty: number }[];

function ShelfItems({ items, x, y, w, rows, size }: { items: Items; x: number; y: number; w: number; rows: number; size: number }) {
  const perRow = Math.max(1, Math.floor(w / (size + 6)));
  const shown = items.slice(0, perRow * rows);
  return (
    <g>
      {Array.from({ length: rows }, (_, r) => (
        <rect key={r} x={x} y={y + (r + 1) * (size + 8) - 3} width={w} height="3" fill="#8a5a2b" opacity="0.8" />
      ))}
      {shown.map((it, i) => {
        const p = PRODUCT_MAP[it.pid]!;
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        const op = it.qty === 0 ? 0.15 : it.qty < 10 ? 0.55 : 1;
        return (
          <text key={it.pid} x={x + col * (size + 6) + 2} y={y + (row + 1) * (size + 8) - 6} fontSize={size} opacity={op}>
            <title>
              {p.name}: {it.qty} шт. ({CATEGORIES[p.category].name})
            </title>
            {p.emoji}
          </text>
        );
      })}
    </g>
  );
}

function Kiosk({ night, items }: { night: boolean; items: Items }) {
  return (
    <g>
      <rect x="380" y="150" width="240" height="112" rx="6" fill="#2a9d8f" />
      <rect x="380" y="150" width="240" height="112" rx="6" fill="#000" opacity={night ? 0.25 : 0} />
      {/* полосатый козырёк */}
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d={`M${370 + i * 32.5} 130 h32.5 l-4 26 h-24.5 z`} fill={i % 2 ? '#fff4e0' : '#e76f51'} />
      ))}
      <rect x="365" y="118" width="270" height="14" rx="4" fill="#264653" />
      <text x="500" y="129" fontSize="11" fill="#ffd166" textAnchor="middle" fontWeight="800">
        КОПЕЕЧКА
      </text>
      <rect x="400" y="160" width="200" height="66" rx="4" fill="url(#glass)" />
      <ShelfItems items={items} x={406} y={158} w={190} rows={2} size={20} />
      <rect x="392" y="226" width="216" height="10" fill="#b5835a" />
      <text x="500" y="256" fontSize="11" textAnchor="middle" fill="#e9f5f2" fontWeight="700">
        ОТКРЫТО 8:00–22:00
      </text>
    </g>
  );
}

function Shop({ night, items, name }: { night: boolean; items: Items; name: string }) {
  return (
    <g>
      <rect x="250" y="100" width="500" height="162" fill="#f4e1c1" />
      <rect x="250" y="100" width="500" height="162" fill="#000" opacity={night ? 0.3 : 0} />
      <rect x="240" y="88" width="520" height="16" fill="#8d5524" />
      <rect x="320" y="56" width="360" height="40" rx="8" fill="#e63946" />
      <text x="500" y="83" fontSize="20" fill="#fff" textAnchor="middle" fontWeight="900">
        {name.toUpperCase().slice(0, 28)}
      </text>
      <rect x="270" y="122" width="190" height="110" rx="6" fill="url(#glass)" stroke="#6b4423" strokeWidth="4" />
      <rect x="540" y="122" width="190" height="110" rx="6" fill="url(#glass)" stroke="#6b4423" strokeWidth="4" />
      <ShelfItems items={items.filter((_, i) => i % 2 === 0)} x={276} y={120} w={180} rows={3} size={18} />
      <ShelfItems items={items.filter((_, i) => i % 2 === 1)} x={546} y={120} w={180} rows={3} size={18} />
      <rect x="470" y="150" width="60" height="112" fill="#6b4423" />
      <rect x="476" y="156" width="48" height="100" fill="url(#glass)" opacity="0.8" />
      <circle cx="520" cy="210" r="3" fill="#ffd166" />
      <rect x="250" y="236" width="500" height="26" fill="#c9a27a" opacity="0.6" />
    </g>
  );
}

function Supermarket({ night, items, name }: { night: boolean; items: Items; name: string }) {
  return (
    <g>
      <rect x="180" y="80" width="640" height="182" fill="#e9edf5" />
      <rect x="180" y="80" width="640" height="182" fill="#000" opacity={night ? 0.32 : 0} />
      <rect x="170" y="66" width="660" height="20" fill="#1d3557" />
      <rect x="300" y="30" width="400" height="44" rx="10" fill="#ffb703" />
      <text x="500" y="60" fontSize="21" fill="#1d3557" textAnchor="middle" fontWeight="900">
        🛒 {name.toUpperCase().slice(0, 26)}
      </text>
      <rect x="200" y="104" width="600" height="128" rx="6" fill="url(#glass)" stroke="#1d3557" strokeWidth="5" />
      {[350, 650].map((x) => (
        <rect key={x} x={x} y="104" width="5" height="128" fill="#1d3557" />
      ))}
      <ShelfItems items={items.filter((_, i) => i % 3 === 0)} x={208} y={104} w={138} rows={4} size={16} />
      <ShelfItems items={items.filter((_, i) => i % 3 === 1)} x={658} y={104} w={138} rows={4} size={16} />
      <ShelfItems items={items.filter((_, i) => i % 3 === 2)} x={362} y={104} w={276} rows={2} size={16} />
      <rect x="455" y="170" width="90" height="92" fill="#457b9d" opacity="0.85" />
      <rect x="499" y="170" width="2" height="92" fill="#1d3557" />
      <text x="500" y="164" fontSize="11" fill="#1d3557" textAnchor="middle" fontWeight="800">
        ВХОД
      </text>
    </g>
  );
}
