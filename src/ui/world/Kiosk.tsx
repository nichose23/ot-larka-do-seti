// Этап 1: ларёк у остановки. Витрина-окно с полками, окошко выдачи с владельцем, коробки рядом,
// разгрузка справа, доска «Требуется продавец» слева.
import { ui } from '../uiStore';
import { BoxStack, StaffFigure, Zone } from './parts';
import { Shelves } from './Shelves';
import { boxesFor, DeliveryZone, type BuildingProps } from './zones';

const STRIPES = 12;

export function Kiosk({ s, store, layout, lights, attn }: BuildingProps) {
  const boxes = boxesFor(store, 6);
  const name = store.name.length > 26 ? `${store.name.slice(0, 25)}…` : store.name;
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
      <rect x={600} y={462} width={360} height={258} fill="#4f7a6e" />
      <rect x={600} y={462} width={360} height={258} fill="url(#w-kiosk-shade)" />
      <defs>
        <linearGradient id="w-kiosk-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="0.85" stopColor="#000" stopOpacity="0.03" />
          <stop offset="1" stopColor="#000" stopOpacity="0.14" />
        </linearGradient>
        <clipPath id="w-hatch-clip">
          <rect x={864} y={522} width={82} height={126} />
        </clipPath>
      </defs>
      <rect x={600} y={700} width={360} height={20} fill="#3b5d54" />

      {/* вывеска: клик → «Магазин» */}
      <Zone label="Магазин" hint={store.name} rect={{ x: 592, y: 370, w: 376, h: 98 }} onActivate={() => ui.go('home')}>
        <rect x={592} y={426} width={376} height={13} fill="#33504a" />
        {Array.from({ length: STRIPES }, (_, i) => {
          const w = 392 / STRIPES;
          const x = 584 + i * w;
          return <path key={i} d={`M${x} 438 h${w} l-1.5 28 q-${w / 2 - 1.5} 8 -${w - 3} 0 z`} fill={i % 2 ? '#efe6d2' : '#c8553d'} />;
        })}
        <rect x={618} y={376} width={324} height={48} rx={5} fill="#2f3e46" stroke="#e0b347" strokeWidth={2} />
        <text x={780} y={408} textAnchor="middle" fontSize={22} fontWeight={800} fill="#f2c14e" letterSpacing="0.02em">
          {name}
        </text>
        {lights > 0.1 && <rect x={618} y={376} width={324} height={48} rx={5} fill="#ffd98a" opacity={0.12 * lights} className="lamp-glow" />}
      </Zone>

      {/* витрина-окно */}
      <rect x={612} y={472} width={236} height={222} rx={3} fill="#2f4a43" />
      <rect x={618} y={478} width={224} height={210} fill="#eee6d5" />
      <rect x={618} y={478} width={224} height={210} fill="#cfe0e6" opacity={0.25} />
      <Shelves s={s} store={store} layout={layout} />
      <g pointerEvents="none" opacity={0.16}>
        <path d="M640 478 l40 0 l-80 210 l-0 0 z" fill="#fff" transform="translate(30 0)" />
        <path d="M760 478 l18 0 l-80 210 l-18 0 z" fill="#fff" />
      </g>
      <rect x={604} y={690} width={252} height={12} fill="#446b60" />

      {/* окошко выдачи = касса */}
      <Zone label="Касса" hint="продать товар" rect={{ x: 852, y: 500, w: 112, h: 200 }} onActivate={() => ui.openTrade({ tab: 'sell' })}>
        <rect x={858} y={516} width={94} height={138} rx={3} fill="#2f4a43" />
        <rect x={864} y={522} width={82} height={126} fill="#6a5644" />
        <rect x={864} y={522} width={82} height={20} fill="#000" opacity={0.15} />
        <g clipPath="url(#w-hatch-clip)">
          <StaffFigure role="owner" i={0} at={layout.staff.owner} flip />
        </g>
        <rect x={852} y={644} width={108} height={11} rx={2} fill="#a77a4a" />
        <rect x={866} y={634} width={20} height={11} rx={2} fill="#3e444d" />
        <rect x={869} y={636} width={14} height={4} fill="#9fd0a8" />
        <rect x={872} y={492} width={66} height={20} rx={3} fill="#f3f1ea" />
        <text x={905} y={507} textAnchor="middle" fontSize={12} fontWeight={700} fill="#2f4a43">
          КАССА
        </text>
        <rect x={866} y={662} width={78} height={30} fill="#446b60" />
        <text x={905} y={682} textAnchor="middle" fontSize={10} fill="#d9e6e2" className="w-num">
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
