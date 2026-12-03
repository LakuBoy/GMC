// Shapes shared by the server and the browser. Types only: nothing here exists when the app runs.

export type Category = 'restaurants' | 'hotels' | 'attractions';
export type AspectId = 'service' | 'food' | 'value' | 'cleanliness';
export type FeatureId = 'wifi' | 'wheelchair' | 'takeaway' | 'outdoor' | 'cards' | 'delivery';

// A fact from OpenStreetMap is true, or null when the map does not say.
export type Features = Record<FeatureId, true | null>;

export interface Place {
  id: string; // OpenStreetMap id, such as node/123
  category: Category;
  name: string;
  kind: string;
  lat: number;
  lng: number;
  cuisine: string | null;
  stars: string | null;
  phone: string | null;
  website: string | null;
  hours: string | null;
  features: Features;
  lacks?: FeatureId[]; // what the map says the place does not have
  exhibit?: boolean; // one animal's enclosure, not somewhere to go by itself
  charge: string | null;
  address: string | null;
}

export interface Price {
  amount: number;
  currency: string;
}
export type Rates = Record<string, number>;
export type CurrencyChoice = 'ugx' | 'usd' | 'both';

export interface RatesInfo {
  rates: Rates;
  stale: boolean;
  updated: string | null;
}

export interface OpenStatus {
  state: 'open' | 'closed' | 'unknown';
  label: string;
  soon?: boolean;
}

// A place as the list shows it.
export type ListPlace = Place & {
  km: number;
  summary?: Summary;
  status: OpenStatus;
  price: Price | null;
  fit?: { match: string[]; unknown: string[] }; // only while an "Ask" answer is shown
};

export type Tally = Record<string, { yes: number; no: number }>;

// A time is a Date on the server and a string once it has been sent to the browser.
export type Time = string | Date;

export interface Summary {
  rating: number | null; // null when there is no visible review
  count: number;
  aspects: Partial<Record<AspectId, { rating: number; count: number }>>;
  lastOpenAt: Time | null;
  goneCount: number;
  facts: string[];
  tally: Tally;
}

export interface Favorite {
  placeId: string;
  name: string;
  category: Category;
  kind: string | null;
  lat: number;
  lng: number;
}

export interface SavedList {
  id: number;
  name: string;
  placeIds: string[];
}

export interface Photo {
  id: number;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  hidden: boolean;
}

export type Aspects = Partial<Record<AspectId, number>>;

export interface Review {
  id: number;
  mine: boolean;
  author: string;
  rating: number;
  aspects: Aspects;
  body: string;
  updatedAt: Time;
  hidden: boolean;
  photos: Photo[];
}

export type ConfirmStatus = 'open' | 'gone';

export interface PlaceCommunity {
  photosEnabled: boolean;
  summary: Summary | null;
  reviews: Review[];
  mine: { status: ConfirmStatus | null; facts: Record<string, boolean> };
}

export interface ReportedItem {
  id: number;
  author: string;
  placeId: string;
  reports: number;
  reasons: string[];
  hidden: boolean;
}
export type ReportedReview = ReportedItem & { rating: number; body: string };
export type ReportedPhoto = ReportedItem & { url: string; thumbUrl: string };
export interface Reports {
  reviews: ReportedReview[];
  photos: ReportedPhoto[];
}

export interface FileTotals {
  count: number;
  bytes: number;
}

// What the browser knows about the signed-in person.
export interface SessionUser {
  id: number;
  email: string;
  name: string;
  admin?: boolean; // only shows the menu link: the server checks again
}
