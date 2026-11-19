// photos live in the browser as data: uris (jpeg), so there are no files to manage

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** data/blob url → Blob */
export async function toBlob(uri: string): Promise<Blob> {
  return (await fetch(uri)).blob();
}
