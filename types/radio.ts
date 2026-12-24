export interface RadioSourceVariant {
  bitrateKbps: number;
  codec?: string;
}

export interface RadioSource {
  src: string;
  type?: string;
  source?: string;
  label?: string;
  proxied?: boolean;
  bitrateKbps?: number;
  codec?: string;
  variants?: RadioSourceVariant[];
}

export interface RadioStationOption {
  id: string;
  title: string;
  image: string;
  url?: string;
}

export interface RadioCatalogEntry {
  title: string;
  description?: string;
  /** Public station homepage as reported by the geographic catalog. */
  url?: string;
  type?: string;
  /** Optional catalog-reported values; not live-verified stream measurements. */
  codec?: string;
  bitrate?: number;
  category?: string;
  language?: string;
  cros?: boolean;
  stream: string;
  streams?: { url: string; type?: string; cros?: boolean; source?: string; label?: string }[];
  stream_alternative?: string;
  features?: string;
  schedule?: string | boolean;
  favorite?: boolean;
}

export interface PlaybackStation extends RadioStationOption {
  url: string;
  area: string;
  country: string;
  countryKey: string;
  schedule: string;
  sources: RadioSource[];
}

export interface RadioTrack {
  track_title: string;
  track_artist: string;
  track_image: string;
  track_played: number;
}

export interface RadioProgram {
  encodeId?: string;
  startTime?: number;
  endTime?: number;
  title?: string;
  description?: string;
}

export interface RadioMedia {
  title: string;
  artists: string;
  hasLyric?: boolean;
  encodeId: string;
  thumbnail?: string;
}

export interface RadioSong {
  encodeId: string;
  currentMedia?: RadioMedia;
  nextMedia?: RadioMedia;
  thumbnail?: string;
}

