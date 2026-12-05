/**
 * Keeps the stage smooth on machines that cannot draw it at full resolution.
 *
 * It watches the real frame rate. When that stays low it tries drawing fewer
 * pixels, and then checks whether that actually helped. If it did not, the
 * limit is somewhere else (a 30 Hz projector, a browser saving power, a window
 * in the background), so it puts the resolution back and leaves it alone.
 *
 * A lowered level also has to keep earning its place. What made things slow
 * may have passed (another program starting, a display being connected), or the
 * improvement may have been a coincidence. So after a while it tries one level
 * back up, and stays there unless that makes things worse. Each time it does
 * make things worse, it waits four times longer before trying again.
 *
 * Nothing in here touches the page: feed it frame times, read `level`.
 */

/** Share of the display's resolution to draw at each level, best first. */
export const LEVELS = [1, 0.8, 0.65, 0.5];

/** Seconds of frames that make one measurement. */
const WINDOW = 1.5;
/** Below this many frames a second the picture is not smooth. */
const SMOOTH = 45;
/** Below this, go straight to the lowest level instead of one step at a time. */
const ROUGH = 24;
/** A lower level has to buy at least this much more frame rate to be worth keeping. */
const GAIN = 1.12;
/** Seconds to look away after any change, while buffers are rebuilt. */
const SETTLE = 1.2;
/** Seconds at a lowered level before trying one level up. */
const RAISE_AFTER = 20;
/** How much longer to wait each time the higher level proved too much. */
const PATIENCE = 4;

export class Governor {
  /** Index into LEVELS. */
  level = 0;
  /** True once the lowest level is not smooth, and a level up has been tried and is worse still. */
  struggling = false;

  private frames = 0;
  private span = 0;
  private skip = SETTLE;
  private slowWindows = 0;
  /** A lower level being tried: where it came from and the frame rate to beat. */
  private lowered: { from: number; fps: number } | null = null;
  /** A higher level being tried: where it came from and the frame rate to hold. */
  private raised: { from: number; fps: number } | null = null;
  /** Set when lowering the level did not help; holds the frame rate seen then. */
  private limitedAt: number | null = null;
  /** Seconds spent at the current level. */
  private held = 0;
  /** Seconds at a lowered level before trying one up. Zero until the level is first lowered. */
  private raiseAfter = 0;

  /** Forget everything measured so far, for example after the window changed size. */
  reset(): void {
    this.frames = 0;
    this.span = 0;
    this.skip = SETTLE;
    this.slowWindows = 0;
    this.lowered = null;
    this.raised = null;
    this.limitedAt = null;
    this.held = 0;
    this.raiseAfter = 0;
  }

  /**
   * Feed the real time since the previous frame, in seconds.
   * `calm` says whether this is a good moment to try a higher level (not in the middle of a draw).
   * Returns true when `level` changed and the stage should follow.
   */
  sample(dt: number, calm = true): boolean {
    // A gap this long is the page being away, not a slow frame.
    if (dt > 1.5) {
      this.frames = 0;
      this.span = 0;
      return false;
    }
    if (this.skip > 0) {
      this.skip -= dt;
      return false;
    }
    this.frames++;
    this.span += dt;
    if (this.span < WINDOW || this.frames < 3) return false;
    const seconds = this.span;
    const fps = this.frames / seconds;
    this.frames = 0;
    this.span = 0;
    const last = LEVELS.length - 1;

    if (this.lowered) {
      const { from, fps: before } = this.lowered;
      this.lowered = null;
      if (fps < before * GAIN) {
        // Fewer pixels bought nothing, so the picture is not what is slow.
        this.limitedAt = fps;
        return this.move(from);
      }
    }

    if (this.raised) {
      const { from, fps: before } = this.raised;
      this.raised = null;
      if (fps < SMOOTH && fps * GAIN < before) {
        // More pixels cost too much: go back, and wait longer before the next try.
        this.raiseAfter *= PATIENCE;
        if (from === last && before < SMOOTH) this.struggling = true;
        return this.move(from);
      }
    }

    if (this.level > 0) {
      this.held += seconds;
      if (this.held >= this.raiseAfter && calm) {
        this.raised = { from: this.level, fps };
        return this.move(this.level - 1);
      }
    }

    if (this.limitedAt !== null) {
      // Stay out of the way until the frame rate looks clearly different.
      if (Math.abs(fps - this.limitedAt) > this.limitedAt * 0.4) this.limitedAt = null;
      return false;
    }

    if (fps >= SMOOTH) {
      this.slowWindows = 0;
      this.struggling = false;
      return false;
    }
    // One slow measurement can be a hiccup; two in a row is the machine.
    if (++this.slowWindows < 2) return false;
    this.slowWindows = 0;
    if (this.level >= last) return false;

    this.lowered = { from: this.level, fps };
    // Needing to go lower again after coming back up means coming up was a mistake.
    this.raiseAfter = this.raiseAfter ? this.raiseAfter * PATIENCE : RAISE_AFTER;
    return this.move(fps < ROUGH ? last : this.level + 1);
  }

  private move(level: number): true {
    this.level = level;
    this.skip = SETTLE;
    this.held = 0;
    this.slowWindows = 0;
    return true;
  }
}
