import { CURRENT_LOCATION, ResolvedPlace, StationResponse } from "@/types/common";
import { Client, LatLngLiteral } from "@googlemaps/google-maps-services-js";
import { unstable_cache } from "next/cache";

const client = new Client({});

const DAY = 60 * 60 * 24;

/** 地名と同名の駅があるかどうか。失敗時は例外にして、誤った結果をキャッシュに残さない */
const hasStation = unstable_cache(
  async (name: string): Promise<boolean> => {
    const response = await fetch(
      `https://express.heartrails.com/api/json?method=getStations&name=${encodeURIComponent(name)}`,
      { cache: "no-store", signal: AbortSignal.timeout(3000) }
    );
    if (!response.ok) {
      throw new Error(`getStations failed: ${response.status}`);
    }
    const data: StationResponse = await response.json();
    return Boolean(data.response.station);
  },
  ["has-station"],
  { revalidate: 30 * DAY }
);

/**
 * 場所名を緯度経度に変換する。該当なしは null。
 * Google Maps Platform の規約で緯度経度のキャッシュは最長30日。期限切れ後の初回は古い値が返り得るため、余裕を持たせて短くする
 */
const geocode = unstable_cache(
  async (address: string): Promise<LatLngLiteral | null> => {
    const { data } = await client.geocode({
      params: { address, key: process.env.GOOGLE_MAPS_API_KEY || "" },
    });
    return data.results[0]?.geometry.location ?? null;
  },
  ["geocode"],
  { revalidate: 7 * DAY }
);

/** 入力された場所名を、駅名の補完と緯度経度の取得まで済ませた状態にする */
export const resolvePlace = async (input: string): Promise<ResolvedPlace> => {
  // 現在地はブラウザでしか取得できない
  if (input === CURRENT_LOCATION) {
    return { place: input, status: "currentLocation" };
  }

  const isStation = !input.endsWith("駅") && (await hasStation(input).catch(() => false));
  const place = isStation ? `${input}駅` : input;

  try {
    const latLng = await geocode(place);
    return latLng ? { latLng, place, status: "found" } : { place, status: "notFound" };
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Geocode API failed");
    return { place, status: "error" };
  }
};
