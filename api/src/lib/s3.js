import { DeleteObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { MAX_UPLOAD_BYTES } from './files.js';

const s3 = new S3Client({});
const URL_TTL_SECONDS = 300;

/**
 * Presigned POST: the browser uploads straight to the private bucket. S3
 * itself enforces the size limit and the content type, so the API never
 * handles file bytes.
 */
export function presignUpload({ bucket, key, contentType }) {
  return createPresignedPost(s3, {
    Bucket: bucket,
    Key: key,
    Conditions: [
      ['content-length-range', 1, MAX_UPLOAD_BYTES],
      ['eq', '$Content-Type', contentType],
    ],
    Fields: { 'Content-Type': contentType },
    Expires: URL_TTL_SECONDS,
  });
}

export function presignDownload({ bucket, key, fileName }) {
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${fileName}"`,
    }),
    { expiresIn: URL_TTL_SECONDS },
  );
}

export async function readObject({ bucket, key }) {
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return {
    bytes: Buffer.from(await res.Body.transformToByteArray()),
    contentType: res.ContentType,
  };
}

export async function deleteObject({ bucket, key }) {
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
