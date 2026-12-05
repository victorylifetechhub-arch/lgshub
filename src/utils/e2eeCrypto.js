import { supabase } from '../lib/supabase';

const STORAGE_PREFIX = 'lshub_e2ee_priv_';

/**
 * Ensures the logged-in user has an ECDH P-256 keypair in localStorage
 * and publishes their public JWK to `profiles.public_key` so peers can derive shared secrets.
 */
export async function ensureUserKeyPair(userId) {
  const storageKey = `${STORAGE_PREFIX}${userId}`;
  let privateJwkStr = localStorage.getItem(storageKey);

  if (privateJwkStr) {
    // Check if public_key is already saved in Supabase
    const { data: profile } = await supabase
      .from('profiles')
      .select('public_key')
      .eq('id', userId)
      .single();

    if (profile?.public_key) {
      return JSON.parse(privateJwkStr);
    }
  }

  // Generate fresh ECDH P-256 keypair
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );

  const exportedPrivate = await window.crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const exportedPublic = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);

  localStorage.setItem(storageKey, JSON.stringify(exportedPrivate));

  await supabase
    .from('profiles')
    .update({ public_key: JSON.stringify(exportedPublic) })
    .eq('id', userId);

  return exportedPrivate;
}

/**
 * Derives a shared AES-GCM-256 symmetric key between myPrivateJwk and peerPublicJwkStr.
 */
async function deriveSharedAesKey(myPrivateJwk, peerPublicJwkStr) {
  const privateKey = await window.crypto.subtle.importKey(
    'jwk',
    myPrivateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );

  const peerPublicKey = await window.crypto.subtle.importKey(
    'jwk',
    JSON.parse(peerPublicJwkStr),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  return window.crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function bufferToBase64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function base64ToBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Encrypts plaintext with AES-GCM using the ECDH shared secret.
 */
export async function encryptChatMessage(plaintext, myPrivateJwk, peerPublicJwkStr) {
  const aesKey = await deriveSharedAesKey(myPrivateJwk, peerPublicJwkStr);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encoded
  );

  return {
    ciphertext: bufferToBase64(cipherBuffer),
    iv: bufferToBase64(iv),
  };
}

/**
 * Decrypts ciphertext with AES-GCM using the ECDH shared secret.
 */
export async function decryptChatMessage(ciphertextB64, ivB64, myPrivateJwk, peerPublicJwkStr) {
  try {
    const aesKey = await deriveSharedAesKey(myPrivateJwk, peerPublicJwkStr);
    const decryptedBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(base64ToBuffer(ivB64)) },
      aesKey,
      base64ToBuffer(ciphertextB64)
    );
    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    return '[Encrypted with a previous device key]';
  }
}
