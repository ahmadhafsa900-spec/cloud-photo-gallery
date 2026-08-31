// storage.js
// All cloud-storage-specific code lives here. The rest of the backend
// only calls createUploadUrl / createViewUrl / deleteObject, so this
// file is the single place you'd touch to move from AWS S3 to Google
// Cloud Storage (see the GCS variant at the bottom, commented out).

import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const REGION = process.env.AWS_REGION;
const BUCKET = process.env.S3_BUCKET_NAME;
const EXPIRY = Number(process.env.PRESIGN_EXPIRY_SECONDS || 300);

const s3 = new S3Client({ region: REGION });

/**
 * Returns a short-lived URL the browser can PUT the raw file bytes to,
 * directly to S3 — the file never passes through this server, which
 * keeps uploads fast and keeps large payloads off our API.
 */
export async function createUploadUrl(key, contentType) {
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(s3, command, { expiresIn: EXPIRY });
}

/**
 * Returns a short-lived URL the browser can GET the image from.
 * Use this instead of making the bucket public — access stays
 * time-boxed and revocable.
 */
export async function createViewUrl(key) {
  const command = new GetObjectCommand({ Bucket: BUCKET, Key: key });
  return getSignedUrl(s3, command, { expiresIn: EXPIRY });
}

export async function deleteObject(key) {
  const command = new DeleteObjectCommand({ Bucket: BUCKET, Key: key });
  await s3.send(command);
}

/* ---------------------------------------------------------------------
 * GOOGLE CLOUD STORAGE VARIANT (reference only — not wired up)
 *
 * npm install @google-cloud/storage
 *
 * import { Storage } from "@google-cloud/storage";
 * const storage = new Storage(); // uses GOOGLE_APPLICATION_CREDENTIALS
 * const bucket = storage.bucket(process.env.GCS_BUCKET_NAME);
 *
 * export async function createUploadUrl(key, contentType) {
 *   const [url] = await bucket.file(key).getSignedUrl({
 *     version: "v4",
 *     action: "write",
 *     expires: Date.now() + EXPIRY * 1000,
 *     contentType,
 *   });
 *   return url;
 * }
 *
 * export async function createViewUrl(key) {
 *   const [url] = await bucket.file(key).getSignedUrl({
 *     version: "v4",
 *     action: "read",
 *     expires: Date.now() + EXPIRY * 1000,
 *   });
 *   return url;
 * }
 *
 * export async function deleteObject(key) {
 *   await bucket.file(key).delete();
 * }
 * ------------------------------------------------------------------- */
