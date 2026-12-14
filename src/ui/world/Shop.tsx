// Этап 2: магазин у дома — первый этаж пятиэтажки в разрезе.
// Облицовка (кирпич / штукатурка / панель с плиткой), вывеска и цвета зала — из профиля точки (storeLooks.ts).
import { ui } from '../uiStore';
import { BoxStack, Zone } from './parts';
import { Shelves } from './Shelves';
import { lookId, storeLook, type StoreLook } from './storeLooks';
import { boxesFor, CashierSpots, DeliveryZone, StaffBoard, StaffZones, type BuildingProps } from './zones';

const WIN_X = [286, 424, 562, 700, 838, 976, 1114];
const FLOORS = [276, 160, 44, -72];
const LIT = new Set(['0-1', '0-4', '1-2', '1-6', '2-0', '2-3', '2-5', '3-1', '3-4', '0-6', '1-0']);

export function Shop({ s, store, layout, lights, attn }: BuildingProps) {
  const boxes = boxesFor(store, 12);
  const levels = [712, 638, 562];
  const name = store.name.length > 30 ? `${store.name.slice(0, 29)}…` : store.name;
  const L = storeLook(store);
  const { p } = L;
  const fac = `url(#${lookId(L, 'fac')})`;
  return (
    <g>
      <FacadeDefs L={L} />
      {/* верхние этажи */}
      <rect x={228} y={-96} width={1024} height={16} fill="#6f6a63" />
      <rect x={236} y={-80} width={1008} height={520} fill={fac} />
      {L.shopFacade === 'tile' && <PanelSeams p={p} />}
      {FLOORS.map((fy, f) => (
        <g key={fy}>
          <rect x={236} y={fy + 112} width={1008} height={4} fill={p.facadeDark} opacity={0.6} />
          {WIN_X.map((wx, i) => {
            const lit = LIT.has(`${f}-${i}`);
            const balcony = (i === 2 || i === 5) && f > 0;
            return (
              <g key={wx}>
                {L.shopFacade === 'plaster' && (
                  <g>
                    <rect x={wx - 7} y={fy + 15} width={86} height={88} fill={p.facadeLight} opacity={0.55} />
                    <path d={`M${wx + 28} ${fy + 15} h16 l-3 9 h-10 z`} fill={p.facadeLight} />
                  </g>
                )}
                <rect x={wx} y={fy + 22} width={72} height={74} fill={p.facadeLight} />
                <rect x={wx + 5} y={fy + 27} width={62} height={64} fill="#8fa3b3" />
                <rect x={wx + 34} y={fy + 27} width={4} height={64} fill={p.facadeLight} />
                {lit && lights > 0.05 && <rect x={wx + 5} y={fy + 27} width={62} height={64} fill="#f2cf86" opacity={lights} className="lamp-glow" />}
                {!lit && <rect x={wx + 8} y={fy + 29} width={14} height={58} fill="#d8cdb8" opacity={0.7} />}
                <rect x={wx - 4} y={fy + 96} width={80} height={5} fill="#d9d1c2" />
                {balcony && (
                  <g>
                    <rect x={wx - 10} y={fy + 98} width={92} height={7} fill="#9c958a" />
                    <rect x={wx - 8} y={fy + 70} width={88} height={28} fill="none" stroke={p.trim} strokeWidth={2} />
                    {[0, 1, 2, 3, 4, 5, 6].map((j) => (
                      <line key={j} x1={wx - 8 + j * 14.6} y1={fy + 70} x2={wx - 8 + j * 14.6} y2={fy + 98} stroke={p.trim} strokeWidth={1.5} />
                    ))}
                  </g>
                )}
              </g>
            );
          })}
        </g>
      ))}

      {/* вывеска на фасаде */}
      <Zone label="Магазин" hint={store.name} rect={{ x: 404, y: 384, w: 672, h: 58 }} onActivate={() => ui.go('home')}>
        <ShopSign L={L} name={name} lights={lights} />
      </Zone>

      {/* разрез первого этажа */}
      <rect x={228} y={440} width={1024} height={12} fill={L.shopFacade === 'brick' ? '#9c958a' : p.facadeDark} />
      <rect x={252} y={452} width={976} height={260} fill={p.wall} />
      <rect x={252} y={630} width={976} height={82} fill={p.wallLow} />
      <g stroke={p.wallLine} strokeWidth={1}>
        {Array.from({ length: 24 }, (_, i) => (
          <line key={i} x1={252 + i * 41} y1={630} x2={252 + i * 41} y2={712} />
        ))}
        <line x1={252} y1={671} x2={1228} y2={671} />
      </g>
      <rect x={252} y={452} width={976} height={8} fill={p.ceiling} />
      {[400, 610, 790, 960].map((x) => (
        <rect key={x} x={x} y={460} width={76} height={5} rx={2} fill="#fff4d6" />
      ))}
      <rect x={236} y={452} width={16} height={268} fill={fac} />
      <rect x={1228} y={452} width={16} height={268} fill={fac} />
      <rect x={252} y={712} width={976} height={10} fill={p.floor} />

      {/* вход */}
      <Zone label="Вход" hint="панель магазина" rect={{ x: 254, y: 530, w: 82, h: 206 }} onActivate={() => ui.go('home')}>
        <rect x={262} y={562} width={66} height={150} fill={p.trim} />
        <rect x={268} y={568} width={54} height={144} fill={p.glass} opacity={0.55} />
        <rect x={312} y={634} width={4} height={18} rx={2} fill={p.accent} />
        <rect x={266} y={540} width={58} height={18} rx={L.sign === 'pill' ? 9 : 3} fill={p.signBg} />
        <text x={295} y={553} textAnchor="middle" fontSize={11} fontWeight={700} fill={p.signText}>
          ВХОД
        </text>
        <rect x={248} y={720} width={96} height={12} fill="#c4baa8" />
        <rect x={262} y={708} width={66} height={5} fill={p.trim} opacity={0.8} />
      </Zone>

      <StaffBoard store={store} x={346} y={470} w={130} />
      <Shelves s={s} store={store} layout={layout} />
      <StaffZones store={store} layout={layout} roles={['consultant']} />

      {/* касса: кассир за стойкой */}
      <CashierSpots store={store} layout={layout} count={2} />
      <Zone
        label="Касса"
        hint="продать товар"
        rect={{ x: 338, y: 600, w: 140, h: 122 }}
        path="M338 636 H480 V722 H338 Z M342 598 H390 V636 H342 Z"
        onActivate={() => ui.openTrade({ tab: 'sell' })}
      >
        <rect x={338} y={644} width={142} height={76} fill={p.counter} />
        <rect x={334} y={636} width={150} height={10} rx={2} fill={p.counterTop} />
        <rect x={390} y={638} width={86} height={5} fill="#3e444d" />
        <rect x={344} y={606} width={42} height={30} rx={3} fill="#3e444d" />
        <rect x={348} y={610} width={26} height={9} fill="#9fd0a8" />
        <rect x={350} y={624} width={30} height={8} rx={1} fill="#5d646e" />
        <rect x={346} y={660} width={126} height={4} fill="#000" opacity={0.12} />
      </Zone>

      {/* подсобка */}
      <rect x={1036} y={452} width={12} height={108} fill={p.ceiling} />
      <rect x={1036} y={560} width={12} height={152} fill={p.ceiling} opacity={0.4} />
      <Zone label="Склад" hint={boxes ? 'остатки товаров' : 'пусто'} rect={{ x: 1048, y: 468, w: 180, h: 252 }} onActivate={() => ui.go('products')}>
        <rect x={1048} y={452} width={180} height={260} fill={p.ceiling} />
        <rect x={1048} y={452} width={180} height={260} fill="#000" opacity={0.05} />
        <rect x={1060} y={496} width={5} height={216} fill={p.rackPost} />
        <rect x={1212} y={496} width={5} height={216} fill={p.rackPost} />
        {levels.map((y) => (
          <rect key={y} x={1058} y={y} width={161} height={5} fill={p.rackBoard} />
        ))}
        {levels.map((y, li) => {
          const n = Math.max(0, Math.min(4, boxes - li * 4));
          return n > 0 ? <BoxStack key={y} n={n} x={1068} y={y} cols={4} size={36} /> : null;
        })}
        <text x={1138} y={488} textAnchor="middle" fontSize={11} fontWeight={700} fill="#6b5f4f">
          ПОДСОБКА
        </text>
      </Zone>
      <StaffZones store={store} layout={layout} roles={['stockkeeper']} />
      {(store.staff.buyer ?? 0) > 0 && <StaffZones store={store} layout={layout} roles={['buyer']} />}

      <DeliveryZone layout={layout} attn={attn} />
    </g>
  );
}

/** Паттерн облицовки верхних этажей и простенков (id уникален для варианта). */
function FacadeDefs({ L }: { L: StoreLook }) {
  const { p } = L;
  const id = lookId(L, 'fac');
  if (L.shopFacade === 'plaster')
    return (
      <defs>
        <pattern id={id} x={0} y={-80} width={48} height={36} patternUnits="userSpaceOnUse">
          <rect width={48} height={36} fill={p.facade} />
          <rect y={34.6} width={48} height={1.4} fill={p.facadeDark} opacity={0.35} />
          <rect x={6} y={9} width={20} height={1} fill="#fff" opacity={0.07} />
        </pattern>
      </defs>
    );
  if (L.shopFacade === 'tile')
    return (
      <defs>
        <pattern id={id} x={0} y={-80} width={12} height={12} patternUnits="userSpaceOnUse">
          <rect width={12} height={12} fill={p.facade} />
          <path d="M11.5 0v12 M0 11.5h12" stroke={p.facadeDark} strokeWidth={0.9} opacity={0.45} />
          <rect x={1} y={1} width={4} height={1} fill="#fff" opacity={0.08} />
        </pattern>
      </defs>
    );
  return (
    <defs>
      <pattern id={id} x={0} y={0} width={44} height={18} patternUnits="userSpaceOnUse">
        <rect width={44} height={18} fill={p.facade} />
        <path d="M0 0.5h44 M0 9.5h44 M22 0v9 M0.5 9v9 M44 9v9" stroke={p.facadeDark} strokeWidth={1.2} />
      </pattern>
    </defs>
  );
}

/** Швы крупных панелей поверх мелкой плитки: вертикали между окнами и пояс под окнами каждого этажа. */
function PanelSeams({ p }: { p: StoreLook['p'] }) {
  return (
    <g>
      {[391, 529, 667, 805, 943, 1081].map((x) => (
        <rect key={x} x={x - 1.5} y={-80} width={3} height={520} fill={p.facadeDark} opacity={0.7} />
      ))}
      {FLOORS.map((fy) => (
        <rect key={fy} x={236} y={fy + 101} width={1008} height={11} fill={p.facadeDark} opacity={0.22} />
      ))}
    </g>
  );
}

/** Вывеска в прямоугольнике layout.sign (410..1070 × 390..436). */
function ShopSign({ L, name, lights }: { L: StoreLook; name: string; lights: number }) {
  const { p } = L;
  const glow = lights > 0.1;
  if (L.sign === 'letters')
    return (
      <g>
        {[520, 740, 960].map((x) => (
          <rect key={x} x={x - 3} y={432} width={6} height={8} fill={p.trim} />
        ))}
        <rect x={436} y={428} width={608} height={6} rx={2} fill={p.trim} />
        <text
          x={740}
          y={423}
          textAnchor="middle"
          fontSize={29}
          fontWeight={800}
          fill={p.signBg}
          stroke={p.signText}
          strokeWidth={3.5}
          strokeLinejoin="round"
          paintOrder="stroke"
          letterSpacing="0.04em"
        >
          {name}
        </text>
        {glow && <rect x={410} y={392} width={660} height={38} rx={4} fill="#ffe2a0" opacity={0.12 * lights} className="lamp-glow" />}
      </g>
    );
  const pill = L.sign === 'pill';
  const rx = pill ? 23 : 2;
  return (
    <g>
      <rect x={410} y={390} width={660} height={46} rx={rx} fill={p.signBg} stroke={p.signStroke} strokeWidth={pill ? 2 : 3} />
      {pill ? (
        <rect x={416} y={396} width={648} height={34} rx={17} fill="none" stroke={p.signStroke} strokeWidth={1} opacity={0.45} />
      ) : (
        <g fill={p.signStroke}>
          {[
            [418, 398],
            [1062, 398],
            [418, 428],
            [1062, 428],
          ].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={2.2} />
          ))}
        </g>
      )}
      <text x={740} y={422} textAnchor="middle" fontSize={26} fontWeight={800} fill={p.signText} letterSpacing="0.03em">
        {name}
      </text>
      {glow && <rect x={410} y={390} width={660} height={46} rx={rx} fill="#ffe2a0" opacity={0.14 * lights} className="lamp-glow" />}
    </g>
  );
}
