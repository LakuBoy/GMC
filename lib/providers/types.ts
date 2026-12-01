// What every outside data source takes and returns. Types only.
export interface PlaceQuery {
  name: string;
  lat: number;
  lng: number;
}

export interface ProviderDetails {
  rating: number | null;
  ratingCount: number | null;
  photos: string[];
  priceLevel: number | null;
  source: string;
  license: string;
}

export interface Provider {
  name: string;
  details(place: PlaceQuery): Promise<ProviderDetails | null>;
}
