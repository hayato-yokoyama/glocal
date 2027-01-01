/**
 * エリア分割検索の検証スクリプト。
 *
 * 「今の方式（旧 Nearby Search 最大60件）」と「エリアを4分割しながら新 Nearby Search を繰り返す方式」で、
 * レビュー数の上位60件をどれだけ拾えるかを比べる。
 *
 * 模擬データで動作確認（API を呼ばない）: npm run verify:split-search
 * 実 API で検証（最大400回呼ぶ）:          npm run verify:split-search -- --run
 *
 * 規約上、店名やレビュー数は保存できないため、結果は画面に表示するだけでファイルには書き出さない。
 */
export {};

type Point = { lat: number; lng: number };
type Place = { id: string; location: Point; name: string; reviews: number };
type Area = Point & { name: string };
/** 中心からの東西(x)・南北(y)の距離(m)と、一辺の半分の長さ(m)で表す正方形の区画 */
type Cell = { half: number; x: number; y: number };
type OpenCell = { cell: Cell; places: Place[] };
type Snapshot = { budget: number; calls: number; places: Map<string, Place> };
type SplitResult = { isExhausted: boolean; snapshots: Snapshot[] };
type Searcher = {
  current: (area: Area) => Promise<Place[]>;
  nearby: (center: Point, radius: number) => Promise<Place[]>;
};

/** 実 API の呼び出し回数の上限。旧 API・新 API・再試行をすべて合算し、超える前に必ず止まる */
const MAX_TOTAL_CALLS = 400;
/**
 * 比較する呼び出し回数。最大の回数で見つかった店を「正解」の材料にする。
 * 3エリア合計で最大 125×3 + 旧 API 15回（再試行込み）= 390回となり、上限に収まる
 */
const BUDGETS = [21, 41, 81, 125];
const RADIUS = 800;
const PLACE_TYPE = "restaurant";
const TOP_COUNT = 60;
/** 新 Nearby Search が1回で返す最大件数。この件数ちょうどなら、まだ隠れている店があるとみなす */
const NEW_API_LIMIT = 20;
/** これより小さい区画（同じビルに店が密集しているなど）は分割しない */
const MIN_HALF_SIZE = 10;
const METERS_PER_DEGREE = 111_320;

const AREAS: Area[] = [
  { lat: 35.6896, lng: 139.7006, name: "新宿駅" },
  { lat: 35.7064, lng: 139.683, name: "東中野駅" },
  { lat: 35.7905, lng: 139.258, name: "青梅駅（郊外）" },
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const toPoint = (origin: Point, x: number, y: number): Point => ({
  lat: origin.lat + y / METERS_PER_DEGREE,
  lng: origin.lng + x / (METERS_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180)),
});

const distance = (a: Point, b: Point) =>
  Math.hypot(
    (a.lat - b.lat) * METERS_PER_DEGREE,
    (a.lng - b.lng) * METERS_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180)
  );

const topPlaces = (places: Iterable<Place>) =>
  [...places].sort((a, b) => b.reviews - a.reviews || a.id.localeCompare(b.id)).slice(0, TOP_COUNT);

/** 区画を4分割し、検索範囲の円と重なるものだけを返す */
const splitCell = ({ half, x, y }: Cell): Cell[] => {
  const h = half / 2;
  return [
    { half: h, x: x - h, y: y - h },
    { half: h, x: x + h, y: y - h },
    { half: h, x: x - h, y: y + h },
    { half: h, x: x + h, y: y + h },
  ].filter((cell) => Math.hypot(Math.max(Math.abs(cell.x) - h, 0), Math.max(Math.abs(cell.y) - h, 0)) < RADIUS);
};

/** 下位の結果にもレビュー数上位の店が混ざる区画から優先して分割する */
const splitSearch = async (area: Area, nearby: Searcher["nearby"]): Promise<SplitResult> => {
  const found = new Map<string, Place>();
  const snapshots: Snapshot[] = [];
  let calls = 0;
  let hasUnsplittableCell = false;
  let openCells: OpenCell[] = [];

  const search = async (cell: Cell, radius: number) => {
    const places = await nearby(toPoint(area, cell.x, cell.y), radius);
    calls++;
    places.filter((p) => distance(area, p.location) <= RADIUS).forEach((p) => found.set(p.id, p));
    if (places.length < NEW_API_LIMIT) return;
    if (cell.half / 2 < MIN_HALF_SIZE) {
      hasUnsplittableCell = true;
      return;
    }
    openCells.push({ cell, places });
  };

  await search({ half: RADIUS, x: 0, y: 0 }, RADIUS);

  while (openCells.length > 0) {
    const topIds = new Set(topPlaces(found.values()).map((p) => p.id));
    const score = ({ places }: OpenCell) => places.slice(-10).filter((p) => topIds.has(p.id)).length;
    const next = openCells.reduce((best, cell) => (score(cell) > score(best) ? cell : best));
    const children = splitCell(next.cell);

    // この分割で上限を超える予算は、ここまでの結果を記録する
    while (snapshots.length < BUDGETS.length && calls + children.length > BUDGETS[snapshots.length]) {
      snapshots.push({ budget: BUDGETS[snapshots.length], calls, places: new Map(found) });
    }
    if (snapshots.length === BUDGETS.length) break;

    openCells = openCells.filter((cell) => cell !== next);
    // 正方形の区画をすべて覆うため、外接円の半径で検索する
    await Promise.all(children.map((cell) => search(cell, cell.half * Math.SQRT2)));
  }

  const isExhausted = openCells.length === 0 && !hasUnsplittableCell;
  while (snapshots.length < BUDGETS.length) {
    snapshots.push({ budget: BUDGETS[snapshots.length], calls, places: new Map(found) });
  }
  return { isExhausted, snapshots };
};

const createApiSearcher = (apiKey: string) => {
  let totalCalls = 0;

  const request = async <T>(url: string, init?: RequestInit): Promise<T> => {
    if (totalCalls >= MAX_TOTAL_CALLS) {
      throw new Error(`呼び出しが上限の${MAX_TOTAL_CALLS}回に達したため停止しました`);
    }
    totalCalls++;
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
    }
    return response.json() as Promise<T>;
  };

  type LegacyResponse = {
    error_message?: string;
    next_page_token?: string;
    results: { geometry: { location: Point }; name: string; place_id: string; user_ratings_total?: number }[];
    status: string;
  };

  const current: Searcher["current"] = async (area) => {
    const places: Place[] = [];
    let pageToken: string | undefined;

    for (let page = 0; page < 3; page++) {
      const params = new URLSearchParams({
        key: apiKey,
        language: "ja",
        location: `${area.lat},${area.lng}`,
        radius: String(RADIUS),
        type: PLACE_TYPE,
        ...(pageToken && { pagetoken: pageToken }),
      });
      const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?${params}`;
      let data = await request<LegacyResponse>(url);
      // 次ページのトークンは有効になるまで数秒かかることがあるため、1回だけやり直す
      if (data.status === "INVALID_REQUEST" && pageToken) {
        await sleep(3000);
        data = await request<LegacyResponse>(url);
      }
      if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
        throw new Error(`旧 Nearby Search: ${data.status} ${data.error_message ?? ""}`);
      }
      data.results.forEach((r) =>
        places.push({
          id: r.place_id,
          location: r.geometry.location,
          name: r.name,
          reviews: r.user_ratings_total ?? 0,
        })
      );
      pageToken = data.next_page_token;
      if (!pageToken) break;
      await sleep(3000);
    }
    return places;
  };

  type NewResponse = {
    places?: {
      displayName?: { text: string };
      id: string;
      location: { latitude: number; longitude: number };
      userRatingCount?: number;
    }[];
  };

  const nearby: Searcher["nearby"] = async (center, radius) => {
    const data = await request<NewResponse>("https://places.googleapis.com/v1/places:searchNearby", {
      body: JSON.stringify({
        includedTypes: [PLACE_TYPE],
        languageCode: "ja",
        locationRestriction: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius } },
        maxResultCount: NEW_API_LIMIT,
        rankPreference: "POPULARITY",
      }),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        // 項目を増やすと課金の区分が上がることがあるため、必要な項目だけを指定する
        "X-Goog-FieldMask": "places.id,places.displayName,places.location,places.userRatingCount",
      },
      method: "POST",
    });
    return (data.places ?? []).map((p) => ({
      id: p.id,
      location: { lat: p.location.latitude, lng: p.location.longitude },
      name: p.displayName?.text ?? "",
      reviews: p.userRatingCount ?? 0,
    }));
  };

  return { getTotalCalls: () => totalCalls, searcher: { current, nearby } };
};

/** API を呼ばずに処理の流れを確かめるための模擬データ。数値は架空で、実際の精度を示すものではない */
const createMockSearcher = (): Searcher => {
  let seed = 1;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());

  const places = AREAS.flatMap((area, areaIndex) =>
    Array.from({ length: [3000, 1000, 100][areaIndex] }, (_, i) => {
      const r = RADIUS * Math.sqrt(random());
      const angle = 2 * Math.PI * random();
      const logReviews = Math.log(60) + 1.5 * normal();
      return {
        id: `${areaIndex}-${i}`,
        location: toPoint(area, r * Math.cos(angle), r * Math.sin(angle)),
        name: `模擬店舗${areaIndex}-${i}`,
        popularity: logReviews + 1.5 * normal(),
        reviews: Math.round(Math.exp(logReviews)),
      };
    })
  ).sort((a, b) => b.popularity - a.popularity);

  const search = (center: Point, radius: number, limit: number) =>
    places.filter((p) => distance(center, p.location) <= radius).slice(0, limit);

  return {
    current: async (area) => search(area, RADIUS, 60),
    nearby: async (center, radius) => search(center, radius, NEW_API_LIMIT),
  };
};

const report = (area: Area, current: Place[], { isExhausted, snapshots }: SplitResult) => {
  const currentInRange = current.filter((p) => distance(area, p.location) <= RADIUS);
  const all = new Map(currentInRange.map((p) => [p.id, p]));
  snapshots[snapshots.length - 1].places.forEach((p) => all.set(p.id, p));
  const best = topPlaces(all.values());
  const currentIds = new Set(currentInRange.map((p) => p.id));

  const printRow = (label: string, ids: { has: (id: string) => boolean; size: number }) => {
    const hit = best.filter((p) => ids.has(p.id)).length;
    const rate = best.length > 0 ? Math.round((hit / best.length) * 100) : 0;
    console.log(`  ${label}: 上位${best.length}件中 ${hit}件（${rate}%） / 見つけた店 ${ids.size}件`);
  };

  console.log(`\n■ ${area.name} 半径${RADIUS}m`);
  printRow("今の方式", currentIds);
  snapshots.forEach(({ budget, calls, places }) => printRow(`分割 上限${budget}回（実際 ${calls}回）`, places));
  console.log(
    isExhausted
      ? "  → 全区画を取り切りました。上位の一覧はほぼ正確とみなせます"
      : "  → 未探索の区画が残っています。割合は「今回見つけた中での上位」に対する値で、実際より高めに出ます"
  );

  const missed = best.filter((p) => !currentIds.has(p.id)).slice(0, 5);
  if (missed.length > 0) {
    console.log("  今の方式で漏れていた上位の店:");
    missed.forEach((p) => console.log(`    ${best.indexOf(p) + 1}位 ${p.name}（${p.reviews}件）`));
  }
};

const main = async () => {
  const isRealRun = process.argv.includes("--run");
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (isRealRun && !apiKey) {
    throw new Error(".env.local に GOOGLE_MAPS_API_KEY を設定してください");
  }

  const api = isRealRun && apiKey ? createApiSearcher(apiKey) : undefined;
  const searcher = api?.searcher ?? createMockSearcher();
  console.log(
    api
      ? `実 API で検証します（最大${MAX_TOTAL_CALLS}回）`
      : "模擬データで動作確認します（API は呼びません。数値は架空です）。実 API で検証するには --run を付けてください"
  );

  try {
    // 設定ミスがあれば少ない回数で気づけるよう、呼び出しの少ない今の方式を先に済ませる
    const currentResults: Place[][] = [];
    for (const area of AREAS) {
      currentResults.push(await searcher.current(area));
    }
    for (const [i, area] of AREAS.entries()) {
      report(area, currentResults[i], await splitSearch(area, searcher.nearby));
    }
  } finally {
    if (api) console.log(`\nAPI の呼び出し: 合計${api.getTotalCalls()}回`);
  }
};

main().catch((error: unknown) => {
  console.error(`\n中断しました: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
