import {validateProviderUrl} from '../sandbox/urlGuard';

export interface M3uEntry {
  id: string;
  name: string;
  logo?: string;
  groupTitle?: string;
  url: string;
  userAgent?: string;
  referrer?: string;
}

export interface ParsedM3u {
  entries: M3uEntry[];
  epgUrls: string[];
  rejectedEntries: number;
}

const findUnquotedComma = (value: string): number => {
  let quote = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if ((char === '"' || char === "'") && (!quote || quote === char)) {
      quote = quote ? '' : char;
    } else if (char === ',' && !quote) {
      return index;
    }
  }
  return -1;
};

const attribute = (value: string, name: string): string | undefined => {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = value.match(
    new RegExp(`(?:^|\\s)${escapedName}=(?:"([^"]*)"|'([^']*)'|([^\\s,]*))`, 'i'),
  );
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? undefined;
};

const parseEpgUrls = (header: string): string[] => {
  const raw = attribute(header, 'x-tvg-url') || attribute(header, 'url-tvg');
  if (!raw) {
    return [];
  }

  return [
    ...new Set(
      raw
        .split(',')
        .map(value => value.trim())
        .filter(value => {
          try {
            return validateProviderUrl(value).protocol === 'https:';
          } catch {
            return false;
          }
        }),
    ),
  ];
};

export const parseM3u = (input: string): ParsedM3u => {
  if (typeof input !== 'string' || input.length > 15_000_000) {
    throw new Error('Playlist is empty or larger than the 15 MB safety limit');
  }

  const lines = input.replace(/^\uFEFF/, '').split(/\r?\n/);
  const header = lines.find(line => line.trim())?.trim();
  if (!header?.startsWith('#EXTM3U')) {
    throw new Error('Playlist does not start with #EXTM3U');
  }

  const epgUrls = parseEpgUrls(header);
  const entries: M3uEntry[] = [];
  let pending:
    | {
        id: string;
        name: string;
        logo?: string;
        groupTitle?: string;
        userAgent?: string;
        referrer?: string;
      }
    | undefined;
  let rejectedEntries = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (line.startsWith('#EXTINF:')) {
      const info = line.slice('#EXTINF:'.length);
      const comma = findUnquotedComma(info);
      if (comma < 0) {
        pending = undefined;
        rejectedEntries += 1;
        continue;
      }

      const metadata = info.slice(0, comma);
      const name = info.slice(comma + 1).trim();
      pending = {
        id: attribute(metadata, 'tvg-id')?.trim() || '',
        name: name || attribute(metadata, 'tvg-name')?.trim() || 'Unnamed channel',
        logo: attribute(metadata, 'tvg-logo'),
        groupTitle: attribute(metadata, 'group-title'),
      };
      continue;
    }

    if (line.startsWith('#EXTVLCOPT:') && pending) {
      const option = line.slice('#EXTVLCOPT:'.length);
      const separator = option.indexOf('=');
      if (separator > 0) {
        const key = option.slice(0, separator).trim().toLowerCase();
        const value = option.slice(separator + 1).trim();
        if (key === 'http-user-agent') {
          pending.userAgent = value;
        } else if (key === 'http-referrer' || key === 'http-referer') {
          pending.referrer = value;
        }
      }
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    if (!pending) {
      continue;
    }

    try {
      const url = validateProviderUrl(line);
      entries.push({
        ...pending,
        id: pending.id || `${pending.name}@${url.hostname}`,
        url: url.toString(),
      });
    } catch {
      rejectedEntries += 1;
    }
    pending = undefined;
  }

  return {entries, epgUrls, rejectedEntries};
};
