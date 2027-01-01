import { PlaceSummary } from "@/types/common";
import type { LatLngLiteral } from "@googlemaps/google-maps-services-js";

/** 一覧に出す、レビュー数上位の件数 */
const TOP_COUNT = 60;
/** 1回の検索で新 Nearby Search を呼ぶ上限。最初の1回 + 4分割 × 10回。費用に直結する */
const MAX_CALLS = 41;
/** 新 Nearby Search が1回で返す最大件数。この件数ちょうどなら、まだ隠れている場所があるとみなす */
const RESULT_LIMIT = 20;
/** 一辺の半分がこれより小さくなる分割はしない（同じビルに密集している場合など） */
const MIN_HALF_SIZE = 10;
const METERS_PER_DEGREE = 111_320;

export type LocatedPlace = PlaceSummary & { location: LatLngLiteral };

/** 中心からの東西(x)・南北(y)の距離(m)と、一辺の半分の長さ(m)で表す正方形の区画 */
type Cell = { half: number; x: number; y: number };
type OpenCell = { cell: Cell; placeIds: string[] };

type SplitSearchParams = {
  center: LatLngLiteral;
  isOpen: boolean;
  /** すでに見つかっている場所 */
  knownPlaces: LocatedPlace[];
  radius: number;
  signal: AbortSignal;
  types: string[];
};

type SearchNearbyResponse = {
  places?: {
    currentOpeningHours?: { openNow?: boolean };
    displayName?: { text: string };
    id: string;
    location: { latitude: number; longitude: number };
    photos?: { name: string }[];
    rating?: number;
    userRatingCount?: number;
  }[];
};

/** 項目を増やすと課金の区分が上がることがあるため、必要な項目だけを指定する */
const FIELD_MASK = ["displayName", "id", "location", "photos", "rating", "userRatingCount"];

const toLatLng = (origin: LatLngLiteral, x: number, y: number): LatLngLiteral => ({
  lat: origin.lat + y / METERS_PER_DEGREE,
  lng: origin.lng + x / (METERS_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180)),
});

const getDistance = (a: LatLngLiteral, b: LatLngLiteral) =>
  Math.hypot(
    (a.lat - b.lat) * METERS_PER_DEGREE,
    (a.lng - b.lng) * METERS_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180)
  );

/** 区画を4分割し、検索範囲の円と重なるものだけを返す */
const splitCell = ({ half, x, y }: Cell, radius: number): Cell[] => {
  const h = half / 2;
  return [
    { half: h, x: x - h, y: y - h },
    { half: h, x: x + h, y: y - h },
    { half: h, x: x - h, y: y + h },
    { half: h, x: x + h, y: y + h },
  ].filter((cell) => Math.hypot(Math.max(Math.abs(cell.x) - h, 0), Math.max(Math.abs(cell.y) - h, 0)) < radius);
};

/**
 * エリアを4分割しながら繰り返し検索し、レビュー数の上位を集める。
 *
 * Google の API はレビュー数順に並べられず、1回の件数にも上限があるため、上限に達した区画だけを細かく分けて調べ直す。
 * 途中で失敗した場合（1日の割り当て超過など）も、そこまでに見つかった場所から上位を返す。
 */
export const splitSearch = async ({ center, isOpen, knownPlaces, radius, signal, types }: SplitSearchParams) => {
  const found = new Map(knownPlaces.map((place) => [place.placeId, place]));
  const fieldMask = (isOpen ? [...FIELD_MASK, "currentOpeningHours.openNow"] : FIELD_MASK)
    .map((field) => `places.${field}`)
    .join(",");
  let calls = 0;
  let openCells: OpenCell[] = [];
  let hasUnexplored = false;

  const getTopPlaces = () => [...found.values()].sort((a, b) => b.ratingTotal - a.ratingTotal).slice(0, TOP_COUNT);

  const searchCell = async (cell: Cell, searchRadius: number) => {
    calls++;
    const { lat, lng } = toLatLng(center, cell.x, cell.y);
    const response = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
      body: JSON.stringify({
        ...(types.length > 0 && { includedTypes: types }),
        languageCode: "ja",
        locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: searchRadius } },
        maxResultCount: RESULT_LIMIT,
        rankPreference: "POPULARITY",
      }),
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY || "",
        "X-Goog-FieldMask": fieldMask,
      },
      method: "POST",
      signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    const { places = [] }: SearchNearbyResponse = await response.json();

    for (const place of places) {
      const location = { lat: place.location.latitude, lng: place.location.longitude };
      const isTarget = getDistance(center, location) <= radius && (!isOpen || place.currentOpeningHours?.openNow);
      // 取得済みの場所は、表示中の写真を読み込み直さないよう元のまま残す
      if (isTarget && !found.has(place.id)) {
        found.set(place.id, {
          location,
          name: place.displayName?.text ?? "",
          photoReference: place.photos?.[0]?.name,
          placeId: place.id,
          rating: place.rating ?? 0,
          ratingTotal: place.userRatingCount ?? 0,
        });
      }
    }

    if (places.length < RESULT_LIMIT) {
      return;
    }
    if (cell.half / 2 < MIN_HALF_SIZE) {
      hasUnexplored = true;
      return;
    }
    openCells.push({ cell, placeIds: places.map((place) => place.id) });
  };

  try {
    await searchCell({ half: radius, x: 0, y: 0 }, radius);

    while (openCells.length > 0) {
      signal.throwIfAborted();
      const topIds = new Set(getTopPlaces().map((place) => place.placeId));
      // 人気順の下位にもレビュー数上位の場所が混ざる区画ほど、隠れた上位の場所が残っている見込みが高い
      const getScore = ({ placeIds }: OpenCell) => placeIds.slice(-10).filter((id) => topIds.has(id)).length;
      const next = openCells.reduce((best, cell) => (getScore(cell) > getScore(best) ? cell : best));
      const children = splitCell(next.cell, radius);
      if (calls + children.length > MAX_CALLS) {
        break;
      }

      openCells = openCells.filter((cell) => cell !== next);
      // 正方形の区画をすべて覆うため、外接円の半径で検索する
      const results = await Promise.allSettled(children.map((cell) => searchCell(cell, cell.half * Math.SQRT2)));
      const failure = results.find((result) => result.status === "rejected");
      if (failure) {
        throw failure.reason;
      }
    }
  } catch (error) {
    hasUnexplored = true;
    if (!signal.aborted) {
      console.error(`splitSearch failed after ${calls} calls: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }

  return { hasUnexplored: hasUnexplored || openCells.length > 0, places: getTopPlaces() };
};
