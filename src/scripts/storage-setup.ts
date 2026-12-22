import { PutBucketPolicyCommand } from "@aws-sdk/client-s3";
import { s3Client } from "../common/storage/s3-client.js";
import { storageEnv } from "../config/storage-env.js";

const bucket = storageEnv.STORAGE_BUCKET;

// GetObject only: the public can open a file whose key it knows, but not list, write or delete.
const publicReadPolicy = {
  Version: "2012-10-17",
  Statement: [
    { Sid: "PublicRead", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: `arn:aws:s3:::${bucket}/*` },
  ],
};

await s3Client.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(publicReadPolicy) }));
console.log(`Files in the bucket "${bucket}" can now be read by anyone.`);
