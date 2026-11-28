import {fetchLiveTVCatalog} from '../src/lib/liveTV/catalog';
import {getEpgForChannel} from '../src/lib/liveTV/epg';

const networkIntegration = process.env.RUN_LIVE_TV_NETWORK_TESTS
  ? describe
  : describe.skip;

networkIntegration('Live TV public network integration', () => {
  jest.setTimeout(120_000);

  it('loads the public catalogue and matching EPG while keeping playback disabled', async () => {
    const catalog = await fetchLiveTVCatalog();
    const channel = catalog.channels.find(
      item => item.id === 'AlJazeera.qa@English',
    );
    expect(channel).toBeDefined();
    expect(channel?.streams.length).toBeGreaterThan(0);
    expect(channel?.streams.every(item => !item.verified)).toBe(true);

    const programmes = await getEpgForChannel(
      channel!.epgId!,
      catalog.epgUrls,
    );
    expect(programmes.length).toBeGreaterThan(0);
  });
});
