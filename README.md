<p align="center">
    <img alt="Glocal" height="128" src="https://github.com/dovicie/glocal/assets/65605945/3e91e06d-3261-43ef-a480-44e7895bdb91">
</p>

`[開発中]` [Website](https://glocal-vis.vercel.app/)

Glocal は Google Maps Platform の API を使用した場所検索サイトです。

★ の数ではなく、ユーザーのレビューの数の多さで場所を見つけることができます。

## Description

Glocal は、0~5 で評価される ★ の数よりもレビューの数に重点を置いています。

Google Map でレストランを探すときに、**★4.5 ついているけど、レビューが 10 件しかないレストランに行くよりも、★3.5 しかないけどレビューが 100 件あるレストランに行きたい**と思いませんか？

私は Google Map の ★ の基準に曖昧さを感じていました。Google Map は ★ の数で検索条件を絞ることはできますが、レビューの数で検索条件を絞ったり並び替えたりすることはできません。

そこで、Glocal は集まったレビューの数が多い順に場所を検索できるようにしました。

## Features

- 地名・駅名、または現在地から、200m〜10km の範囲で検索
- キーワード、ジャンル、営業中での絞り込み
- レビュー数の多い順に並べ、件数帯（10000 件以上〜50 件以下）ごとに表示
- 場所が多いエリアは自動で分割して調べ直し、レビュー数の上位 60 件を表示（キーワード検索を除く）

## Tech Stack

- Framework: [Next.js (App Router)](https://nextjs.org/)
- Styling: [Tailwind CSS](https://tailwindcss.com/)
- UI Components: [Mantine](https://mantine.dev/)
- Data Fetching: [SWR](https://swr.vercel.app/)
- Server Logic: [Effect](https://effect.website/)
- API: [Google Maps Platform](https://developers.google.com/maps)（Geocoding / Places）、[HeartRails Express](https://express.heartrails.com/)（駅名の判定）
- Hosting: [Vercel](https://vercel.com/)

## Getting Started

Node.js 26.x と、Geocoding API・Places API・Places API (New) を有効にした Google Maps Platform の API キーが必要です。

```bash
npm ci
cp .env.example .env.local
npm run dev
```

`.env.local` の `GOOGLE_MAPS_API_KEY` に API キーを設定し、http://localhost:3000 を開きます。

`USE_MOCK_NEARBY_SEARCH=true` にすると、周辺検索だけがモックデータに切り替わります。地名での検索・写真・詳細の表示には、この場合も API キーが必要です。

開発ルールや構成の詳細は [AGENTS.md](./AGENTS.md) を参照してください。
