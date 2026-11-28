import {parseGuideIndex, parseXmlTv, parseXmlTvDate} from '../src/lib/liveTV/epg';
import {fetchLiveTVCatalog} from '../src/lib/liveTV/catalog';
import {parseM3u} from '../src/lib/liveTV/m3u';
import {LiveTVStorage} from '../src/lib/liveTV/storageCore';
import {createReviewedLiveStream} from '../src/lib/liveTV/stream';

describe('Live TV playlist parsing', () => {
  it('reads channel metadata, stream headers, and EPG sources', () => {
    const playlist = [
      '#EXTM3U x-tvg-url="https://guide.example/guide.xml.gz, http://localhost/guide.xml"',
      '#EXTINF:-1 tvg-id="AlJazeera.qa@English" tvg-logo="https://logo.example/a.png" group-title="News",Al Jazeera, English',
      '#EXTVLCOPT:http-user-agent=Player/1.0',
      '#EXTVLCOPT:http-referrer=https://www.example.com/',
      'https://stream.example/live/index.m3u8',
    ].join('\n');

    const parsed = parseM3u(playlist);
    expect(parsed.epgUrls).toEqual(['https://guide.example/guide.xml.gz']);
    expect(parsed.rejectedEntries).toBe(0);
    expect(parsed.entries).toEqual([
      {
        id: 'AlJazeera.qa@English',
        name: 'Al Jazeera, English',
        logo: 'https://logo.example/a.png',
        groupTitle: 'News',
        userAgent: 'Player/1.0',
        referrer: 'https://www.example.com/',
        url: 'https://stream.example/live/index.m3u8',
      },
    ]);
  });

  it('rejects private stream hosts and malformed playlist headers', () => {
    const parsed = parseM3u(
      '#EXTM3U\n#EXTINF:-1 tvg-id="Local",Local TV\nhttp://192.168.1.8/live.m3u8',
    );
    expect(parsed.entries).toHaveLength(0);
    expect(parsed.rejectedEntries).toBe(1);
    expect(() => parseM3u('not a playlist')).toThrow('#EXTM3U');
  });
});

describe('Live TV public catalogue merge', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('merges public metadata, hides NSFW channels, and leaves unlicensed URLs disabled', async () => {
    const mainStream = 'https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8';
    const otherStream = 'https://streams.example/live.m3u8';
    const dataByUrl: Record<string, string> = {
      'https://iptv-org.github.io/iptv/index.m3u': [
        '#EXTM3U',
        '#EXTINF:-1 tvg-id="AlJazeera.qa@English" tvg-logo="https://logos.example/aje.png" group-title="News",Al Jazeera English',
        mainStream,
        '#EXTINF:-1 tvg-id="TestChannel@English" group-title="General",Test Channel',
        otherStream,
        '#EXTINF:-1 tvg-id="AdultChannel@English",Adult Channel',
        'https://streams.example/adult.m3u8',
      ].join('\n'),
      'https://iptv-org.github.io/api/channels.json': JSON.stringify([
        {
          id: 'AlJazeera.qa',
          name: 'Al Jazeera English',
          country: 'QA',
          categories: ['news'],
          website: 'https://www.aljazeera.com/live',
        },
        {id: 'TestChannel', name: 'Test Channel'},
        {id: 'AdultChannel', name: 'Adult Channel', is_nsfw: true},
      ]),
      'https://iptv-org.github.io/api/streams.json': JSON.stringify([
        {channel: 'AlJazeera.qa', url: mainStream, quality: '1080p'},
        {channel: 'TestChannel', url: otherStream},
      ]),
      'https://iptv-org.github.io/api/feeds.json': JSON.stringify([
        {
          channel: 'AlJazeera.qa',
          id: 'English',
          languages: ['eng'],
        },
      ]),
      'https://iptv-org.github.io/api/countries.json': JSON.stringify([
        {code: 'QA', name: 'Qatar'},
      ]),
      'https://iptv-org.github.io/api/categories.json': JSON.stringify([
        {id: 'news', name: 'News'},
      ]),
      'https://iptv-org.github.io/api/languages.json': JSON.stringify([
        {code: 'eng', name: 'English'},
      ]),
      'https://iptv-org.github.io/api/logos.json': JSON.stringify([
        {
          channel: 'AlJazeera.qa',
          url: 'https://logos.example/aje-api.png',
          in_use: true,
          width: 320,
        },
      ]),
    };

    global.fetch = jest.fn(async input => {
      const text = dataByUrl[String(input)];
      if (!text) {
        throw new Error(`Unexpected URL: ${String(input)}`);
      }
      return {
        ok: true,
        status: 200,
        headers: {get: () => String(text.length)},
        text: async () => text,
      } as Response;
    });

    const catalog = await fetchLiveTVCatalog();
    expect(catalog.rejectedEntries).toBe(0);
    expect(catalog.channels).toHaveLength(2);
    expect(catalog.channels[0]).toMatchObject({
      id: 'AlJazeera.qa@English',
      countryName: 'Qatar',
      categories: ['News'],
      languages: ['English'],
      logo: 'https://logos.example/aje.png',
      streams: [{quality: '1080p', verified: false}],
    });
    expect(catalog.channels[1].streams[0].verified).toBe(false);
  });
});

describe('XMLTV guide parsing', () => {
  const now = Date.UTC(2026, 10, 28, 11, 30);

  it('parses current and next programmes with XML entities and time zones', () => {
    const xml = `<?xml version="1.0"?><tv date="20261128100000 +0000">
      <channel id="AlJazeera.qa@English"><display-name>Al Jazeera</display-name></channel>
      <programme start="20261128110000 +0000" stop="20261128120000 +0000" channel="AlJazeera.qa@English">
        <title lang="en">News &amp; Analysis</title><desc>World &lt;now&gt;.</desc><category>News</category>
      </programme>
      <programme start="20261128120000 +0000" stop="20261128130000 +0000" channel="AlJazeera.qa@English">
        <title>Next show</title>
      </programme>
    </tv>`;

    const programmes = parseXmlTv(xml, now).get('AlJazeera.qa@English');
    expect(programmes).toHaveLength(2);
    expect(programmes?.[0]).toMatchObject({
      title: 'News & Analysis',
      description: 'World <now>.',
      category: 'News',
      start: Date.UTC(2026, 10, 28, 11),
      stop: Date.UTC(2026, 10, 28, 12),
    });
    expect(programmes?.[1].title).toBe('Next show');
  });

  it('does not show schedules older than two days and parses offsets', () => {
    const stale = '<tv date="20261125000000"><programme start="20261125000000" stop="20261125010000" channel="old"><title>Old</title></programme></tv>';
    expect(parseXmlTv(stale, now).size).toBe(0);
    expect(parseXmlTvDate('20261128060000 +0600')).toBe(
      Date.UTC(2026, 10, 28, 0),
    );
  });

  it('uses only live guide links from the EPG repository index', () => {
    const index = `<table>
      <tr><td>broadcastatlas.com</td><td>🟢</td><td><a href="https://broadcastatlas.com/guide.xml">XML</a></td></tr>
      <tr><td>bad.example</td><td>🟢</td><td><a href="https://bad.example/guide.xml">XML</a></td></tr>
      <tr><td>worker-9dd4.onrender.com</td><td>🔴</td><td><a href="https://worker-9dd4.onrender.com/guide.xml">XML</a></td></tr>
    </table>`;
    expect(parseGuideIndex(index)).toEqual([
      'https://broadcastatlas.com/guide.xml',
    ]);
  });
});

describe('Live TV local library storage', () => {
  const makeStorage = () => {
    const values = new Map<string, unknown>();
    return {
      getArray<T>(key: string): T[] | undefined {
        return values.get(key) as T[] | undefined;
      },
      setArray<T>(key: string, value: T[]): void {
        values.set(key, value);
      },
    };
  };

  it('toggles favorites and moves recently watched channels to the front', () => {
    const store = new LiveTVStorage(makeStorage());
    expect(store.toggleFavorite('AlJazeera.qa@English')).toEqual([
      'AlJazeera.qa@English',
    ]);
    expect(store.toggleFavorite('AlJazeera.qa@English')).toEqual([]);
    store.recordRecent('ABCNews.au@Sydney');
    store.recordRecent('AlJazeera.qa@English');
    expect(store.recordRecent('ABCNews.au@Sydney')).toEqual([
      'ABCNews.au@Sydney',
      'AlJazeera.qa@English',
    ]);
  });
});

describe('rights-checked Live TV player handoff', () => {
  it('rejects publicly reachable sources without confirmed playback rights', () => {
    expect(() =>
      createReviewedLiveStream(
        'AlJazeera.qa@English',
        'https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8',
      ),
    ).toThrow('not approved');
    expect(() =>
      createReviewedLiveStream(
        'ABCNews.au@Sydney',
        'https://abc-news-dmd-streams-1.akamaized.net/out/v1/701126012d044971b3fa89406a440133/index.m3u8',
      ),
    ).toThrow('not approved');
  });

  it('rejects unreviewed, HTTP, and private stream URLs', () => {
    expect(() =>
      createReviewedLiveStream(
        'AlJazeera.qa@English',
        'https://unreviewed.example/live.m3u8',
      ),
    ).toThrow('not approved');
    expect(() =>
      createReviewedLiveStream(
        'AlJazeera.qa@English',
        'http://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8',
      ),
    ).toThrow('HTTPS');
    expect(() =>
      createReviewedLiveStream(
        'AlJazeera.qa@English',
        'https://127.0.0.1/live.m3u8',
      ),
    ).toThrow();
  });
});
