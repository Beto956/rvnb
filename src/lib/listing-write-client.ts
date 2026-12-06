import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

export type ExactListingLocation = {
  lat: number;
  lng: number;
  geocodeAddress: string;
  placeId: string;
};

export type ListingPrivateFields = {
  accessInstructions: string;
  exactLocation: ExactListingLocation | null;
};

export type ListingWriteResult = {
  listingId: string;
  writeRevision: number;
};

export type CreateListingRequest = {
  schemaVersion: 1;
  operationId: string;
  listingId: string;
  publicFields: Record<string, unknown>;
  privateFields: ListingPrivateFields;
};

export type UpdateListingRequest = {
  schemaVersion: 1;
  operationId: string;
  listingId: string;
  expectedRevision: number;
  publicPatch: Record<string, unknown>;
  privateFields: ListingPrivateFields;
};

export type UpdateListingPhotosRequest = {
  schemaVersion: 1;
  operationId: string;
  listingId: string;
  expectedPhotoFingerprint: string;
  photos: string[];
  photoAssets: { url: string; path: string }[];
};

export async function createListing(
  request: CreateListingRequest,
): Promise<ListingWriteResult> {
  const { data } = await httpsCallable<CreateListingRequest, ListingWriteResult>(
    functions,
    "createListing",
  )(request);
  return data;
}

export async function updateListing(
  request: UpdateListingRequest,
): Promise<ListingWriteResult> {
  const { data } = await httpsCallable<UpdateListingRequest, ListingWriteResult>(
    functions,
    "updateListing",
  )(request);
  return data;
}

export async function updateListingPhotos(
  request: UpdateListingPhotosRequest,
): Promise<ListingWriteResult> {
  const { data } = await httpsCallable<UpdateListingPhotosRequest, ListingWriteResult>(
    functions,
    "updateListingPhotos",
  )(request);
  return data;
}
