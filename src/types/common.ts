import type { LatLngLiteral } from "@googlemaps/google-maps-services-js";

/** 場所の入力欄で「現在地」を表す値 */
export const CURRENT_LOCATION = "現在地";

export type SearchParams = {
  distance: number;
  genre: string;
  isOpen: boolean;
  keyword: string;
  place: string;
};

export type StationResponse = {
  response: {
    error?: string;
    station?: {
      line: string;
      name: string;
      next: string;
      postal: string;
      prefecture: string;
      prev: string;
      x: number;
      y: number;
    }[];
  };
};

/** 場所名を解決した結果 */
export type ResolvedPlace =
  | { latLng: LatLngLiteral; place: string; status: "found" }
  | { place: string; status: "currentLocation" | "error" | "notFound" };

/** 検索結果の一覧で使う項目だけに絞った場所 */
export type PlaceSummary = {
  name: string;
  photoReference?: string;
  placeId: string;
  rating: number;
  ratingTotal: number;
};

/** `/api/nearbySearch` が1行ずつ返す NDJSON の型 */
export type NearbySearchChunk =
  | { error: true }
  | { places: PlaceSummary[] }
  | {
      /** 場所が多く、調べきれていない範囲が残っている */
      hasUnexplored: boolean;
      /** 分割検索で確定した上位の場所。それまでの結果をすべて置き換える */
      topPlaces?: PlaceSummary[];
    };
