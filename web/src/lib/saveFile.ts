function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Hands a file over: the phone's own share sheet (chat apps, save to files), a download elsewhere. */
export async function saveFile(file: File, text?: string): Promise<"shared" | "closed" | "saved"> {
  const data: ShareData = { files: [file], ...(text && { text }) };
  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "closed";
    }
  }
  download(file);
  return "saved";
}
