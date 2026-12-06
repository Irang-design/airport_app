function validBookingImages(images, max) {
  const prefix = 'data:image/jpeg;base64,';
  return Array.isArray(images) && images.length >= 1 && images.length <= max
    && images.every((image) => typeof image === 'string' && image.startsWith(prefix + '/9j/')
      && /^[A-Za-z0-9+/]+={0,2}$/.test(image.slice(prefix.length)));
}

function bookingImageContent(images) {
  return images.map((image_url) => ({ type: 'input_image', image_url, detail: 'high' }));
}

module.exports = { validBookingImages, bookingImageContent };
