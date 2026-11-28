const FAVORITES_KEY = 'live-tv:favorites:v1';
const RECENT_KEY = 'live-tv:recent:v1';
const MAX_RECENT = 30;

interface StringArrayStorage {
  getArray<T>(key: string): T[] | undefined;
  setArray<T>(key: string, value: T[]): void;
}

export class LiveTVStorage {
  constructor(private readonly storage: StringArrayStorage) {}

  getFavorites(): string[] {
    return [...new Set(this.storage.getArray<string>(FAVORITES_KEY) || [])];
  }

  toggleFavorite(channelId: string): string[] {
    const favorites = this.getFavorites();
    const next = favorites.includes(channelId)
      ? favorites.filter(id => id !== channelId)
      : [...favorites, channelId];
    this.storage.setArray(FAVORITES_KEY, next);
    return next;
  }

  getRecent(): string[] {
    return [...new Set(this.storage.getArray<string>(RECENT_KEY) || [])].slice(
      0,
      MAX_RECENT,
    );
  }

  recordRecent(channelId: string): string[] {
    const next = [
      channelId,
      ...this.getRecent().filter(id => id !== channelId),
    ].slice(0, MAX_RECENT);
    this.storage.setArray(RECENT_KEY, next);
    return next;
  }
}
