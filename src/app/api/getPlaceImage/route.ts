import { NextResponse } from "next/server";

/** 新 Places API の写真名。旧 API の photo_reference にはスラッシュが含まれないため区別できる */
const NEW_PHOTO_NAME = /^places\/[\w-]+\/photos\/[\w-]+$/;

/**
 * 写真の実体の URL へリダイレクトする。
 * Google の API の URL へ直接リダイレクトすると API キーがブラウザに渡るため、転送先はサーバーで解決する
 */
export async function GET(request: Request) {
  const photoReference = new URL(request.url).searchParams.get("photo_reference");
  if (!photoReference) {
    return new NextResponse(null, { status: 400 });
  }

  const key = process.env.GOOGLE_MAPS_API_KEY || "";
  const url = NEW_PHOTO_NAME.test(photoReference)
    ? `https://places.googleapis.com/v1/${photoReference}/media?${new URLSearchParams({ key, maxWidthPx: "560" })}`
    : `https://maps.googleapis.com/maps/api/place/photo?${new URLSearchParams({
        key,
        maxwidth: "560",
        photoreference: photoReference,
      })}`;

  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "manual",
    });
    const location = response.headers.get("location");
    if (!location) {
      return new NextResponse(null, { status: 502 });
    }
    return NextResponse.redirect(location, { headers: { "Cache-Control": "private, max-age=3600" }, status: 302 });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
