async function preparePhotos(previewUrls) {
  const images = [];
  for (const url of previewUrls) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    const originalSize = Math.max(image.naturalWidth, image.naturalHeight);
    try {
      for (let limit = 1600; limit >= 600; limit -= 200) {
        const scale = Math.min(1, limit / originalSize);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const jpeg = canvas.toDataURL('image/jpeg', 0.8);
        if (jpeg.length <= 1_300_000) {
          images.push(jpeg);
          break;
        }
      }
    } finally {
      canvas.width = canvas.height = 0;
      image.removeAttribute('src');
    }
  }
  if (images.length !== previewUrls.length) throw new Error();
  return images;
}
