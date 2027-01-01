import SearchActionAffix from "@/components/search/SearchActionAffix";
import SearchList from "@/components/search/SearchList";
import { resolvePlace } from "@/lib/resolvePlace";
import { SearchParams } from "@/types/common";

export async function generateMetadata({ params }: { params: Promise<{ distance: string; place: string }> }) {
  const { distance, place } = await params;
  const decodedPlace = decodeURIComponent(place);
  const range = (distance: string) => {
    if (distance === "200") {
      return "徒歩2分圏内";
    }
    if (distance === "500") {
      return "徒歩6分圏内";
    }
    if (distance === "800") {
      return "徒歩10分圏内";
    }
    if (distance === "1000") {
      return "自動車5分圏内";
    }
    if (distance === "3000") {
      return "自動車8分圏内";
    }
    if (distance === "10000") {
      return "自動車15分圏内";
    }
    return `${distance}m圏内`;
  };
  return {
    title: `${decodedPlace}から${range(distance)}の検索結果 | Glocal | レビューの数で場所を見つける場所検索サイト`,
  };
}

// loading.tsx は置かない。React はフォールバックを一度出すと最低 300ms 表示し続けるため、キャッシュ済みの検索がかえって遅くなる
const SearchPage = async ({
  params,
  searchParams,
}: {
  params: Promise<{ distance: string; place: string }>;
  searchParams: Promise<{ genre?: string; isOpen?: boolean; keyword?: string }>;
}) => {
  const { distance, place } = await params;
  const { genre, isOpen, keyword } = await searchParams;
  const resolvedPlace = await resolvePlace(decodeURIComponent(place));

  const formattedSearchParams: SearchParams = {
    distance: Number(distance),
    genre: genre ? decodeURIComponent(genre) : "",
    isOpen: isOpen ? true : false,
    keyword: keyword ? decodeURIComponent(keyword) : "",
    place: resolvedPlace.place,
  };

  return (
    <div className="mb-20 flex flex-col gap-y-4">
      <SearchList resolvedPlace={resolvedPlace} searchParams={formattedSearchParams} />
      <SearchActionAffix />
    </div>
  );
};
export default SearchPage;
