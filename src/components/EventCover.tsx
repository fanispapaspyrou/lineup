import type { ReactNode } from "react";
import type { CoverFacts } from "../lib/cover.ts";
import { billing, scoreLabel } from "../lib/ticket.ts";
import type { FeedEvent } from "../shared/api.ts";
import { coverColors, coverType, type CoverType } from "../shared/cover-colors.ts";

const INK = "#111114";
const LINE = "#dfe1e8";
const NONE: CoverFacts = {
  place: null,
  starts: null,
  deadline: null,
  prize: null,
  hours: null,
};

interface SceneProps {
  /** The type's deep colour. */
  color: string;
  facts: CoverFacts;
}

/** A white sheet with a soft edge under it. */
function Sheet({
  x,
  y,
  w,
  h,
  r = 14,
  fill = "#fff",
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  fill?: string;
}) {
  return (
    <>
      <rect x={x + 4} y={y + 12} width={w - 8} height={h} rx={r} fill="#000" opacity="0.16" />
      <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />
    </>
  );
}

/** A line of text too small to matter, drawn as a bar. */
function Bar({
  x,
  y,
  w,
  fill = LINE,
  h = 8,
}: {
  x: number;
  y: number;
  w: number;
  fill?: string;
  h?: number;
}) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} />;
}

function Words({
  x,
  y,
  size = 20,
  fill = INK,
  middle = false,
  fit,
  children,
}: {
  x: number;
  y: number;
  size?: number;
  fill?: string;
  middle?: boolean;
  /** The room there is: longer words are set smaller. */
  fit?: number;
  children: string;
}) {
  // Capitals average 0.6 of the size, in Latin and Greek.
  const fontSize = fit === undefined ? size : Math.min(size, fit / (children.length * 0.6));
  return (
    <text
      x={x}
      y={y}
      fontSize={fontSize}
      fontWeight="700"
      letterSpacing="-0.02em"
      fill={fill}
      textAnchor={middle ? "middle" : "start"}
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {children}
    </text>
  );
}

/** A white label at the lower right, as wide as its words up to the map's width. */
function PlaceLabel({ place }: { place: string }) {
  const width = Math.min(place.length * 11.4 + 28, 200);
  return (
    <>
      <Sheet x={332 - width} y={184} w={width} h={36} r={10} />
      <Words x={332 - width / 2} y={208} size={19} fit={width - 24} middle>
        {place}
      </Words>
    </>
  );
}

/*
 * One drawing per type. The object stays within x 112-344 and y 64-244, and is scaled to fit its
 * box; only the podium and the lanyard run on to the edges.
 */
const SCENES: Record<CoverType, (props: SceneProps) => ReactNode> = {
  // A code editor against the clock.
  hackathon: ({ color, facts }) => (
    <>
      <Sheet x={112} y={70} w={206} h={140} fill="#17152a" />
      {[
        [130, 92, 40, "#ff8fb8"],
        [178, 92, 62, "#8fd3ff"],
        [146, 112, 78, "#c9c6e8"],
        [232, 112, 34, "#ffd27a"],
        [146, 132, 52, "#8ff0c4"],
        [162, 152, 70, "#c9c6e8"],
        [146, 172, 36, "#8fd3ff"],
      ].map(([x, y, w, fill]) => (
        <Bar
          key={`${String(x)}-${String(y)}`}
          x={Number(x)}
          y={Number(y)}
          w={Number(w)}
          fill={String(fill)}
        />
      ))}
      <Sheet x={206} y={168} w={138} h={60} />
      {facts.hours !== null ? (
        <Words x={275} y={207} size={28} fill={color} middle>
          {`${String(facts.hours).padStart(2, "0")}:00:00`}
        </Words>
      ) : facts.starts !== null ? (
        <Words x={275} y={207} size={28} fill={color} middle>
          {facts.starts}
        </Words>
      ) : (
        <Words x={275} y={208} size={28} fill={color} middle>
          {"</>"}
        </Words>
      )}
    </>
  ),
  // A podium, with what the winner takes.
  competition: ({ color, facts }) => (
    <>
      <Sheet x={114} y={178} w={74} h={300} r={10} />
      <Sheet x={264} y={196} w={74} h={300} r={10} />
      <Sheet x={184} y={146} w={84} h={300} r={10} />
      <Words x={150} y={214} size={26} fill={color} middle>
        2
      </Words>
      <Words x={301} y={232} size={26} fill={color} middle>
        3
      </Words>
      <Words x={226} y={186} size={32} fill={color} middle>
        1
      </Words>
      {facts.prize !== null && (
        <Words x={226} y={218} size={22} fit={72} middle>
          {facts.prize}
        </Words>
      )}
      <g fill="none" stroke="#ffd45c" strokeWidth="6">
        <path d="M206 78h-13v7a15 15 0 0 0 15 15M246 78h13v7a15 15 0 0 1-15 15" />
      </g>
      <path d="M204 68h44v24a22 22 0 0 1-44 0z" fill="#ffd45c" />
      <path d="M221 112h10v14h12v10h-34v-10h12z" fill="#ffd45c" />
    </>
  ),
  // The streets around it, and the pin.
  meetup: ({ color, facts }) => (
    <>
      <Sheet x={112} y={68} w={228} h={164} fill="#eef3ee" />
      <path
        d="M112 190c60-26 84 14 130-8s60-10 98-24v60a14 14 0 0 1-14 14H126a14 14 0 0 1-14-14z"
        fill="#bfe0f5"
      />
      <rect x="262" y="82" width="62" height="46" rx="8" fill="#c4e6c8" />
      <g stroke="#fff" strokeWidth="11" fill="none">
        <path d="M112 122h140l88 40M170 68v116M244 68l-22 116" />
      </g>
      <ellipse cx="206" cy="166" rx="16" ry="5" fill="#000" opacity="0.2" />
      <path d="M206 164c-24-28-34-40-34-56a34 34 0 0 1 68 0c0 16-10 28-34 56z" fill={color} />
      <circle cx="206" cy="108" r="13" fill="#fff" />
      {facts.place !== null && <PlaceLabel place={facts.place} />}
    </>
  ),
  // The badge you'd wear.
  conference: ({ color, facts }) => (
    <>
      <path d="M176 0l42 78M276 0l-42 78" stroke="#fff" strokeOpacity="0.55" strokeWidth="13" />
      <Sheet x={148} y={76} w={156} h={166} />
      <rect x="206" y="86" width="40" height="9" rx="4.5" fill={LINE} />
      <circle cx="226" cy="128" r="21" fill={color} opacity="0.18" />
      <circle cx="226" cy="123" r="8" fill={color} />
      <path d="M211 143a15 13 0 0 1 30 0z" fill={color} />
      <Words x={226} y={178} size={22} fit={138} middle>
        {facts.place ?? "Guest"}
      </Words>
      <path d="M148 194h156v34a14 14 0 0 1-14 14H162a14 14 0 0 1-14-14z" fill={color} />
      {facts.starts !== null && (
        <Words x={226} y={225} size={20} fill="#fff" middle>
          {facts.starts}
        </Words>
      )}
    </>
  ),
  // A laptop, ready to follow along.
  workshop: ({ color }) => (
    <>
      <Sheet x={136} y={72} w={180} h={124} fill="#17152a" />
      <rect x="144" y="80" width="164" height="108" rx="7" fill="#fff" />
      <path
        d="M160 100l12 10-12 10"
        fill="none"
        stroke={color}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Bar x={182} y={114} w={30} fill={color} />
      <Bar x={160} y={138} w={100} />
      <Bar x={160} y={156} w={68} />
      <path d="M112 200h228l-10 18a10 10 0 0 1-9 5H131a10 10 0 0 1-9-5z" fill="#fff" />
      <path d="M200 200h52l-4 7h-44z" fill={LINE} />
    </>
  ),
  // The form, and the day it closes.
  fellowship: ({ color, facts }) => (
    <>
      <Sheet x={140} y={66} w={150} h={176} />
      <Bar x={158} y={88} w={66} h={11} fill={INK} />
      {[114, 144].map((y) => (
        <rect key={y} x="158" y={y} width="114" height="20" rx="6" fill="#f1f2f6" />
      ))}
      <Bar x={166} y={120} w={58} fill="#b9bdc9" />
      <Bar x={166} y={150} w={80} fill="#b9bdc9" />
      <Bar x={158} y={178} w={96} />
      <Bar x={158} y={194} w={74} />
      <Sheet x={206} y={186} w={134} h={48} r={12} />
      <circle cx="230" cy="210" r="13" fill={color} />
      <path
        d="M230 202v8l6 4"
        fill="none"
        stroke="#fff"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Words x={252} y={217} size={20}>
        {facts.deadline ?? "Apply"}
      </Words>
    </>
  ),
  // A team's board with a place on it.
  internship: ({ color }) => (
    <>
      <Sheet x={112} y={72} w={228} h={158} fill="#f3f5f8" />
      {[124, 196, 268].map((x, column) => (
        <g key={x}>
          <Bar x={x} y={88} w={34} fill="#aab0bf" />
          {[0, 1, 2].slice(0, 3 - (column % 2)).map((row) => (
            <g key={row}>
              <rect
                x={x}
                y={106 + row * 38}
                width="60"
                height="32"
                rx="7"
                fill={column === 1 && row === 0 ? color : "#fff"}
              />
              <Bar
                x={x + 9}
                y={116 + row * 38}
                w={column === 1 && row === 0 ? 40 : 32}
                h={5}
                fill={column === 1 && row === 0 ? "#fff" : LINE}
              />
              <Bar
                x={x + 9}
                y={126 + row * 38}
                w={22}
                h={5}
                fill={column === 1 && row === 0 ? "#ffffff99" : LINE}
              />
            </g>
          ))}
        </g>
      ))}
    </>
  ),
  // The cap, and what pays for it.
  scholarship: ({ color, facts }) => (
    <>
      <path d="M160 142v44c0 16 30 28 66 28s66-12 66-28v-44z" fill="#e9ecfa" />
      <path
        d="M226 78l116 46-116 46-116-46z"
        fill="#000"
        opacity="0.16"
        transform="translate(0 12)"
      />
      <path d="M226 78l116 46-116 46-116-46z" fill="#fff" />
      <path
        d="M226 124l84 14v52"
        fill="none"
        stroke="#ffd45c"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <circle cx="310" cy="196" r="10" fill="#ffd45c" />
      {facts.prize !== null && (
        <Words x={226} y={202} size={24} fill={color} middle>
          {facts.prize}
        </Words>
      )}
    </>
  ),
  // A week of classes.
  summer_school: ({ color }) => (
    <>
      <circle cx="312" cy="92" r="34" fill="#ffe08a" />
      <Sheet x={112} y={86} w={212} h={146} />
      {["M", "T", "W", "T", "F"].map((day, index) => (
        <Words key={index} x={138 + index * 40} y={112} size={16} fill="#7a7f8d" middle>
          {day}
        </Words>
      ))}
      {[
        [0, 124, 40],
        [1, 144, 52],
        [2, 124, 28],
        [3, 160, 40],
        [4, 124, 60],
        [0, 172, 44],
        [2, 160, 56],
        [4, 192, 24],
      ].map(([column = 0, y = 0, h = 0], index) => (
        <rect
          key={index}
          x={122 + column * 40}
          y={y}
          width="32"
          height={h}
          rx="6"
          fill={color}
          opacity={index % 3 === 0 ? 1 : 0.32}
        />
      ))}
    </>
  ),
  // From here to there.
  erasmus: ({ color, facts }) => (
    <>
      <path
        d="M130 206C160 96 262 76 318 150"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
        strokeDasharray="2 13"
        strokeLinecap="round"
      />
      <circle cx="130" cy="208" r="13" fill="#fff" />
      <circle cx="130" cy="208" r="5" fill={color} />
      <path d="M318 176c-18-20-25-30-25-42a25 25 0 0 1 50 0c0 12-7 22-25 42z" fill="#ffd45c" />
      <circle cx="318" cy="134" r="9" fill="#fff" />
      <g transform="translate(206 112) rotate(62) scale(2.5)">
        <path
          d="M0-12c1.6 0 2.4 1.8 2.4 4v4.500L11 3v2.600L2.4 3v5l2.8 2.200v2L0 11l-5.2 1.200v-2L-2.4 8V3L-11 5.600V3l8.6-6.500V-8c0-2.2.8-4 2.4-4z"
          fill="#fff"
        />
      </g>
      {facts.place !== null && (
        <>
          <Sheet x={196} y={190} w={144} h={42} r={12} />
          <Words x={268} y={218} size={20} fit={124} middle>
            {facts.place}
          </Words>
        </>
      )}
    </>
  ),
  // The page it was found on.
  other: ({ color, facts }) => (
    <>
      <Sheet x={118} y={72} w={216} h={158} />
      <rect x="134" y="86" width="184" height="18" rx="9" fill="#f1f2f6" />
      <Bar x={134} y={122} w={118} h={13} fill={INK} />
      <Bar x={134} y={148} w={172} />
      <Bar x={134} y={164} w={140} />
      <rect x="134" y="186" width="92" height="28" rx="9" fill={color} />
      <Words x={180} y={206} size={17} fill="#fff" middle>
        {facts.deadline ?? "Apply"}
      </Words>
    </>
  ),
};

/** Each type's sign on a 24px grid, for tiles too small for the drawing. */
const SIGNS: Record<CoverType, string> = {
  hackathon: "M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14",
  competition: "M7 4h10v6a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 15v5M8 20h8",
  meetup:
    "M12 21c-5-5.5-7-8-7-11a7 7 0 0 1 14 0c0 3-2 5.5-7 11zM12 12.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  conference: "M8 3l4 5 4-5M5 8h14v13H5zM12 15a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.5 18.500h7",
  workshop: "M5 5h14v10H5zM2.5 19h19M9 8.500l2 1.5-2 1.5",
  fellowship: "M6 3h9l4 4v14H6zM9 13l2.2 2.200L15.5 11",
  internship: "M4 8h16v12H4zM9 8V5h6v3M4 13h16",
  scholarship: "M12 5l10 5-10 5L2 10zM6 12.500V17c2 2 10 2 12 0v-4.5",
  summer_school:
    "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.500v2M12 19.500v2M2.5 12h2M19.5 12h2M5.3 5.300l1.4 1.400M17.3 17.300l1.4 1.400M5.3 18.700l1.4-1.400M17.3 6.700l1.4-1.4",
  erasmus: "M21 3L3 10l7 3 3 7zM10 13l4-4",
  other: "M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1-1",
};

/** The part of the canvas that must be seen; with room at the left where a badge covers it. */
const VIEW = "102 52 252 200";
const VIEW_BESIDE_BADGE = "46 48 308 210";

/**
 * What the opportunity is, drawn with its own facts. It fits any box and is decoration: the card
 * says the same in words. In a box about as tall as wide, `badge` moves it clear of the score.
 */
export function EventCover({
  type,
  facts = NONE,
  badge = false,
}: {
  type: string;
  facts?: CoverFacts;
  badge?: boolean;
}) {
  const { light, deep } = coverColors(type);
  return (
    <span
      aria-hidden="true"
      className="block size-full overflow-hidden"
      style={{ background: `linear-gradient(${light}, ${deep})` }}
    >
      <svg viewBox={badge ? VIEW_BESIDE_BADGE : VIEW} className="block size-full overflow-visible">
        {SCENES[coverType(type)]({ color: deep, facts })}
      </svg>
    </span>
  );
}

/** The small version: the type's colour and its sign, clear of the score badge in the corner. */
export function CoverSign({ type, className = "" }: { type: string; className?: string }) {
  const { light, deep } = coverColors(type);
  return (
    <span
      aria-hidden="true"
      className="relative block size-full"
      style={{ background: `linear-gradient(${light}, ${deep})` }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`absolute ${className}`}
      >
        <path d={SIGNS[coverType(type)]} />
      </svg>
    </span>
  );
}

/** The score on its cover: a white tile, a dash while the AI score is pending. */
export function ScoreBadge({ event, small = false }: { event: FeedEvent; small?: boolean }) {
  const pending = billing(event) === "pencilled";
  return (
    <span
      role="img"
      aria-label={scoreLabel(event)}
      className={`flex items-center justify-center overflow-hidden bg-paper font-bold tracking-tight text-ink tabular-nums shadow-badge ${small ? "size-8 rounded-[10px] text-lg" : "size-11 rounded-control text-2xl"}`}
    >
      {/* Keyed, so a new score rolls in. */}
      <span
        key={`${event.scoreSource}-${String(event.score)}`}
        className="block animate-settle leading-none"
        data-testid="score"
      >
        {pending ? "–" : event.score}
      </span>
    </span>
  );
}
