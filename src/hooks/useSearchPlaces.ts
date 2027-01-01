import { NearbySearchChunk, PlaceSummary, SearchParams } from "@/types/common";
import { LatLngLiteral } from "@googlemaps/google-maps-services-js";
import { useMemo, useState } from "react";
import useSWRImmutable from "swr/immutable";

type SearchResult = {
  /** 場所が多く、調べきれていない範囲が残っている */
  hasUnexplored: boolean;
  /** 途中で失敗し、一部の結果しか取得できていない */
  isPartial: boolean;
  places: PlaceSummary[];
};

const getUrl = ({ distance, genre, isOpen, keyword }: SearchParams, latLng?: LatLngLiteral) => {
  if (!latLng) {
    return null;
  }
  const params = new URLSearchParams();
  if (keyword) {
    params.append("keyword", keyword);
  }
  if (genre) {
    params.append("genre", genre);
  }
  if (isOpen) {
    params.append("isOpen", "true");
  }
  return `/api/nearbySearch/${latLng.lat}/${latLng.lng}/${distance}?${params}`;
};

/** NDJSON を読み進め、行が届くたびにそこまでの結果を onProgress に渡す */
const fetchPlaces = async (url: string, onProgress: (places: PlaceSummary[]) => void): Promise<SearchResult> => {
  let hasUnexplored = false;
  const placesById = new Map<string, PlaceSummary>();
  const toResult = (isPartial: boolean) => ({ hasUnexplored, isPartial, places: Array.from(placesById.values()) });

  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) {
      throw new Error(`nearbySearch failed: ${response.status}`);
    }

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const lines = (buffer + value).split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const chunk: NearbySearchChunk = JSON.parse(line);
        if ("error" in chunk) {
          throw new Error("nearbySearch failed");
        }
        if ("hasUnexplored" in chunk) {
          hasUnexplored = chunk.hasUnexplored;
          if (!chunk.topPlaces) {
            continue;
          }
          placesById.clear();
        }
        const places = "places" in chunk ? chunk.places : chunk.topPlaces;
        places?.forEach((place) => placesById.set(place.placeId, place));
      }
      if (lines.length > 0 && placesById.size > 0) {
        onProgress(toResult(false).places);
      }
    }
    return toResult(false);
  } catch {
    // 表示済みの結果は捨てない
    if (placesById.size > 0) {
      return toResult(true);
    }
    throw new Error("検索中にエラーが発生しました。しばらくしてからもう一度お試しください。");
  }
};

/** レビュー数の閾値ごとに場所を分類する */
const categorizePlaces = (places: PlaceSummary[]) => {
  const sorted = [...places].sort((a, b) => b.ratingTotal - a.ratingTotal);

  const filterByRange = (min: number, max: number) =>
    sorted.filter((place) => place.ratingTotal > 0 && place.ratingTotal >= min && place.ratingTotal < max);

  return {
    placesOver100: filterByRange(100, 300),
    placesOver1000: filterByRange(1000, 5000),
    placesOver10000: filterByRange(10000, Number.MAX_SAFE_INTEGER),
    placesOver300: filterByRange(300, 500),
    placesOver50: filterByRange(50, 100),
    placesOver500: filterByRange(500, 1000),
    placesOver5000: filterByRange(5000, 10000),
    placesUnder50: filterByRange(0, 50),
  };
};

/** 検索条件、緯度経度から場所を取得する。結果は届いた分から順に反映される */
export const useSearchPlaces = (searchParams: SearchParams, latLng?: LatLngLiteral) => {
  const [progress, setProgress] = useState<{ places: PlaceSummary[]; url: string }>();
  const url = getUrl(searchParams, latLng);

  // 同じ条件に戻ったときはブラウザのメモリにある結果をそのまま使い、再検索しない
  const { data, error } = useSWRImmutable<SearchResult, Error>(
    url,
    (key: string) => fetchPlaces(key, (places) => setProgress({ places, url: key })),
    { shouldRetryOnError: false }
  );

  const places = data?.places ?? (progress && progress.url === url ? progress.places : undefined);
  const categorized = useMemo(() => places && categorizePlaces(places), [places]);

  return {
    data: categorized,
    error,
    hasUnexplored: data?.hasUnexplored ?? false,
    isEmpty: data?.places.length === 0,
    isLoadingMore: !data && !error,
    isPartial: data?.isPartial ?? false,
  };
};
