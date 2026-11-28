import { supabase } from '../lib/supabase';

/**
 * Generates both an exact SHA-256 hash and a perceptual image hash (aHash)
 * to detect duplicate photos even if resized or re-compressed.
 */
export async function computeImageFingerprints(file) {
  // 1. Exact file SHA-256
  const arrayBuffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
  const exactSha256 = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  // 2. Perceptual 16x16 Grayscale Hash (catches resized/re-encoded duplicates)
  const perceptualHash = await new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const size = 16;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      const grays = [];
      let total = 0;
      for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        grays.push(gray);
        total += gray;
      }
      const avg = total / grays.length;
      const bits = grays.map((g) => (g >= avg ? '1' : '0')).join('');
      URL.revokeObjectURL(url);
      resolve(bits);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });

  // Combine into a canonical fingerprint stored in `photo_sha256`
  return `phash_${perceptualHash}`;
}

/**
 * Checks Supabase for duplicate photos and permanently stores the seller's photo.
 */
export async function verifyAndUploadSellerPhoto(userId, file) {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a valid image file (JPG, PNG, or WEBP).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be smaller than 5MB.');
  }

  const fingerprint = await computeImageFingerprints(file);

  // Check if another seller already registered with this photo
  const { data: existing, error: lookupError } = await supabase
    .from('profiles')
    .select('id')
    .eq('photo_sha256', fingerprint)
    .neq('id', userId)
    .maybeSingle();

  if (lookupError) throw new Error(lookupError.message);
  if (existing) {
    throw new Error(
      'Duplicate Photo Detected: This portrait is already registered to another account on Lekkxy Service Hub. Each seller must upload an original, live portrait of themselves.'
    );
  }

  const fileExt = file.name.split('.').pop();
  const filePath = `${userId}/portrait_${Date.now()}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from('seller-verifications')
    .upload(filePath, file, { upsert: true });

  if (uploadError) throw new Error(`Storage upload failed: ${uploadError.message}`);

  const { data: publicUrlData } = supabase.storage
    .from('seller-verifications')
    .getPublicUrl(filePath);

  return {
    avatarUrl: publicUrlData.publicUrl,
    fingerprint,
  };
}
