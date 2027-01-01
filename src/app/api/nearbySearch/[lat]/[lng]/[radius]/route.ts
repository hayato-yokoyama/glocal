import { LocatedPlace, splitSearch } from "@/lib/splitSearch";
import { NearbySearchChunk, PlaceSummary } from "@/types/common";
import { Client, Language, PlaceData } from "@googlemaps/google-maps-services-js";
import { Effect, Option, Stream } from "effect";
import { NextRequest } from "next/server";

const client = new Client({});

const FOOD_GROUP_TYPES = ["restaurant", "cafe", "bar", "bakery"] as const;

/**
 * 実際の NearbySearch API の代わりに `src/mocks/nearbySearch.json` を返すかどうか。
 * `.env.local` で `USE_MOCK_NEARBY_SEARCH=true` を指定したときだけ有効になる。
 * 未指定なら開発環境でも実 API を叩くため、ジャンル分岐や重複排除がそのまま動作する。
 */
const useMockNearbySearch = process.env.USE_MOCK_NEARBY_SEARCH === "true";

type SearchCondition = {
  isOpen: string | null;
  keyword: string | null;
  type: string | undefined;
};

/** 検索条件に合う場所を、取得できたページから順に流す。実 API 版とモック版で同じ形にすることで後続の処理を共通化する */
type PlacesFetcher = (condition: SearchCondition) => Stream.Stream<Partial<PlaceData>[], Error>;

/** NearbySearch は1ページ20件、最大3ページ */
const MAX_PAGES = 3;
/** この件数に達したら、返しきれていない場所が残っているとみなす */
const MAX_RESULTS = MAX_PAGES * 20;
/** next_page_token は発行されてから有効になるまで時間がかかる */
const PAGE_TOKEN_DELAY = "2 seconds";

const createGoogleFetcher =
  (lat: string, lng: string, radius: string): PlacesFetcher =>
  ({ isOpen, keyword, type }) => {
    const fetchPage = (pagetoken?: string) =>
      Effect.tryPromise({
        catch: (error) => new Error(`NearbySearch API failed: ${error instanceof Error ? error.message : "unknown"}`),
        try: async () => {
          const { data } = await client.placesNearby({
            params: {
              key: process.env.GOOGLE_MAPS_API_KEY || "",
              keyword: keyword || undefined,
              language: Language.ja,
              location: [Number(lat), Number(lng)],
              opennow: isOpen === "true",
              pagetoken,
              radius: Number(radius),
              type: type || undefined,
            },
          });
          return data;
        },
      });

    return Stream.paginateEffect({ page: 1, token: undefined as string | undefined }, ({ page, token }) =>
      fetchPage(token).pipe(
        Effect.delay(token ? PAGE_TOKEN_DELAY : 0),
        Effect.map((data) => [
          data.results,
          data.next_page_token && page < MAX_PAGES
            ? Option.some({ page: page + 1, token: data.next_page_token })
            : Option.none(),
        ])
      )
    );
  };

/** モックデータを検索条件で絞り込む。緯度経度と半径は使わないが、種別・キーワード・営業中の絞り込みは再現する */
const mockFetcher: PlacesFetcher = ({ isOpen, keyword, type }) =>
  Stream.fromEffect(
    Effect.tryPromise({
      catch: (error) => new Error(`Failed to load mock places: ${error}`),
      try: async () => {
        // 別チャンクに切り出し、フラグが有効なときだけ読み込む（通常のリクエストではロードされない）
        const { default: places } = await import("@/mocks/nearbySearch.json");

        return (places as unknown as Partial<PlaceData>[]).filter((place) => {
          if (type && !(place.types as string[] | undefined)?.includes(type)) {
            return false;
          }
          if (keyword && !`${place.name ?? ""} ${place.vicinity ?? ""}`.includes(keyword)) {
            return false;
          }
          if (isOpen === "true" && !place.opening_hours?.open_now) {
            return false;
          }
          return true;
        });
      },
    })
  );

/** 一覧の表示に使う項目だけを残して転送量を減らす */
const toSummary = (place: Partial<PlaceData>): PlaceSummary => ({
  name: place.name ?? "",
  photoReference: place.photos?.[0]?.photo_reference,
  placeId: place.place_id ?? "",
  rating: place.rating ?? 0,
  ratingTotal: place.user_ratings_total ?? 0,
});

const toLocatedPlace = (place: Partial<PlaceData>): LocatedPlace | undefined =>
  place.geometry && { ...toSummary(place), location: place.geometry.location };

const toChunk = (chunk: NearbySearchChunk) => chunk;

export const maxDuration = 60;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ lat: string; lng: string; radius: string }> }
) {
  const { lat, lng, radius } = await params;

  const { searchParams } = new URL(request.url);
  const keyword = searchParams.get("keyword");
  const genre = searchParams.get("genre");
  const isOpen = searchParams.get("isOpen");

  const fetchPlaces: PlacesFetcher = useMockNearbySearch ? mockFetcher : createGoogleFetcher(lat, lng, radius);

  const types = genre === "food_group" ? FOOD_GROUP_TYPES : [genre || undefined];

  const foundPlaces: LocatedPlace[] = [];
  let hasReachedLimit = false;

  const fetchPlacesOfType = (type: string | undefined) => {
    let count = 0;
    return fetchPlaces({ isOpen, keyword, type }).pipe(
      Stream.tap((places) =>
        Effect.sync(() => {
          count += places.length;
          hasReachedLimit ||= count >= MAX_RESULTS;
          foundPlaces.push(...places.flatMap((place) => toLocatedPlace(place) ?? []));
        })
      )
    );
  };

  /** 上限に達したときだけ、エリアを分割して調べ直す */
  const searchRest = Stream.suspend(() => {
    if (!hasReachedLimit || useMockNearbySearch) {
      return Stream.empty;
    }
    // 新 Nearby Search はキーワードで絞り込めない
    if (keyword) {
      return Stream.succeed(toChunk({ hasUnexplored: true }));
    }
    return Stream.fromEffect(
      Effect.promise((signal) =>
        splitSearch({
          center: { lat: Number(lat), lng: Number(lng) },
          isOpen: isOpen === "true",
          knownPlaces: foundPlaces,
          radius: Number(radius),
          // 画面を離れたら残りの呼び出しを止める
          signal: AbortSignal.any([signal, request.signal]),
          types: types.filter((type) => type !== undefined),
        })
      )
    ).pipe(
      Stream.map(({ hasUnexplored, places }) =>
        toChunk({ hasUnexplored, topPlaces: places.map(({ location: _, ...summary }) => summary) })
      )
    );
  });

  // 全ページが揃うのを待たず、取得できた分から NDJSON で返す。ジャンル間の重複はクライアントで取り除く
  const body = Stream.mergeAll(types.map(fetchPlacesOfType), { concurrency: "unbounded" }).pipe(
    Stream.map((places) => toChunk({ places: places.map(toSummary) })),
    Stream.concat(searchRest),
    Stream.catchAll((error) => {
      console.error(error.message);
      return Stream.succeed<NearbySearchChunk>({ error: true });
    }),
    Stream.map((chunk) => `${JSON.stringify(chunk)}\n`),
    Stream.encodeText,
    Stream.toReadableStream
  );

  return new Response(body, {
    headers: { "Cache-Control": "no-store", "Content-Type": "application/x-ndjson; charset=utf-8" },
  });
}
