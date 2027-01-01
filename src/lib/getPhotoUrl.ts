export const getPhotoUrl = (photoReference: string) =>
  `/api/getPlaceImage?photo_reference=${encodeURIComponent(photoReference)}`;
