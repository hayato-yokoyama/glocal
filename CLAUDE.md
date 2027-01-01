# CLAUDE.md

このファイルは、このリポジトリで Claude Code (claude.ai/code)が作業する際のガイダンスを提供します。

## 開発コマンド

- `npm run dev` - 開発サーバーを起動
- `npm run build` - 本番アプリケーションをビルド
- `npm run start` - 本番サーバーを起動
- `npm run lint` - ESLint を実行（.gitignore ファイルを無視）
- `npm run lint:fix` - 自動修正付きで ESLint を実行
- `npm run lint:html` - JSX/TSX ファイルで markuplint を実行
- `npm run format` - Prettier でコードをフォーマット

## プロジェクト アーキテクチャ

Glocal は Google Maps API を使用し、星評価ではなくレビュー数に基づいて場所を見つける Next.js App Router アプリケーションです。

### 主要構造

**App Router 構造:**

- `src/app/(top)/` - 検索フォーム付きホームページ
- `src/app/(default)/search/[place]/[distance]/` - 動的ルーティングによる検索結果ページ
- `src/app/api/` - Google Maps 統合用 API ルート

**コア機能:**

- 距離フィルタリング付き場所検索（200m から 10km の範囲）
- 駅名検出と自動変換（「駅」接尾辞を追加）
- 星評価ではなくレビュー数でソートされた結果
- レビュー数カテゴリー化（50+、100+、300+、500+、1000+、5000+、10000+）

**データフロー:**

1. ユーザーが`TopForm`コンポーネント経由で検索を送信
2. サーバーの`resolvePlace`（`src/lib/resolvePlace.ts`）が場所名と同名の駅があるかチェック（結果はキャッシュ）
3. 駅が見つかった場合、場所名に「駅」を付加
4. 同じく`resolvePlace`が場所をジオコーディング（結果はキャッシュ。Google の規約上、緯度経度のキャッシュは最長 30 日）
5. `/api/nearbySearch/[lat]/[lng]/[radius]`経由で近隣検索を実行。全ページを待たず、取得できた分から NDJSON で順に返して表示する
6. 件数が上限の 60 件に達したジャンルがあれば、続けて分割検索（`src/lib/splitSearch.ts`）を実行。エリアを 4 分割しながら新 Nearby Search を最大 41 回呼び、レビュー数の上位 60 件に置き換える。キーワード検索とモック使用時は対象外
7. 結果はレビュー数で降順ソート

### 技術スタック

- **フレームワーク:** Next.js 14 with App Router
- **スタイリング:** カスタムプライマリカラー（#15AABF）付き Tailwind CSS
- **UI コンポーネント:** フォーム、ボタン、UI 要素用 Mantine v7
- **データフェッチング:** クライアントサイドデータフェッチング用 SWR
- **API:** Google Maps Services (@googlemaps/google-maps-services-js)
- **状態管理:** フォーム状態用 Mantine Form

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

- `useSearchPlaces(searchParams, latLng)` - レビュー数でカテゴリー化された場所を返す
- `useCurrentLocation(enabled)` - ブラウザから現在地を取得

**API ルート:**

- API ルートは JSON を返す（`nearbySearch` は NDJSON、`getPlaceImage` はリダイレクト）
- Google の場所情報（店名・レビュー数など）は規約によりサーバーでキャッシュしない
- Google Maps API 呼び出しはサーバーサイドのみ
- エラーハンドリングには API エラーと空の結果の両方を含む

### コード品質ツール

- **ESLint:** TypeScript 対応、Next.js 設定、未使用インポート削除、キーソート
- **Prettier:** Tailwind CSS プラグインとインポートソート付きコードフォーマット
- **Markuplint:** HTML/JSX 検証
- **Husky + lint-staged:** コード品質用プリコミットフック
- **TypeScript:** アプリケーション全体での厳密な型付け

### 環境要件

- `GOOGLE_MAPS_API_KEY` - Google Maps API キー（サーバーサイドのみ）
- `NEXT_PUBLIC_GA_ID` - Google Analytics 測定 ID（本番のみ挿入）
- `USE_MOCK_NEARBY_SEARCH` - `true` で `/api/nearbySearch` が `src/mocks/nearbySearch.json` を返す（任意）
- 開発用 Node.js 環境

設定項目の雛形は `.env.example` を参照。

### モックデータ

API キーを使わずに検索フローを確認したい場合は `.env.local` に `USE_MOCK_NEARBY_SEARCH=true` を設定する。`/api/nearbySearch` のみがモック化され、種別・キーワード・営業中による絞り込みと `food_group` の並列取得・重複排除は実装どおりに実行される。未設定時は開発環境でも実 API を呼び出す。
