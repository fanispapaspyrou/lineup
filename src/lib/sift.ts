/**
 * The sift: a rolling plane of particles, each standing for an event on its way in. A scan crosses
 * it; most particles dim, and the ones that fit light up, lift off and fly into a score's dots.
 */
export interface Sift {
  /** Runs one scan. Each target (a lit score dot) is hidden, then filled by one particle. */
  scan: (targets?: readonly HTMLElement[]) => void;
  /** Holds the plane still, with every score lit, until it is let go. Nothing is scanned meanwhile. */
  setPaused: (paused: boolean) => void;
  destroy: () => void;
}

/** A place in the plane: rows run away from you, columns across. */
interface Particle {
  row: number;
  column: number;
}

/** A particle on screen: near ones are large and bright. */
interface Seen extends Point {
  size: number;
  light: number;
}

interface Flight {
  particle: Particle;
  target: HTMLElement | null;
  /** The accent for what fits, white for the rest: the colour of the score it becomes. */
  colour: string;
  /** When the scan reaches it, and when it takes off, in field time (ms). */
  lit: number;
  leaves: number;
  from: Point | null;
  landed: boolean;
}

interface Run {
  start: number;
  flights: Flight[];
}

interface Point {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const ROWS = 44;
/** How many times farther the last row is than the first. */
const FAR = 5;
/** Between two columns of the nearest row, in px. */
const GAP = 25;
/** The height of the swell in the nearest row, in px. */
const SWELL = 62;
/** How far behind the scan the light trails, in px. */
const TRAIL = 170;
/** How long the field takes to come back after a scan, in ms. */
const RECOVER = 2600;
/** Accent particles that only light up and fade, in a scan with no targets. */
const SPARKS = 7;

/** The scan's crossing, and a particle's flight, in ms. */
const CROSSING = 1500;
const FLIGHT = 950;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** A small seeded generator, so a field looks the same on every visit. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1 in the open, down to `floor` over words, easing over `soft` px around them. */
export function hush(point: Point, boxes: readonly Box[], floor = 0.1, soft = 44): number {
  let level = 1;
  for (const box of boxes) {
    const dx = Math.max(box.left - point.x, 0, point.x - box.right);
    const dy = Math.max(box.top - point.y, 0, point.y - box.bottom);
    level = Math.min(level, floor + (1 - floor) * clamp(Math.hypot(dx, dy) / soft));
  }
  return level;
}

/**
 * Draws the plane on `canvas`, over the `data-field` panel around it. It lies in the panel's `data-ground` box, or the
 * lower part of the panel; words marked `data-quiet` keep the particles behind them faint.
 * Reduced motion draws one still frame, and scans do nothing.
 */
export function createSift(canvas: HTMLCanvasElement): Sift {
  const host = canvas.closest<HTMLElement>("[data-field]");
  const context = canvas.getContext("2d");
  if (host === null || context === null)
    return { scan: () => undefined, setPaused: () => undefined, destroy: () => undefined };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let still = reduced.matches;
  const accent = getComputedStyle(canvas).getPropertyValue("--color-accent").trim();
  const random = seeded(7);

  let width = 0;
  let height = 0;
  let ground: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  let quiet: Box[] = [];
  let measuredAt = -Infinity;
  let run: Run | null = null;
  let endedAt = -Infinity;
  let queued: readonly HTMLElement[] | null = null;
  let clock = 0;
  let last = 0;
  let frame = 0;
  let visible = false;
  let held = false;
  let pointer: Point | null = null;

  const boxOf = (element: Element, origin: DOMRect): Box => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return {
      left: left - origin.left,
      top: top - origin.top,
      right: right - origin.left,
      bottom: bottom - origin.top,
    };
  };
  const measure = () => {
    const origin = canvas.getBoundingClientRect();
    quiet = [...host.querySelectorAll("[data-quiet]")].map((element) => boxOf(element, origin));
    // The hero has one for phones and one for wide screens: the other is hidden, without a height.
    ground = [...host.querySelectorAll("[data-ground]")]
      .map((element) => boxOf(element, origin))
      .find((box) => box.bottom > box.top) ?? {
      left: 0,
      top: height * 0.42,
      right: width,
      bottom: height,
    };
    measuredAt = clock;
  };

  /** How far a row is now: rows come towards you and start again at the back. */
  const depth = (row: number) =>
    1 + (FAR - 1) * (((((row - (clock / 1000) * 0.55) % ROWS) + ROWS) % ROWS) / ROWS);
  /** Columns each side of the middle that a row needs to cross the field. */
  const reach = (far: number) => Math.ceil((width / 2 / GAP) * far) + 1;

  const see = ({ row, column }: Particle, far = depth(row)): Seen => {
    const t = clock / 1000;
    const across = column * GAP;
    const swell =
      Math.sin(across * 0.0052 + far * 1.9 + t * 0.55) * 0.6 +
      Math.sin(across * 0.0117 - far * 2.7 + t * 0.4) * 0.4;
    // The plane is seen from above: 1/far runs from the front edge up to the horizon.
    const drop = (1 / far - 1 / FAR) / (1 - 1 / FAR);
    const edge = clamp((far - 1) / 0.25) * clamp((FAR - far) / 1.4);
    return {
      x: width / 2 + across / far,
      y:
        ground.top +
        SWELL * 0.6 +
        (ground.bottom - ground.top) * drop -
        (swell * SWELL) / far ** 0.7,
      size: 1 + 2.4 / far,
      light: edge * (0.2 + 0.8 * clamp(0.56 + swell * 0.6) ** 1.8) * (0.55 + 0.45 / far),
    };
  };

  const begin = (targets: readonly HTMLElement[]) => {
    measure();
    const goals = targets.length === 0 ? Array<null>(SPARKS).fill(null) : targets;
    const span = width + TRAIL;
    const open: { particle: Particle; x: number }[] = [];
    // Picked at random in the near half, in the open, until every dot has one.
    for (let attempt = 0; attempt < 4000 && open.length < goals.length; attempt++) {
      const row = Math.floor(random() * ROWS);
      const far = depth(row);
      if (far < 1.15 || far > 2.9) continue;
      const particle = { row, column: Math.round((random() * 2 - 1) * reach(far)) };
      const seen = see(particle, far);
      if (seen.x < 12 || seen.x > width - 12 || seen.y > height - 8) continue;
      if (hush(seen, quiet) > 0.8) open.push({ particle, x: seen.x });
    }
    // The first the scan meets fill the first score.
    open.sort((a, b) => a.x - b.x);
    const flights = open.map(({ particle, x }, index): Flight => {
      const target = goals[index] ?? null;
      const lit = (x / span) * CROSSING;
      return {
        particle,
        target,
        colour: target === null ? accent : getComputedStyle(target).color,
        lit,
        leaves: lit + 260 + index * 12,
        from: null,
        landed: false,
      };
    });
    // A dot with no particle to fill it just stays lit.
    for (const { target } of flights) if (target !== null) target.style.opacity = "0";
    run = { start: clock, flights };
  };

  const land = (flight: Flight) => {
    flight.landed = true;
    if (flight.target !== null) flight.target.style.opacity = "";
  };
  const finish = () => {
    if (run === null) return;
    run.flights.forEach(land);
    endedAt = Math.min(clock, run.start + CROSSING);
    run = null;
  };

  const dot = (point: Point, radius: number, alpha: number) => {
    context.globalAlpha = alpha;
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fill();
  };

  const drawFlight = (flight: Flight, now: number, origin: DOMRect) => {
    if (flight.landed || now < flight.lit) return;
    const home = see(flight.particle);
    context.fillStyle = flight.colour;
    context.strokeStyle = flight.colour;
    const glow = clamp((now - flight.lit) / 160);
    if (flight.target === null) {
      // A spark: lights as the scan passes, then goes back to the field.
      const life = clamp((now - flight.lit) / 1900);
      const alpha = glow * (1 - life) ** 1.4;
      dot(home, 9, alpha * 0.16);
      dot(home, 2.6, alpha);
      if (life === 1) land(flight);
      return;
    }
    if (now < flight.leaves) {
      dot(home, 10, glow * 0.18);
      dot(home, 1.4 + 1.4 * glow, glow);
      return;
    }
    flight.from ??= home;
    const from = flight.from;
    const box = boxOf(flight.target, origin);
    const to = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    // Up out of the plane first, then straight along the score's own line.
    const bend = { x: from.x + (to.x - from.x) * 0.25, y: to.y };
    const on = (t: number): Point => ({
      x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * bend.x + t ** 2 * to.x,
      y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * bend.y + t ** 2 * to.y,
    });
    const progress = clamp((now - flight.leaves) / FLIGHT);
    const head = easeInOut(progress);
    const steps = 9;
    let previous = on(head);
    for (let step = 1; step <= steps; step++) {
      const next = on(Math.max(0, head - step * 0.022));
      context.globalAlpha = 0.5 * (1 - step / (steps + 1));
      context.beginPath();
      context.moveTo(previous.x, previous.y);
      context.lineTo(next.x, next.y);
      context.stroke();
      previous = next;
    }
    const tip = on(head);
    dot(tip, 9, 0.2);
    dot(tip, 2.8, 1);
    if (progress === 1) land(flight);
  };

  const draw = () => {
    context.clearRect(0, 0, width, height);
    if (clock - measuredAt > 700) measure();
    const now = run === null ? 0 : clock - run.start;
    const front = run === null ? null : (now / CROSSING) * (width + TRAIL);
    const settled = run === null ? clamp((clock - endedAt) / RECOVER) : 1;

    context.fillStyle = "#fff";
    for (let row = 0; row < ROWS; row++) {
      const far = depth(row);
      const side = reach(far);
      for (let column = -side; column <= side; column++) {
        const seen = see({ row, column }, far);
        let { light, size, y } = seen;
        if (front !== null) {
          const behind = front - seen.x;
          if (behind > 0) {
            const heat = clamp(1 - behind / TRAIL);
            // Read, and let go.
            light = light * (0.4 + 0.6 * heat) + (0.8 * heat * heat) / far ** 0.5;
            size += heat;
            y -= (12 * heat * heat) / far;
          }
        } else if (settled < 1) {
          light *= 0.4 + 0.6 * settled;
        }
        if (pointer !== null && !still && !held) {
          const near = clamp(1 - Math.hypot(seen.x - pointer.x, seen.y - pointer.y) / 160);
          light += 0.6 * near * near;
          y -= (14 * near * near) / far;
        }
        const alpha = Math.min(1, light) * hush(seen, quiet);
        if (alpha < 0.02) continue;
        context.globalAlpha = alpha;
        context.fillRect(seen.x - size / 2, y - size / 2, size, size);
      }
    }

    if (run !== null) {
      const origin = canvas.getBoundingClientRect();
      context.lineWidth = 1.5;
      for (const flight of run.flights) drawFlight(flight, now, origin);
      if (now > CROSSING && run.flights.every((flight) => flight.landed)) finish();
    }
    context.globalAlpha = 1;
  };

  const tick = (time: number) => {
    // A hidden tab stops the clock: the scan goes on from where it was.
    clock += Math.min(50, time - last);
    last = time;
    if (queued !== null) {
      const targets = queued;
      queued = null;
      finish();
      begin(targets);
    }
    draw();
    frame = requestAnimationFrame(tick);
  };
  const play = () => {
    if (still || held || frame !== 0 || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const pause = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    finish();
  };

  /** One still frame around the words as they are now: at rest, not halfway through a scan. */
  const rest = () => {
    queued = null;
    pause();
    endedAt = -Infinity;
    if (width === 0) return;
    measure();
    draw();
  };
  const changeMotion = () => {
    still = reduced.matches;
    if (still) rest();
    else play();
  };

  const resize = () => {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    measure();
    draw();
  };

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting === true;
    if (visible) play();
    else pause();
  });
  sight.observe(canvas);
  const move = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const origin = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - origin.left, y: event.clientY - origin.top };
  };
  const leave = () => {
    pointer = null;
  };
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerleave", leave);
  reduced.addEventListener("change", changeMotion);

  return {
    scan: (targets = []) => {
      // No scan at rest, but the words it was for may be new: keep the particles behind them faint.
      if (still || held) rest();
      else queued = targets;
    },
    setPaused: (paused) => {
      if (paused === held) return;
      held = paused;
      if (held) rest();
      else play();
    },
    destroy: () => {
      pause();
      sizes.disconnect();
      sight.disconnect();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      reduced.removeEventListener("change", changeMotion);
    },
  };
}
