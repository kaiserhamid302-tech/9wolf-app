import {mainStorage} from '../storage/StorageService';
import {LiveTVStorage} from './storageCore';

export {LiveTVStorage} from './storageCore';
export const liveTVStorage = new LiveTVStorage(mainStorage);
