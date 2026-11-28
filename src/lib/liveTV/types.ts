export interface LiveTVStream {
  title: string;
  url: string;
  quality?: string;
  labels: string[];
  verified: boolean;
}

export interface LiveTVChannel {
  id: string;
  metadataId: string;
  name: string;
  logo?: string;
  countryCode?: string;
  countryName: string;
  categoryIds: string[];
  categories: string[];
  languageCodes: string[];
  languages: string[];
  website?: string;
  isNsfw: boolean;
  streams: LiveTVStream[];
  epgId?: string;
}

export interface EpgProgramme {
  title: string;
  description?: string;
  category?: string;
  start: number;
  stop: number;
}
