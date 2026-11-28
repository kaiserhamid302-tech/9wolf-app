import {validateProviderUrl} from '../sandbox/urlGuard';
import type {EpgProgramme} from './types';

const GUIDES_INDEX_URL =
  'https://raw.githubusercontent.com/iptv-org/epg/master/GUIDES.md';
const ALLOWED_GUIDE_HOSTS = new Set([
  'broadcastatlas.com',
  'worker-9dd4.onrender.com',
]);
const GUIDE_CACHE_MS = 60 * 60 * 1000;
const MAX_GUIDE_LENGTH = 15_000_000;

type GuideIndex = Map<string, EpgProgramme[]>;
let cachedGuideIndex: {loadedAt: number; programmes: GuideIndex} | undefined;
let cachedGuideUrls: {expiresAt: number; urls: string[]} | undefined;

const xmlAttribute = (attributes: string, key: string): string | undefined => {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = attributes.match(
    new RegExp(`(?:^|\\s)${escapedKey}=(?:"([^"]*)"|'([^']*)')`, 'i'),
  );
  return match?.[1] ?? match?.[2] ?? undefined;
};

const decodeXml = (value: string): string =>
  value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([a-f\d]+);/gi, (_match, code: string) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&#(\d+);/g, (_match, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();

export const parseXmlTvDate = (value?: string): number | undefined => {
  if (!value) {
    return undefined;
  }
  const match = value
    .trim()
    .match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?\s*([+-]\d{4}|Z)?$/);
  if (!match) {
    return undefined;
  }

  const [, year, month, day, hour = '00', minute = '00', second = '00', zone] =
    match;
  let timestamp = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  if (zone && zone !== 'Z') {
    const offsetHours = Number(zone.slice(1, 3));
    const offsetMinutes = Number(zone.slice(3, 5));
    const offset =
      (offsetHours * 60 + offsetMinutes) * 60_000 * (zone[0] === '+' ? 1 : -1);
    timestamp -= offset;
  }
  return Number.isFinite(timestamp) ? timestamp : undefined;
};

const firstTagText = (xml: string, tag: string): string | undefined => {
  const match = xml.match(
    new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'),
  );
  return match?.[1] ? decodeXml(match[1]) : undefined;
};

export const parseXmlTv = (
  xml: string,
  now = Date.now(),
): GuideIndex => {
  if (xml.length > MAX_GUIDE_LENGTH) {
    throw new Error('EPG guide exceeded the 15 MB safety limit');
  }
  const tvTag = xml.match(/<tv\b([^>]*)>/i)?.[1] || '';
  const guideDate = parseXmlTvDate(xmlAttribute(tvTag, 'date'));
  if (guideDate && guideDate < now - 48 * 60 * 60 * 1000) {
    return new Map();
  }

  const results = new Map<string, EpgProgramme[]>();
  const programmePattern = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
  for (const match of xml.matchAll(programmePattern)) {
    const attrs = match[1];
    const body = match[2];
    const channel = xmlAttribute(attrs, 'channel');
    const start = parseXmlTvDate(xmlAttribute(attrs, 'start'));
    const stop = parseXmlTvDate(xmlAttribute(attrs, 'stop'));
    if (!channel || start === undefined || stop === undefined || stop <= now) {
      continue;
    }
    if (start > now + 24 * 60 * 60 * 1000) {
      continue;
    }

    const title = firstTagText(body, 'title');
    if (!title) {
      continue;
    }
    const programme: EpgProgramme = {
      title,
      description: firstTagText(body, 'desc'),
      category: firstTagText(body, 'category'),
      start,
      stop,
    };
    const current = results.get(channel) || [];
    if (current.length < 2) {
      current.push(programme);
      results.set(channel, current);
    }
  }
  return results;
};

const normalizeAllowedGuideUrl = (value: string): string | undefined => {
  try {
    const url = validateProviderUrl(value.replace(/\.gz(?=[?#]|$)/i, ''));
    if (
      url.protocol !== 'https:' ||
      !ALLOWED_GUIDE_HOSTS.has(url.hostname) ||
      !/\/guide\.xml$/i.test(url.pathname)
    ) {
      return undefined;
    }
    return url.toString();
  } catch {
    return undefined;
  }
};

export const parseGuideIndex = (text: string): string[] => {
  const urls: string[] = [];
  for (const row of text.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowText = row[1];
    if (!rowText.includes('🟢')) {
      continue;
    }
    const link = rowText.match(/href="(https:\/\/[^"]+\/guide\.xml(?:\.gz)?)"/i)?.[1];
    if (!link) {
      continue;
    }
    const url = normalizeAllowedGuideUrl(link);
    if (url) {
      urls.push(url);
    }
  }
  return [
    ...new Set(
      urls.sort((left, right) => {
        const leftRank = left.includes('broadcastatlas.com') ? 0 : 1;
        const rightRank = right.includes('broadcastatlas.com') ? 0 : 1;
        return leftRank - rightRank;
      }),
    ),
  ];
};

const fetchWithLimit = async (url: string): Promise<string> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, {signal: controller.signal});
    if (!response.ok) {
      throw new Error(`${url} returned HTTP ${response.status}`);
    }
    const size = Number(response.headers.get('content-length'));
    if (size > MAX_GUIDE_LENGTH) {
      throw new Error(`${url} exceeded the 15 MB safety limit`);
    }
    const text = await response.text();
    if (text.length > MAX_GUIDE_LENGTH) {
      throw new Error(`${url} exceeded the 15 MB safety limit`);
    }
    return text;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Timed out while loading ${url}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

const getGuideUrls = async (): Promise<string[]> => {
  if (cachedGuideUrls && cachedGuideUrls.expiresAt > Date.now()) {
    return cachedGuideUrls.urls;
  }
  const index = await fetchWithLimit(GUIDES_INDEX_URL);
  const urls = parseGuideIndex(index);
  if (!urls.length) {
    throw new Error('The EPG repository did not list an available guide');
  }
  cachedGuideUrls = {expiresAt: Date.now() + GUIDE_CACHE_MS, urls};
  return urls;
};

const loadGuideIndex = async (
  playlistGuideUrls: string[] = [],
): Promise<GuideIndex> => {
  if (
    cachedGuideIndex &&
    Date.now() - cachedGuideIndex.loadedAt < GUIDE_CACHE_MS
  ) {
    return cachedGuideIndex.programmes;
  }

  let urls: string[] = [];
  let indexError: unknown;
  try {
    urls = await getGuideUrls();
  } catch (error) {
    indexError = error;
  }
  const allowedPlaylistUrls = playlistGuideUrls
    .map(normalizeAllowedGuideUrl)
    .filter((url): url is string => Boolean(url));
  urls = [...new Set([...urls, ...allowedPlaylistUrls])];
  if (!urls.length) {
    throw indexError instanceof Error
      ? indexError
      : new Error('No safe XMLTV guide URLs are available');
  }
  const errors: string[] = [];
  for (const url of urls) {
    try {
      const xml = await fetchWithLimit(url);
      const programmes = parseXmlTv(xml);
      if (programmes.size) {
        cachedGuideIndex = {loadedAt: Date.now(), programmes};
        return programmes;
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (errors.length === urls.length) {
    throw new Error(`All listed EPG guides failed: ${errors.join('; ')}`);
  }
  cachedGuideIndex = {loadedAt: Date.now(), programmes: new Map()};
  return cachedGuideIndex.programmes;
};

export const getEpgForChannel = async (
  channelId: string,
  playlistGuideUrls: string[] = [],
): Promise<EpgProgramme[]> => {
  if (!channelId) {
    return [];
  }
  const programmes = await loadGuideIndex(playlistGuideUrls);
  return programmes.get(channelId) || [];
};
