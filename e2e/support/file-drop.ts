import type { Locator } from "@playwright/test";

export interface DroppedFile {
  name: string;
  type: string;
  base64?: string;
  image?: { width: number; height: number };
  text?: string;
}

export async function dropFiles(
  target: Locator,
  files: readonly DroppedFile[],
  at?: { x: number; y: number }
): Promise<void> {
  await target.evaluate(
    async (
      element,
      { dropped, point }: { dropped: DroppedFile[]; point?: { x: number; y: number } }
    ) => {
      const draw = async ({ width, height }: { width: number; height: number }): Promise<Blob> => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (context === null) throw new Error("this page cannot draw a canvas");
        context.fillStyle = "#3366cc";
        context.fillRect(0, 0, width, height);
        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, "image/png");
        });
        if (blob === null) throw new Error("this page cannot encode a PNG");
        return blob;
      };

      const bytesOf = (base64: string): ArrayBuffer => {
        const binary = atob(base64);
        return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer as ArrayBuffer;
      };

      const transfer = new DataTransfer();
      for (const file of dropped) {
        const body: BlobPart[] =
          file.base64 !== undefined
            ? [bytesOf(file.base64)]
            : file.image === undefined
              ? [file.text ?? ""]
              : [await draw(file.image)];
        transfer.items.add(new File(body, file.name, { type: file.type }));
      }

      const box = element.getBoundingClientRect();
      const centre = point ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      const send = (type: string) =>
        element.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            clientX: centre.x,
            clientY: centre.y,
            dataTransfer: transfer,
          })
        );
      send("dragover");
      send("drop");
    },
    { dropped: [...files], point: at }
  );
}
