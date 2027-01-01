import { Client, Language } from "@googlemaps/google-maps-services-js";
import { Effect } from "effect";
import { NextResponse } from "next/server";

const client = new Client({});

/**
 * 詳細モーダルで表示する項目だけを取得する。
 * 配列のまま渡すと `fields=a&fields=b` と送信され、Google が先頭の項目しか返さないため、カンマ区切りにしておく
 */
const DETAIL_FIELDS = [
  "formatted_phone_number",
  "name",
  "opening_hours",
  "photos",
  "rating",
  "reviews",
  "url",
  "user_ratings_total",
  "website",
].join(",");

export async function GET(_: Request, { params }: { params: Promise<{ placeId: string }> }) {
  const { placeId } = await params;

  const program = Effect.tryPromise({
    catch: (error) => new Error(`PlaceDetails API failed: ${error}`),
    try: () =>
      client.placeDetails({
        params: {
          fields: [DETAIL_FIELDS],
          key: process.env.GOOGLE_MAPS_API_KEY || "",
          language: Language.ja,
          place_id: placeId,
        },
      }),
  }).pipe(
    Effect.map((response) => NextResponse.json(response.data)),
    Effect.catchAll((error) => Effect.succeed(NextResponse.json({ error: error.message }, { status: 500 })))
  );

  return Effect.runPromise(program);
}
