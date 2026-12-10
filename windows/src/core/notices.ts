// The notification history: the Windows notifications the island showed, newest
// first, kept in memory only (never written to disk) and forgotten when Maru quits.

export interface Notice {
  app: string;
  title: string;
  body: string;
  /** Date.now() when it arrived. */
  at: number;
}

export const NOTICES_MAX = 50;

/** `list` with `n` on top: at most NOTICES_MAX, and the same notice twice in a row only once. */
export function remember(list: Notice[], n: Omit<Notice, "at">, at: number): Notice[] {
  const top = list[0];
  if (top && top.app === n.app && top.title === n.title && top.body === n.body && at - top.at < 5000) return list;
  return [{ ...n, at }, ...list].slice(0, NOTICES_MAX);
}
