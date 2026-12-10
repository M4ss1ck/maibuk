export function isBlobImageSrc(src: string | null | undefined): src is string {
  return typeof src === "string" && src.startsWith("blob:");
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function blobImageToDataUrl(src: string): Promise<string> {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Failed to fetch blob image: ${response.status}`);
  }
  return blobToDataUrl(await response.blob());
}
