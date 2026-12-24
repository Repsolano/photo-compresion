// js/metrics.js

export function computeRgbMetrics(originalImageData, decodedImageData) {
  const a = originalImageData.data;
  const b = decodedImageData.data;
  const pixelCount = originalImageData.width * originalImageData.height;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;

  for (let i = 0; i < a.length; i += 4) {
    const dr = a[i] - b[i];
    const dg = a[i + 1] - b[i + 1];
    const db = a[i + 2] - b[i + 2];
    sumR += dr * dr;
    sumG += dg * dg;
    sumB += db * db;
  }

  const mseR = sumR / pixelCount;
  const mseG = sumG / pixelCount;
  const mseB = sumB / pixelCount;
  const mseTotal = (mseR + mseG + mseB) / 3;

  const toPsnr = (mse) => (mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse));

  return {
    mse: mseTotal,
    psnr: toPsnr(mseTotal),
    perChannel: {
      R: { mse: mseR, psnr: toPsnr(mseR) },
      G: { mse: mseG, psnr: toPsnr(mseG) },
      B: { mse: mseB, psnr: toPsnr(mseB) },
    },
  };
}
