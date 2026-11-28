/**
 * Add an exact URL only after the broadcaster explicitly permits third-party
 * in-app playback and the stream passes a technical review. Public availability
 * or reachability alone is not permission. No source currently meets that bar.
 */
export const REVIEWED_STREAMS: Record<string, string[]> = {};

export const isReviewedStream = (channelId: string, url: string): boolean =>
  REVIEWED_STREAMS[channelId]?.includes(url) ?? false;
