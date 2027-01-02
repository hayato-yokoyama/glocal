# CLAUDE.md

このファイルは、このリポジトリで Claude Code (claude.ai/code)が作業する際のガイダンスを提供します。

## 開発コマンド

- `npm run dev` - 開発サーバーを起動
- `npm run build` - 本番アプリケーションをビルド
- `npm run start` - 本番サーバーを起動
- `npm run lint` - ESLint を実行（`.next` と `node_modules` は対象外）
- `npm run lint:fix` - 自動修正付きで ESLint を実行
- `npm run lint:html` - JSX/TSX ファイルで markuplint を実行
- `npm run format` - Prettier でコードをフォーマット（Markdown は対象外。コミット時に lint-staged が整形する）
- `npm run verify:split-search` - エリア分割検索の検証スクリプトを模擬データで実行（API は呼ばない）。`-- --run` を付けると実 API を最大 400 回呼び、費用が発生する

自動テストは未導入。

## プロジェクト アーキテクチャ

Glocal は Google Maps API を使用し、星評価ではなくレビュー数に基づいて場所を見つける Next.js App Router アプリケーションです。

### 主要構造

**App Router 構造:**

- `src/app/(top)/` - 検索フォーム付きホームページ
- `src/app/(default)/search/[place]/[distance]/` - 動的ルーティングによる検索結果ページ
- `src/app/api/` - Google Maps 統合用 API ルート
- `src/app/layout.tsx` - 全ページ共通のルートレイアウト。分けるとページ遷移がフルリロードになるため 1 つだけにする

**その他のディレクトリ:**

- `src/components/` - UI コンポーネント
- `src/hooks/` - クライアント用カスタムフック
- `src/lib/` - 場所の解決・分割検索・写真 URL の生成
- `src/mocks/` - モックデータ
- `src/types/` - 共通の型定義
- `scripts/` - 検証スクリプト

**コア機能:**

- 距離フィルタリング付き場所検索（200m / 500m / 800m / 1km / 3km / 10km）
- 駅名検出と自動変換（「駅」接尾辞を追加）
- 星評価ではなくレビュー数でソートされた結果
- レビュー数カテゴリー化（50 件以下、50+、100+、300+、500+、1000+、5000+、10000+）。レビュー 0 件の場所は表示しない

**データフロー:**

1. ユーザーが`TopForm`コンポーネント経由で検索を送信
2. サーバーの`resolvePlace`（`src/lib/resolvePlace.ts`）が場所名と同名の駅があるかを HeartRails Express API でチェック（結果は 30 日キャッシュ）。「現在地」の場合はサーバーで解決せず、ブラウザの`useCurrentLocation`で緯度経度を取得して 5 へ進む
3. 駅が見つかった場合、場所名に「駅」を付加
4. 同じく`resolvePlace`が場所をジオコーディング（結果は 7 日キャッシュ。Google の規約上、緯度経度のキャッシュは最長 30 日）
5. `/api/nearbySearch/[lat]/[lng]/[radius]`経由で近隣検索を実行。全ページを待たず、取得できた分から NDJSON で順に返して表示する
6. 件数が上限の 60 件に達したら、続けて分割検索（`src/lib/splitSearch.ts`）を実行。エリアを 4 分割しながら新 Nearby Search を最大 41 回呼び、レビュー数の上位 60 件に置き換える。キーワード検索とモック使用時は対象外。調べきれなかった範囲が残る場合は、その旨を画面に表示する
7. 結果はレビュー数で降順ソート

### 技術スタック

- **フレームワーク:** Next.js 16（App Router）/ React 19
- **スタイリング:** カスタムプライマリカラー（#15AABF）付き Tailwind CSS v3
- **UI コンポーネント:** フォーム、ボタン、UI 要素用 Mantine v8
- **データフェッチング:** クライアントサイドデータフェッチング用 SWR（`useSWRImmutable`。同じ条件では再取得しない）
- **サーバー処理:** Effect（`nearbySearch` と `placeDetails` の API ルートで使用）
- **API:** Google Maps Services (@googlemaps/google-maps-services-js)。分割検索と新形式の写真は Places API (New) を `fetch` で直接呼び出す
- **状態管理:** フォーム状態用 Mantine Form
- **ホスティング:** Vercel（東京リージョン `hnd1`。`vercel.json` で指定）

### 重要なパターン

**検索パラメータ型:**

```typescript
type SearchParams = {
  distance: number;
  genre: string;
  isOpen: boolean;
  keyword: string;
  place: string;
};
```

**カスタムフック使用法:**

- `useSearchPlaces(searchParams, latLng)` - レビュー数でカテゴリー化された場所と、読み込み状況（`isLoadingMore`、`isPartial`、`hasUnexplored` など）を返す
- `useCurrentLocation(enabled)` - ブラウザから現在地を取得

**API ルート:**

- `/api/nearbySearch/[lat]/[lng]/[radius]` - 近隣検索。NDJSON を返す（行の型は `NearbySearchChunk`）
- `/api/placeDetails/[placeId]` - 詳細モーダル用の場所詳細。JSON を返す
- `/api/getPlaceImage?photo_reference=` - 写真の実体の URL へリダイレクトする。API キーをブラウザに渡さないため、転送先はサーバーで解決する。1 回の読み込みごとに課金されるため、一覧は画面の近く（200px 以内）に来た写真だけ、詳細は表示中と次の 1 枚だけを読み込む
- Google の場所情報（店名・レビュー数など）は規約によりサーバーでキャッシュしない
- Google Maps API 呼び出しはサーバーサイドのみ
- エラーハンドリングには API エラーと空の結果の両方を含む

### コード品質ツール

- **ESLint:** TypeScript 対応、Next.js 設定、未使用インポート削除、キーソート
- **Prettier:** Tailwind CSS プラグイン付きコードフォーマット（1 行 120 文字）
- **Markuplint:** HTML/JSX 検証
- **Husky + lint-staged:** コード品質用プリコミットフック
- **TypeScript:** アプリケーション全体での厳密な型付け

### 環境要件

- `GOOGLE_MAPS_API_KEY` - Google Maps API キー（サーバーサイドのみ）。Geocoding API・Places API・Places API (New) を使う
- `NEXT_PUBLIC_GA_ID` - Google Analytics 測定 ID（本番のみ挿入）
- `USE_MOCK_NEARBY_SEARCH` - `true` で `/api/nearbySearch` が `src/mocks/nearbySearch.json` を返す（任意）
- Node.js 26.x（`.node-version` と `package.json` の `engines` で指定）

設定項目の雛形は `.env.example` を参照。

### モックデータ

Nearby Search を呼ばずに検索フローを確認したい場合は `.env.local` に `USE_MOCK_NEARBY_SEARCH=true` を設定する。`/api/nearbySearch` のみがモック化され、種別・キーワード・営業中による絞り込みは実装どおりに実行される。未設定時は開発環境でも実 API を呼び出す。

地名での検索は Geocoding、写真と詳細モーダルは Places の実 API を呼ぶため、モック使用時も `GOOGLE_MAPS_API_KEY` が必要。キーなしで一覧まで確認できるのは「現在地」検索だけ。
