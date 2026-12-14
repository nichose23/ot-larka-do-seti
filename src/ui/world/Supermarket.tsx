// Этап 3: супермаркет сети — две кассы, четыре стеллажа, склад, погрузка и парковка.
import { ui } from '../uiStore';
import { BoxStack, StaffFigure, Zone } from './parts';
import { Shelves } from './Shelves';
import { boxesFor, DeliveryZone, StaffBoard, StaffZones, type BuildingProps } from './zones';

function Car({ x, color }: { x: number; color: string }) {
  return (
    <g transform={`translate(${x} 716)`}>
      <ellipse cx={0} cy={2} rx={70} ry={5} fill="#000" opacity={0.18} />
      <path d="M-66 -14 v-16 q0 -8 8 -9 l22 -3 l16 -16 q5 -5 12 -5 h34 q7 0 12 5 l14 16 l12 3 q4 1 4 6 v19 z" fill={color} />
      <path d="M-30 -42 l13 -13 h22 v13 z M10 -55 h20 q4 0 7 3 l10 10 h-37 z" fill="#9fb2bf" />
      {[-40, 40].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={-12} r={12} fill="#2a2826" />
          <circle cx={cx} cy={-12} r={4.5} fill="#a8a39a" />
        </g>
      ))}
    </g>
  );
}

export function Supermarket({ s, store, layout, lights, attn }: BuildingProps) {
  const boxes = boxesFor(store, 15);
  const levels = [712, 626, 540];
  const name = store.name.length > 34 ? `${store.name.slice(0, 33)}…` : store.name;
  const cashiers = Math.min(2, store.staff.cashier ?? 0);
  return (
    <g>
      {/* парковка слева */}
      <g>
        <rect x={-300} y={706} width={420} height={14} fill="#8d8f8f" />
        {[-290, -150, -10, 120].map((x) => (
          <rect key={x} x={x} y={712} width={4} height={8} fill="#e8e4da" />
        ))}
        <Car x={-220} color="#8a9aa6" />
        <Car x={-80} color="#a0584a" />
        <rect x={60} y={600} width={5} height={120} fill="#59616a" />
        <rect x={42} y={572} width={40} height={40} rx={5} fill="#2f6a8f" />
        <text x={62} y={601} textAnchor="middle" fontSize={26} fontWeight={800} fill="#fff">
          P
        </text>
      </g>

      {/* крыша и фасадная полоса с вывеской */}
      {[260, 520, 1180].map((x) => (
        <g key={x}>
          <rect x={x} y={286} width={90} height={32} fill="#8b9297" />
          <rect x={x + 10} y={292} width={70} height={4} fill="#6f767b" />
          <rect x={x + 10} y={302} width={70} height={4} fill="#6f767b" />
        </g>
      ))}
      <rect x={128} y={316} width={1304} height={22} fill="#5d666e" />
      <Zone label="Магазин" hint={store.name} rect={{ x: 136, y: 338, w: 1288, h: 88 }} onActivate={() => ui.go('home')}>
        <rect x={136} y={338} width={1288} height={88} fill="#2e4553" />
        <rect x={136} y={420} width={1288} height={6} fill="#e0b347" />
        <rect x={470} y={352} width={60} height={60} rx={12} fill="#e0b347" />
        <g transform="translate(482 364)" fill="none" stroke="#2e4553" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round">
          <path d="M0 4h7l5 22h20l5 -16h-28" />
          <circle cx={15} cy={32} r={2.6} fill="#2e4553" />
          <circle cx={29} cy={32} r={2.6} fill="#2e4553" />
        </g>
        <text x={552} y={396} fontSize={36} fontWeight={800} fill="#f0c35a" letterSpacing="0.02em">
          {name}
        </text>
        {lights > 0.1 && <rect x={136} y={338} width={1288} height={88} fill="#ffe2a0" opacity={0.1 * lights} className="lamp-glow" />}
      </Zone>

      {/* разрез */}
      <rect x={128} y={426} width={1304} height={10} fill="#9c958a" />
      <rect x={150} y={436} width={1260} height={276} fill="#f1ece1" />
      <rect x={150} y={620} width={1260} height={92} fill="#e4ddcf" />
      <rect x={150} y={436} width={1260} height={8} fill="#dcd5c7" />
      {[300, 520, 740, 960, 1150, 1320].map((x) => (
        <rect key={x} x={x} y={444} width={96} height={5} rx={2} fill="#fff6dc" />
      ))}
      <rect x={136} y={436} width={14} height={284} fill="#cfc8b9" />
      <rect x={1410} y={436} width={14} height={284} fill="#cfc8b9" />
      <rect x={150} y={712} width={1260} height={10} fill="#cfc6b5" />

      {/* вход */}
      <Zone label="Вход" hint="панель магазина" rect={{ x: 150, y: 540, w: 96, h: 196 }} onActivate={() => ui.go('home')}>
        <rect x={158} y={566} width={80} height={146} fill="#5d666e" />
        <rect x={163} y={571} width={34} height={141} fill="#cfe0e6" opacity={0.6} />
        <rect x={199} y={571} width={34} height={141} fill="#cfe0e6" opacity={0.6} />
        <rect x={166} y={546} width={64} height={16} rx={3} fill="#2e4553" />
        <text x={198} y={558} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#f0c35a">
          ВХОД
        </text>
        <rect x={150} y={720} width={100} height={12} fill="#c4baa8" />
      </Zone>

      <StaffBoard store={store} x={262} y={462} w={150} />
      <Shelves s={s} store={store} layout={layout} />
      <StaffZones store={store} layout={layout} roles={['consultant']} />

      {/* две кассы */}
      {[0, 1].map((ci) => {
        const x0 = 250 + ci * 160;
        const staffed = ci < cashiers || (ci === 0 && cashiers === 0);
        return (
          <g key={ci}>
            {staffed && (
              <Zone
                label="Персонал"
                hint={cashiers ? 'кассир' : 'за кассой владелец'}
                rect={{ x: layout.staff.cashier[ci]!.x - 18, y: 598, w: 38, h: 46 }}
                onActivate={() => ui.go('staff')}
              >
                <StaffFigure role={cashiers ? 'cashier' : 'owner'} i={ci} at={layout.staff.cashier[ci]!} />
              </Zone>
            )}
            <Zone
              label={`Касса ${ci + 1}`}
              hint={staffed ? 'продать товар' : 'нет кассира'}
              rect={{ x: x0 - 4, y: 560, w: 116, h: 162 }}
              path={`M${x0 - 4} 636 H${x0 + 112} V722 H${x0 - 4} Z M${x0} 598 H${x0 + 46} V636 H${x0} Z M${x0 + 8} 560 H${x0 + 34} V598 H${x0 + 8} Z`}
              onActivate={() => ui.openTrade({ tab: 'sell' })}
            >
              <rect x={x0 + 18} y={562} width={6} height={74} fill="#5d666e" />
              <rect x={x0 + 8} y={560} width={26} height={22} rx={4} fill={staffed ? '#e0b347' : '#9aa0a5'} />
              <text x={x0 + 21} y={576} textAnchor="middle" fontSize={14} fontWeight={800} fill="#2e4553" className="w-num">
                {ci + 1}
              </text>
              <rect x={x0} y={644} width={108} height={76} fill="#5f6b73" />
              <rect x={x0 - 4} y={636} width={116} height={10} rx={2} fill="#c9c3b6" />
              <rect x={x0 + 46} y={638} width={60} height={5} fill="#2f3540" />
              <rect x={x0 + 4} y={606} width={40} height={30} rx={3} fill="#3e444d" />
              <rect x={x0 + 8} y={610} width={26} height={9} fill="#9fd0a8" />
              <rect x={x0 + 4} y={660} width={100} height={4} fill="#000" opacity={0.14} />
            </Zone>
          </g>
        );
      })}

      {/* склад */}
      <rect x={1216} y={436} width={12} height={116} fill="#cfc8b9" />
      <Zone label="Склад" hint={boxes ? 'остатки товаров' : 'пусто'} rect={{ x: 1228, y: 452, w: 182, h: 268 }} onActivate={() => ui.go('products')}>
        <rect x={1228} y={436} width={182} height={276} fill="#ddd6c7" />
        <rect x={1228} y={436} width={182} height={276} fill="#000" opacity={0.05} />
        <rect x={1236} y={478} width={5} height={234} fill="#c8553d" />
        <rect x={1398} y={478} width={5} height={234} fill="#c8553d" />
        {levels.map((y) => (
          <rect key={y} x={1234} y={y} width={171} height={6} fill="#2f6a8f" />
        ))}
        {levels.map((y, li) => {
          const n = Math.max(0, Math.min(5, boxes - li * 5));
          return n > 0 ? <BoxStack key={y} n={n} x={1244} y={y} cols={5} size={31} /> : null;
        })}
        <text x={1319} y={470} textAnchor="middle" fontSize={11} fontWeight={700} fill="#5d666e">
          СКЛАД
        </text>
      </Zone>
      <StaffZones store={store} layout={layout} roles={['stockkeeper']} />

      {/* погрузочная рампа */}
      <rect x={1424} y={650} width={8} height={70} fill="#5d666e" />
      <rect x={1424} y={696} width={52} height={24} fill="#9c958a" />
      <rect x={1424} y={696} width={52} height={4} fill="#e0b347" />
      <DeliveryZone layout={layout} attn={attn} />
    </g>
  );
}
