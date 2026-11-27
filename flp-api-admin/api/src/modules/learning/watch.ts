// How the server decides how much of a video a student has really watched, and which lessons
// are open to them. The app enforces the same rules in its player, but the server is the
// source of truth: a modified app gains nothing by reporting a later position.

// The fastest playback speed the app offers is 2x. A little headroom keeps honest students from
// falling behind when reports arrive late on a slow network.
export const MAX_WATCH_RATE = 2.25;
// Time between two reports that can count as watching. A student who paused for an hour earns at
// most this much on their next report, so pausing doesn't bank time for a later skip.
export const MAX_CREDITED_GAP_SECONDS = 60;

// The new "watched up to" point after a report: the reported position, but no further than the
// time since the last report allows at the fastest speed.
export function creditWatch(input: {
  watchedSeconds: number;
  creditedAt: Date | null;
  positionSeconds: number;
  now: Date;
}): number {
  const elapsed = input.creditedAt
    ? Math.min(MAX_CREDITED_GAP_SECONDS, Math.max(0, (input.now.getTime() - input.creditedAt.getTime()) / 1000))
    : 0;
  const reachable = input.watchedSeconds + Math.floor(elapsed * MAX_WATCH_RATE);
  return Math.max(input.watchedSeconds, Math.min(input.positionSeconds, reachable));
}

// The video's real length: the player reports it, the admin may have typed one. A reported length
// far below the admin's is not believed (it would let a student finish early).
export function videoLength(adminSeconds: number | null, reportedSeconds: number | undefined): number | null {
  const reported = reportedSeconds && reportedSeconds > 0 ? Math.floor(reportedSeconds) : null;
  if (adminSeconds && (!reported || reported < adminSeconds * 0.5)) return adminSeconds;
  return reported ?? adminSeconds ?? null;
}

// A video is finished once watched to within 15 seconds of the end (credits often run there),
// and at least 95% of it.
export function isWatchedToEnd(watchedSeconds: number, lengthSeconds: number | null): boolean {
  if (!lengthSeconds) return false;
  return watchedSeconds >= Math.max(lengthSeconds * 0.95, lengthSeconds - 15);
}

// Lessons open in course order: each one needs every earlier lesson finished. Free previews are
// always open, so anyone can sample them.
export function openLessonIds(
  ordered: Array<{ id: string; isFreePreview: boolean }>,
  completed: Set<string>,
): Set<string> {
  const open = new Set<string>();
  let earlierAllDone = true;
  for (const lesson of ordered) {
    if (earlierAllDone || lesson.isFreePreview) open.add(lesson.id);
    if (!completed.has(lesson.id)) earlierAllDone = false;
  }
  return open;
}
