import { NextResponse } from "next/server";

/**
 * 写真の実体の URL へリダイレクトする。
 * Google の API の URL へ直接リダイレクトすると API キーがブラウザに渡るため、転送先はサーバーで解決する
 */
export async function GET(request: Request) {
  const photoReference = new URL(request.url).searchParams.get("photo_reference");
  if (!photoReference) {
    return new NextResponse(null, { status: 400 });
  }

  const params = new URLSearchParams({
    key: process.env.GOOGLE_MAPS_API_KEY || "",
    maxwidth: "560",
    photoreference: photoReference,
  });

  try {
    const response = await fetch(`https://maps.googleapis.com/maps/api/place/photo?${params}`, {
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
