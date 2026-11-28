import {validateProviderUrl} from '../sandbox/urlGuard';
import {parseM3u} from './m3u';
import {isReviewedStream} from './verifiedStreams';
import type {LiveTVChannel, LiveTVStream} from './types';

const IPTV_API = 'https://iptv-org.github.io/api';
const IPTV_PLAYLIST = 'https://iptv-org.github.io/iptv/index.m3u';
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_JSON_BYTES = 12_000_000;

interface ChannelData {
  id: string;
  name: string;
  country?: string | null;
  categories?: string[];
  is_nsfw?: boolean;
  website?: string | null;
}

interface StreamData {
  channel?: string | null;
  feed?: string | null;
  title?: string;
  url: string;
  quality?: string | null;
  labels?: string[];
  referrer?: string | null;
  user_agent?: string | null;
}

interface FeedData {
  channel: string;
  id: string;
  languages?: string[];
}

interface CountryData {
  code: string;
  name: string;
}

interface CategoryData {
  id: string;
  name: string;
}

interface LanguageData {
  code: string;
  name: string;
}

interface LogoData {
  channel: string;
  feed?: string | null;
  in_use?: boolean;
  width?: number;
  url: string;
}

export interface LiveTVCatalog {
  channels: LiveTVChannel[];
  warnings: string[];
  rejectedEntries: number;
  epgUrls: string[];
}

const fetchText = async (url: string, maxBytes: number): Promise<string> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {signal: controller.signal});
    if (!response.ok) {
      throw new Error(`${url} returned HTTP ${response.status}`);
    }
    const advertisedLength = Number(response.headers.get('content-length'));
    if (advertisedLength > maxBytes) {
      throw new Error(`${url} exceeded the ${maxBytes} byte size limit`);
    }
    const text = await response.text();
    if (text.length > maxBytes) {
      throw new Error(`${url} exceeded the ${maxBytes} byte size limit`);
    }
    return text;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Timed out while loading ${url}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const fetchArray = async <T>(url: string): Promise<T[]> => {
  const text = await fetchText(url, MAX_JSON_BYTES);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${url} did not return valid JSON`);
  }
  if (!Array.isArray(value)) {
    throw new Error(`${url} did not return a JSON list`);
  }
  return value as T[];
};

const safeHttpsUrl = (value?: string | null): string | undefined => {
  if (!value) {
    return undefined;
  }
  try {
    const url = validateProviderUrl(value);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
};

const channelIdFromTvgId = (id: string): {channelId: string; feedId?: string} => {
  const separator = id.indexOf('@');
  return separator < 0
    ? {channelId: id}
    : {channelId: id.slice(0, separator), feedId: id.slice(separator + 1)};
};

export const fetchLiveTVCatalog = async (): Promise<LiveTVCatalog> => {
  const [playlistText, channels, streams, feeds, countries, categories, languages] =
    await Promise.all([
      fetchText(IPTV_PLAYLIST, 15_000_000),
      fetchArray<ChannelData>(`${IPTV_API}/channels.json`),
      fetchArray<StreamData>(`${IPTV_API}/streams.json`),
      fetchArray<FeedData>(`${IPTV_API}/feeds.json`),
      fetchArray<CountryData>(`${IPTV_API}/countries.json`),
      fetchArray<CategoryData>(`${IPTV_API}/categories.json`),
      fetchArray<LanguageData>(`${IPTV_API}/languages.json`),
    ]);

  const warnings: string[] = [];
  let logos: LogoData[] = [];
  try {
    logos = await fetchArray<LogoData>(`${IPTV_API}/logos.json`);
  } catch (error) {
    warnings.push(
      `Channel logo directory unavailable: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  const playlist = parseM3u(playlistText);
  const channelById = new Map(channels.map(channel => [channel.id, channel]));
  const countryByCode = new Map(countries.map(country => [country.code, country.name]));
  const categoryById = new Map(categories.map(category => [category.id, category.name]));
  const languageByCode = new Map(languages.map(language => [language.code, language.name]));
  const streamByUrl = new Map(streams.map(stream => [stream.url, stream]));
  const feedById = new Map(
    feeds.map(feed => [`${feed.channel}@${feed.id}`, feed]),
  );
  const logosByChannel = new Map<string, LogoData[]>();
  for (const logo of logos) {
    const current = logosByChannel.get(logo.channel) || [];
    current.push(logo);
    logosByChannel.set(logo.channel, current);
  }

  const grouped = new Map<string, LiveTVChannel>();
  for (const entry of playlist.entries) {
    const {channelId: metadataId, feedId} = channelIdFromTvgId(entry.id);
    const metadata = channelById.get(metadataId);
    if (metadata?.is_nsfw) {
      continue;
    }

    const groupId = entry.id || `${entry.name}@${new URL(entry.url).hostname}`;
    const channelCategories = metadata?.categories || [];
    const feed = feedId ? feedById.get(`${metadataId}@${feedId}`) : undefined;
    const languageCodes = [...new Set(feed?.languages || [])];
    const logo =
      safeHttpsUrl(entry.logo) ||
      safeHttpsUrl(
        (logosByChannel.get(metadataId) || [])
          .filter(item => item.in_use)
          .sort((left, right) => (right.width || 0) - (left.width || 0))[0]?.url,
      );
    const website = safeHttpsUrl(metadata?.website);
    const existing = grouped.get(groupId);
    const apiStream = streamByUrl.get(entry.url);
    const stream: LiveTVStream = {
      title: apiStream?.title || entry.name,
      url: entry.url,
      quality: apiStream?.quality || undefined,
      labels: apiStream?.labels || [],
      verified: isReviewedStream(entry.id, entry.url),
    };

    if (existing) {
      if (!existing.streams.some(item => item.url === stream.url)) {
        existing.streams.push(stream);
      }
      continue;
    }

    grouped.set(groupId, {
      id: groupId,
      metadataId,
      name: entry.name,
      logo,
      countryCode: metadata?.country || undefined,
      countryName: metadata?.country
        ? countryByCode.get(metadata.country) || metadata.country
        : 'Unknown country',
      categoryIds: channelCategories.length
        ? channelCategories
        : entry.groupTitle
          ? [entry.groupTitle.toLowerCase().replace(/\s+/g, '-')]
          : [],
      categories: channelCategories.length
        ? channelCategories.map(id => categoryById.get(id) || id)
        : entry.groupTitle
          ? [entry.groupTitle]
          : [],
      languageCodes,
      languages: languageCodes.map(code => languageByCode.get(code) || code),
      website,
      isNsfw: Boolean(metadata?.is_nsfw),
      streams: [stream],
      epgId: entry.id || undefined,
    });
  }

  const channelList = [...grouped.values()].sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  if (!channelList.length) {
    throw new Error('The IPTV playlist loaded but contained no usable channels');
  }

  return {
    channels: channelList,
    warnings,
    rejectedEntries: playlist.rejectedEntries,
    epgUrls: playlist.epgUrls,
  };
};
