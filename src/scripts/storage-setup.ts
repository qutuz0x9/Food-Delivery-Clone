import { CreateBucketCommand, PutBucketPolicyCommand } from "@aws-sdk/client-s3";
import { s3Client } from "../common/storage/s3-client.js";
import { storageEnv } from "../config/storage-env.js";

const bucket = storageEnv.STORAGE_BUCKET;
const privateBucket = storageEnv.STORAGE_PRIVATE_BUCKET;

const createPrivateBucket = async (): Promise<void> => {
  try {
    await s3Client.send(new CreateBucketCommand({ Bucket: privateBucket }));
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw error;
  }
};

// GetObject only: the public can open a file whose key it knows, but not list, write or delete.
const publicReadPolicy = {
  Version: "2012-10-17",
  Statement: [
    { Sid: "PublicRead", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: `arn:aws:s3:::${bucket}/*` },
  ],
};

await s3Client.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(publicReadPolicy) }));
console.log(`Files in the bucket "${bucket}" can now be read by anyone.`);

// No policy: without one, only requests signed with our key can read it.
await createPrivateBucket();
console.log(`The bucket "${privateBucket}" is ready for private files.`);
