/** Turns a finished picture into a PNG, away from the page (see `pngOf`). Answers with the file, or null if it cannot be made. */
self.onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  let png: Blob | null = null;
  try {
    const canvas = new OffscreenCanvas(data.width, data.height);
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data);
    png = await canvas.convertToBlob({ type: 'image/png' });
  } catch {
    // Too large for this browser.
  }
  self.postMessage(png);
};
