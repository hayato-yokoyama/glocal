import { getPhotoUrl } from "@/lib/getPhotoUrl";
import { PlaceSummary } from "@/types/common";
import { Card, Group, Image, Title } from "@mantine/core";
import { useIntersection } from "@mantine/hooks";
import { IconStarFilled } from "@tabler/icons-react";
import NextImage from "next/image";
import { memo, useState } from "react";

type SearchCardProps = {
  onSelect: (placeId: string) => void;
  place: PlaceSummary;
};

const SearchCard = ({ onSelect, place }: SearchCardProps) => {
  const { name, photoReference, placeId, rating, ratingTotal } = place;

  // 写真は1枚ごとに課金される。ブラウザの遅延読み込みはかなり先の画像まで取得するため、画面に近づくまで描画しない
  const { entry, ref } = useIntersection<HTMLDivElement>({ rootMargin: "200px" });
  const [isPhotoShown, setIsPhotoShown] = useState(false);
  if (entry?.isIntersecting && !isPhotoShown) {
    setIsPhotoShown(true);
  }

  return (
    <Card
      padding="xs"
      shadow="sm"
      withBorder
      className="flex cursor-pointer flex-col gap-y-3 hover:bg-slate-50"
      onClick={() => onSelect(placeId)}
      role="button"
      tabIndex={0}
    >
      <div ref={ref} className="relative aspect-video rounded bg-slate-100">
        {isPhotoShown && (
          <Image
            component={NextImage}
            fill
            sizes="(max-width: 600px) 100vw"
            src={photoReference ? getPhotoUrl(photoReference) : "/no-image.jpg"}
            alt=""
            fallbackSrc="/no-image.jpg"
            radius="sm"
            unoptimized
          />
        )}
      </div>

      <div>
        <Group>
          <span className="text-sm font-bold">
            <span className="mr-1 text-lg text-pink-600">{ratingTotal}</span>件
          </span>
          <span className="flex items-center gap-x-0.5 text-xs">
            <IconStarFilled size={12} className="fill-amber-400" />
            {rating}
          </span>
        </Group>
        <Title order={3} size="h4" lineClamp={2}>
          {name}
        </Title>
      </div>
    </Card>
  );
};
// 続きのページが届くたびに一覧が再描画されるため、内容の変わらないカードは描画し直さない
export default memo(SearchCard);
