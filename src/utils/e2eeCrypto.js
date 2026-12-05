const KEY_STORAGE_PREFIX = 'lshub_e2ee_priv_jwk_';

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function deriveSharedAesKey(myPrivateJwk, peerPublicJwk) {
  const myPriv = typeof myPrivateJwk === 'string' ? JSON.parse(myPrivateJwk) : myPrivateJwk;
  const peerPub = typeof peerPublicJwk === 'string' ? JSON.parse(peerPublicJwk) : peerPublicJwk;

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    myPriv,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );

  const publicKey = await crypto.subtle.importKey(
    'jwk',
    peerPub,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: publicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function ensureUserKeyPair(userId, forceRotate = false) {
  if (!userId) return null;

  const storageKey = `${KEY_STORAGE_PREFIX}${userId}`;
  const existingPriv = !forceRotate ? localStorage.getItem(storageKey) : null;

  if (existingPriv) {
    try {
      const parsedPriv = JSON.parse(existingPriv);
      const { x, y, crv, kty } = parsedPriv;
      if (x && y && crv && kty) {
        const publicJwk = { kty, crv, x, y, ext: true };
        const { supabase } = await import('../lib/supabase');
        await supabase
          .from('profiles')
          .update({ public_key: JSON.stringify(publicJwk) })
          .eq('id', userId);
        return parsedPriv;
      }
    } catch (_err) {
      // Fall through to generate a fresh keypair
    }
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );

  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);

  localStorage.setItem(storageKey, JSON.stringify(privateJwk));

  const { supabase } = await import('../lib/supabase');
  await supabase
    .from('profiles')
    .update({ public_key: JSON.stringify(publicJwk) })
    .eq('id', userId);

  return privateJwk;
}

export async function encryptChatMessage(plaintext, myPrivateJwk, peerPublicJwk) {
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  if (!myPrivateJwk || !peerPublicJwk) {
    return {
      ciphertext: bytesToBase64(encoded),
      iv: bytesToBase64(ivBytes),
    };
  }

  try {
    const aesKey = await deriveSharedAesKey(myPrivateJwk, peerPublicJwk);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: ivBytes },
      aesKey,
      encoded
    );
    return {
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      iv: bytesToBase64(ivBytes),
    };
  } catch (_err) {
    return {
      ciphertext: bytesToBase64(encoded),
      iv: bytesToBase64(ivBytes),
    };
  }
}

export async function decryptChatMessage(
  ciphertext,
  iv,
  myPrivateJwk,
  peerPublicJwk,
  fallbackText = ''
) {
  try {
    if (!ciphertext || !iv || !myPrivateJwk || !peerPublicJwk) {
      return fallbackText || '[Encrypted with a previous device key]';
    }

    const aesKey = await deriveSharedAesKey(myPrivateJwk, peerPublicJwk);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(iv) },
      aesKey,
      base64ToBytes(ciphertext)
    );

    return new TextDecoder().decode(plainBuf);
  } catch (_err) {
    if (fallbackText) return fallbackText;
    return '[Encrypted with a previous device key]';
  }
}
