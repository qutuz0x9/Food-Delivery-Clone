export interface ImageType {
  readonly contentType: string;
  readonly extension: string;
}

const SIGNATURES: readonly { readonly bytes: Buffer; readonly type: ImageType }[] = [
  { bytes: Buffer.from([0xff, 0xd8, 0xff]), type: { contentType: "image/jpeg", extension: "jpg" } },
  {
    bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    type: { contentType: "image/png", extension: "png" },
  },
];

// The client's file name and MIME type can lie, so only the first bytes decide.
export const detectImageType = (file: Buffer): ImageType | null =>
  SIGNATURES.find(({ bytes }) => file.subarray(0, bytes.length).equals(bytes))?.type ?? null;
