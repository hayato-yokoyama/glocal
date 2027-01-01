import { LatLngLiteral } from "@googlemaps/google-maps-services-js";
import { useEffect, useState } from "react";

/** ブラウザから現在地を取得する。取得できるまでは data も error も undefined */
export const useCurrentLocation = (enabled: boolean) => {
  const [state, setState] = useState<{ data?: LatLngLiteral; error?: Error }>({});

  useEffect(() => {
    if (!enabled) {
      return;
    }
    if (!navigator.geolocation) {
      setState({ error: new Error("このブラウザでは位置情報がサポートされていません。") });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setState({ data: { lat: coords.latitude, lng: coords.longitude } }),
      () => setState({ error: new Error("現在地が取得できませんでした。") }),
      // 1分以内に測位済みならその結果を使い、再測位を待たない
      { maximumAge: 60_000 }
    );
  }, [enabled]);

  return state;
};
