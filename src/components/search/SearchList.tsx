"use client";

import SearchCard from "@/components/search/SearchCard";
import SearchError from "@/components/search/SearchError";
import SearchLoading from "@/components/search/SearchLoading";
import SearchNotFound from "@/components/search/SearchNotFound";
import SearchNotFoundPlace from "@/components/search/SearchNotFoundPlace";
import { useCurrentLocation } from "@/hooks/useCurrentLocation";
import { useSearchPlaces } from "@/hooks/useSearchPlaces";
import { PlaceSummary, ResolvedPlace, SearchParams } from "@/types/common";
import { Alert, Loader, Modal, Title } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";

// カルーセルを含み重いため、最初に詳細を開くときまで読み込まない
const SearchCardModal = dynamic(() => import("@/components/search/SearchCardModal"), {
  loading: () => (
    <div className="flex justify-center py-6">
      <Loader size="sm" />
    </div>
  ),
});

type SearchListProps = {
  resolvedPlace: ResolvedPlace;
  searchParams: SearchParams;
};

const SearchList = ({ resolvedPlace, searchParams }: SearchListProps) => {
  const [isOpenDetail, { open, close }] = useDisclosure(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState("");

  const currentLocation = useCurrentLocation(resolvedPlace.status === "currentLocation");
  const latLng = resolvedPlace.status === "found" ? resolvedPlace.latLng : currentLocation.data;

  const {
    data: places,
    error: placesError,
    hasUnexplored,
    isEmpty,
    isLoadingMore,
    isPartial,
  } = useSearchPlaces(searchParams, latLng);

  const handleSelect = useCallback(
    (placeId: string) => {
      setSelectedPlaceId(placeId);
      open();
    },
    [open]
  );

  if (resolvedPlace.status === "notFound") {
    return <SearchNotFoundPlace place={searchParams.place} />;
  }

  const error = currentLocation.error || placesError;
  if (resolvedPlace.status === "error" || error) {
    return <SearchError error={error} />;
  }

  if (isEmpty) {
    return <SearchNotFound />;
  }

  if (!places) {
    return <SearchLoading />;
  }

  return (
    <div className="flex flex-col gap-y-6">
      <Alert variant="light" color="cyan">
        <span className="mr-1 font-bold">{searchParams.place}</span>
        から
        <span className="mx-1 font-bold">{searchParams.distance}m</span>
        圏内の検索結果
        {isLoadingMore && (
          <span className="ml-2 inline-flex items-center gap-x-1 text-xs" role="status">
            <Loader size={12} />
            さらに読み込み中
          </span>
        )}
      </Alert>
      {isPartial && (
        <Alert variant="light" color="yellow">
          一部の結果を取得できませんでした。
        </Alert>
      )}
      {hasUnexplored && (
        <Alert variant="light" color="gray">
          場所が多いため、調べきれていない範囲があります。距離を短くすると、より正確になります。
        </Alert>
      )}

      <div className="flex flex-col gap-y-12">
        <SearchListSection minTotal={10000} places={places.placesOver10000} onSelect={handleSelect} />
        <SearchListSection minTotal={5000} places={places.placesOver5000} onSelect={handleSelect} />
        <SearchListSection minTotal={1000} places={places.placesOver1000} onSelect={handleSelect} />
        <SearchListSection minTotal={500} places={places.placesOver500} onSelect={handleSelect} />
        <SearchListSection minTotal={300} places={places.placesOver300} onSelect={handleSelect} />
        <SearchListSection minTotal={100} places={places.placesOver100} onSelect={handleSelect} />
        <SearchListSection minTotal={50} places={places.placesOver50} onSelect={handleSelect} />
        <SearchListSection places={places.placesUnder50} onSelect={handleSelect} />
      </div>

      <Modal opened={isOpenDetail} onClose={close} centered size="lg">
        <SearchCardModal placeId={selectedPlaceId} />
      </Modal>
    </div>
  );
};

export default SearchList;

const SearchListSection = ({
  minTotal,
  onSelect,
  places,
}: {
  minTotal?: number;
  onSelect: (placeId: string) => void;
  places: PlaceSummary[];
}) => {
  if (places.length <= 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-y-4">
      {minTotal ? (
        <Title order={2} size="h4">
          <span className="mr-1 text-2xl text-pink-600">{minTotal}</span>件以上
        </Title>
      ) : (
        <Title order={2} size="h4">
          <span className="mr-1 text-2xl">50</span>件以下
        </Title>
      )}
      <div className="grid grid-cols-1 gap-4 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {places.map((place) => (
          <SearchCard key={place.placeId} place={place} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
};
