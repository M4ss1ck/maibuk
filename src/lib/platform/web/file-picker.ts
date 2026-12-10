export interface FilePickerInputOptions {
  accept?: string;
  multiple?: boolean;
  directory?: boolean;
}

export function pickFilesWithFileInput(
  options: FilePickerInputOptions = {}
): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    if (options.accept) input.accept = options.accept;
    input.multiple = options.multiple ?? false;
    if (options.directory) input.webkitdirectory = true;
    input.style.display = "none";
    document.body.append(input);

    let settled = false;
    const finish = (files: File[] | null): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };

    input.addEventListener("change", () => finish(Array.from(input.files ?? [])), {
      once: true,
    });
    input.addEventListener("cancel", () => finish(null), { once: true });
    input.click();
  });
}
