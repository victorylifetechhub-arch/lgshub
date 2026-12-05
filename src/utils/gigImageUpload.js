import { supabase } from '../lib/supabase';

/**
 * Center-crops an image to a strict 16:9 aspect ratio (1280x720)
 * and uploads it permanently to Supabase Storage (`gig-images`).
 */
export async function uploadGigImage16x9(sellerId, file) {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a valid image file (JPG, PNG, or WEBP).');
  }

  const blob16x9 = await new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      const targetAspect = 16 / 9;
      const srcAspect = img.width / img.height;

      let cropWidth = img.width;
      let cropHeight = img.height;
      let offsetX = 0;
      let offsetY = 0;

      if (srcAspect > targetAspect) {
        // Image is wider than 16:9 — crop sides
        cropWidth = img.height * targetAspect;
        offsetX = (img.width - cropWidth) / 2;
      } else {
        // Image is taller than 16:9 — crop top/bottom
        cropHeight = img.width / targetAspect;
        offsetY = (img.height - cropHeight) / 2;
      }

      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, offsetX, offsetY, cropWidth, cropHeight, 0, 0, 1280, 720);

      URL.revokeObjectURL(objectUrl);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to process 16:9 image.'));
        },
        'image/jpeg',
        0.9
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read image file.'));
    };

    img.src = objectUrl;
  });

  const filePath = `${sellerId}/gig_${Date.now()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from('gig-images')
    .upload(filePath, blob16x9, { contentType: 'image/jpeg', upsert: true });

  if (uploadError) {
    throw new Error(`Gig image upload failed: ${uploadError.message}`);
  }

  const { data } = supabase.storage.from('gig-images').getPublicUrl(filePath);
  return data.publicUrl;
}
