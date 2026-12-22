export interface FileStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface PrivateFileStorage extends FileStorage {
  signedUrl(key: string, downloadName: string): Promise<string>;
}
