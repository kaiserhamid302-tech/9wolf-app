import type {Stream} from '../providers/types';
import {validateProviderUrl} from '../sandbox/urlGuard';
import {isReviewedStream} from './verifiedStreams';

export const createReviewedLiveStream = (
  channelId: string,
  value: string,
): Stream => {
  const url = validateProviderUrl(value);
  if (url.protocol !== 'https:') {
    throw new Error('Live TV streams must use HTTPS');
  }
  if (!isReviewedStream(channelId, url.toString())) {
    throw new Error('This Live TV source is not approved for playback');
  }
  return {
    server: 'Live TV',
    link: url.toString(),
    type: 'm3u8',
  };
};
