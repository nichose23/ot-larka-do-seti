// Этап 1: ларёк у остановки. Витрина-окно с полками, окошко выдачи с владельцем, коробки рядом,
// разгрузка справа, доска «Требуется продавец» слева.
// Корпус, маркиза и вывеска берутся из визуального профиля точки (storeLooks.ts); геометрия общая.
import { ui } from '../uiStore';
import { BoxStack, StaffFigure, Zone } from './parts';
import { Shelves } from './Shelves';
import { lookId, storeLook, type StoreLook } from './storeLooks';
import { boxesFor, DeliveryZone, type BuildingProps } from './zones';

const STRIPES = 12;

/** Маркиза над витриной (в пределах x 582..978, y 426..470). */
function Awning({ L }: { L: StoreLook }) {
  const { p } = L;
  const [a, b] = p.awning;
  if (L.awning === 'canopy')
    return (
      <g>
        <rect x={592} y={426} width={376} height={10} fill={p.bodyDark} />
        <path d="M588 436 H972 L980 458 H580 Z" fill={a} />
        <path d="M588 436 H972 L974 442 H586 Z" fill="#fff" opacity={0.14} />
        <rect x={580} y={458} width={400} height={8} rx={1} fill={b} />
        <rect x={580} y={465} width={400} height={3} fill="#000" opacity={0.18} />
        {[640, 720, 800, 880].map((x) => (
          <rect key={x} x={x} y={466} width={22} height={3} rx={1.5} fill="#fff4d6" opacity={0.9} />
        ))}
      </g>
    );
  if (L.awning === 'straight')
    return (
      <g>
        <rect x={592} y={426} width={376} height={13} fill={p.bodyDark} />
        {Array.from({ length: STRIPES }, (_, i) => {
          const tw = 376 / STRIPES;
          const bw = 396 / STRIPES;
          const tx = 592 + i * tw;
          const bx = 582 + i * bw;
          return <path key={i} d={`M${tx} 438 H${tx + tw} L${bx + bw} 460 H${bx} Z`} fill={i % 2 ? b : a} />;
        })}
        <rect x={582} y={460} width={396} height={8} fill={a} />
        <rect x={582} y={463} width={396} height={1.5} fill={b} opacity={0.8} />
      </g>
    );
  return (
    <g>
      <rect x={592} y={426} width={376} height={13} fill={p.bodyDark} />
      {Array.from({ length: STRIPES }, (_, i) => {
        const w = 392 / STRIPES;
        const x = 584 + i * w;
        return <path key={i} d={`M${x} 438 h${w} l-1.5 28 q-${w / 2 - 1.5} 8 -${w - 3} 0 z`} fill={i % 2 ? b : a} />;
      })}
    </g>
  );
}

/** Вывеска в прямоугольнике layout.sign (618..942 × 376..424). */
function KioskSign({ L, name, lights }: { L: StoreLook; name: string; lights: number }) {
  const { p } = L;
  const glow = lights > 0.1;
  if (L.sign === 'letters')
    return (
      <g>
        <rect x={660} y={419} width={5} height={8} fill={p.trim} />
        <rect x={895} y={419} width={5} height={8} fill={p.trim} />
        <rect x={628} y={414} width={304} height={6} rx={2} fill={p.trim} />
        <text
          x={780}
          y={409}
          textAnchor="middle"
          fontSize={24}
          fontWeight={800}
          fill={p.signBg}
          stroke={p.signText}
          strokeWidth={3}
          strokeLinejoin="round"
          paintOrder="stroke"
          letterSpacing="0.03em"
        >
          {name}
        </text>
        {glow && <rect x={618} y={380} width={324} height={34} rx={4} fill="#ffd98a" opacity={0.1 * lights} className="lamp-glow" />}
      </g>
    );
  const rx = L.sign === 'pill' ? 24 : 2;
  return (
    <g>
      <rect x={618} y={376} width={324} height={48} rx={rx} fill={p.signBg} stroke={p.signStroke} strokeWidth={L.sign === 'pill' ? 2 : 3} />
      {L.sign === 'pill' && <rect x={624} y={382} width={312} height={36} rx={18} fill="none" stroke={p.signStroke} strokeWidth={1} opacity={0.45} />}
      <text x={780} y={408} textAnchor="middle" fontSize={22} fontWeight={800} fill={p.signText} letterSpacing="0.02em">
        {name}
      </text>
      {glow && <rect x={618} y={376} width={324} height={48} rx={rx} fill="#ffd98a" opacity={0.12 * lights} className="lamp-glow" />}
    </g>
  );
}

/** Фактура корпуса поверх основной заливки. */
function BodyTexture({ L }: { L: StoreLook }) {
  const { p } = L;
  if (L.kioskBody === 'rib')
    return (
      <g>
        <defs>
          <pattern id={lookId(L, 'krib')} x={600} y={0} width={10} height={20} patternUnits="userSpaceOnUse">
            <rect x={0} y={0} width={2} height={20} fill={p.bodyDark} opacity={0.45} />
            <rect x={5} y={0} width={1.5} height={20} fill="#fff" opacity={0.1} />
          </pattern>
        </defs>
        <rect x={600} y={462} width={360} height={238} fill={`url(#${lookId(L, 'krib')})`} />
      </g>
    );
  if (L.kioskBody === 'panel')
    return (
      <g>
        <g stroke={p.bodyDark} strokeWidth={2}>
          <line x1={600} y1={560} x2={960} y2={560} />
          <line x1={600} y1={640} x2={960} y2={640} />
          <line x1={852} y1={462} x2={852} y2={700} />
        </g>
        <g fill={p.bodyDark}>
          {[478, 502, 526, 550, 574, 598, 622, 646, 670].map((y) => (
            <g key={y}>
              <circle cx={606} cy={y} r={1.8} />
              <circle cx={955} cy={y} r={1.8} />
            </g>
          ))}
        </g>
      </g>
    );
  return <rect x={600} y={470} width={360} height={4} fill="#fff" opacity={0.12} />;
}

export function Kiosk({ s, store, layout, lights, attn }: BuildingProps) {
  const boxes = boxesFor(store, 6);
  const name = store.name.length > 26 ? `${store.name.slice(0, 25)}…` : store.name;
  const L = storeLook(store);
  const { p } = L;
  const round = L.kioskBody === 'round';
  const shadeId = lookId(L, 'kshade');
  const clipId = lookId(L, 'khatch');
  return (
    <g>
      <ellipse cx={780} cy={722} rx={220} ry={10} fill="#000" opacity={0.14} />
      {/* доска объявлений */}
      <Zone label="Персонал" hint="найм — после переезда" rect={{ x: 532, y: 548, w: 72, h: 176 }} onActivate={() => ui.go('staff')}>
        <rect x={548} y={636} width={5} height={86} fill="#6b5240" />
        <rect x={586} y={636} width={5} height={86} fill="#6b5240" />
        <rect x={538} y={556} width={64} height={86} rx={3} fill="#c9a77a" stroke="#7a5a3a" strokeWidth={3} />
        <rect x={545} y={563} width={50} height={64} fill="#fbf7ec" transform="rotate(-2 570 595)" />
        <text textAnchor="middle" fill="#2a2620" transform="rotate(-2 570 595)">
          <tspan x={570} y={580} fontSize={8.4} fontWeight={800}>
            ТРЕБУЕТСЯ
          </tspan>
          <tspan x={570} y={595} fontSize={9.5} fontWeight={700}>
            продавец
          </tspan>
        </text>
        <g stroke="#9c9384" strokeWidth={1} transform="rotate(-2 570 595)">
          {[0, 1, 2, 3, 4].map((i) => (
            <line key={i} x1={550 + i * 9} y1={607} x2={550 + i * 9} y2={624} strokeDasharray="2 2" />
          ))}
        </g>
      </Zone>

      {/* корпус */}
      <defs>
        <linearGradient id={shadeId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="0.85" stopColor="#000" stopOpacity="0.03" />
          <stop offset="1" stopColor="#000" stopOpacity="0.14" />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x={864} y={522} width={82} height={126} />
        </clipPath>
      </defs>
      <rect x={600} y={462} width={360} height={258} rx={round ? 10 : 0} fill={p.body} />
      <BodyTexture L={L} />
      <rect x={600} y={462} width={360} height={258} rx={round ? 10 : 0} fill={`url(#${shadeId})`} />
      <rect x={round ? 604 : 600} y={700} width={round ? 352 : 360} height={20} rx={round ? 6 : 0} fill={p.bodyDark} />
      {round && <rect x={610} y={704} width={340} height={3} rx={1.5} fill={p.accent} opacity={0.85} />}
      {L.kioskBody === 'panel' && (
        <g fill={p.trim}>
          <rect x={606} y={716} width={18} height={6} />
          <rect x={936} y={716} width={18} height={6} />
        </g>
      )}

      {/* вывеска и маркиза: клик → «Магазин» */}
      <Zone label="Магазин" hint={store.name} rect={{ x: 592, y: 370, w: 376, h: 98 }} onActivate={() => ui.go('home')}>
        <Awning L={L} />
        <KioskSign L={L} name={name} lights={lights} />
      </Zone>

      {/* витрина-окно */}
      <rect x={612} y={472} width={236} height={222} rx={round ? 14 : 3} fill={p.bodyDark} />
      <rect x={618} y={478} width={224} height={210} rx={round ? 10 : 0} fill={p.wall} />
      <rect x={618} y={478} width={224} height={210} rx={round ? 10 : 0} fill={p.glass} opacity={0.25} />
      <Shelves s={s} store={store} layout={layout} />
      <g pointerEvents="none" opacity={0.16}>
        <path d="M640 478 l40 0 l-80 210 l-0 0 z" fill="#fff" transform="translate(30 0)" />
        <path d="M760 478 l18 0 l-80 210 l-18 0 z" fill="#fff" />
      </g>
      <rect x={604} y={690} width={252} height={12} rx={round ? 4 : 0} fill={p.bodyDark} />

      {/* окошко выдачи = касса */}
      <Zone label="Касса" hint="продать товар" rect={{ x: 852, y: 500, w: 112, h: 200 }} onActivate={() => ui.openTrade({ tab: 'sell' })}>
        <rect x={858} y={516} width={94} height={138} rx={round ? 8 : 3} fill={p.bodyDark} />
        <rect x={864} y={522} width={82} height={126} fill="#6a5644" />
        <rect x={864} y={522} width={82} height={20} fill="#000" opacity={0.15} />
        <g clipPath={`url(#${clipId})`}>
          <StaffFigure role="owner" i={0} at={layout.staff.owner} flip />
        </g>
        <rect x={852} y={644} width={108} height={11} rx={2} fill={p.wood} />
        <rect x={866} y={634} width={20} height={11} rx={2} fill="#3e444d" />
        <rect x={869} y={636} width={14} height={4} fill="#9fd0a8" />
        <rect x={872} y={492} width={66} height={20} rx={round ? 10 : 3} fill="#f3f1ea" />
        <text x={905} y={507} textAnchor="middle" fontSize={12} fontWeight={700} fill={p.bodyDark}>
          КАССА
        </text>
        <rect x={866} y={662} width={78} height={30} rx={round ? 6 : 0} fill={p.bodyDark} />
        <text x={905} y={682} textAnchor="middle" fontSize={10} fill="#eef2ef" className="w-num">
          08:00–22:00
        </text>
      </Zone>

      {/* коробки = склад */}
      <Zone label="Склад" hint={boxes ? 'остатки товаров' : 'пусто'} rect={{ x: 962, y: 580, w: 84, h: 144 }} onActivate={() => ui.go('products')}>
        <rect x={964} y={712} width={76} height={8} fill="#8a6a4a" />
        <rect x={968} y={720} width={6} height={4} fill="#6b5240" />
        <rect x={1030} y={720} width={6} height={4} fill="#6b5240" />
        <BoxStack n={boxes} x={968} y={712} cols={2} size={36} />
      </Zone>

      <DeliveryZone layout={layout} attn={attn} />
    </g>
  );
}
