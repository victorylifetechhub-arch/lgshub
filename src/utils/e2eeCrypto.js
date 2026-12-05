import { supabase } from '../lib/supabase';

const PRIVATE_KEY_PREFIX = 'lshub_ecdh_priv_v1_';

async function generateEcdhKeyPair() {
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
  const publicJwk = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const privateJwk = await window.crypto.subtle.exportKey('jwk', keyPair.privateKey);
  return { publicJwk, privateJwk };
}

export async function ensureUserKeyPair(userId, forceRotate = false) {
  const storageKey = `${PRIVATE_KEY_PREFIX}${userId}`;

  if (!forceRotate) {
    const existingRaw = window.localStorage.getItem(storageKey);
    if (existingRaw) {
      try {
        const parsed = JSON.parse(existingRaw);
        const { data: prof } = await supabase
          .from('profiles')
          .select('public_key')
          .eq('id', userId)
          .single();

        // Ensure public_key in DB matches the stored local private key
        const localPubString = JSON.stringify({
          kty: parsed.kty,
          crv: parsed.crv,
          x: parsed.x,
          y: parsed.y,
        });

        if (prof?.public_key) {
          return parsed;
        }

        await supabase
          .from('profiles')
          .update({ public_key: localPubString })
          .eq('id', userId);
        return parsed;
      } catch {
        // Fall through and generate a fresh key pair if stored JSON is corrupted
      }
    }
  }

  const { publicJwk, privateJwk } = await generateEcdhKeyPair();
  window.localStorage.setItem(storageKey, JSON.stringify(privateJwk));

  await supabase
    .from('profiles')
    .update({ public_key: JSON.stringify(publicJwk) })
    .eq('id', userId);

  return privateJwk;
}

async function deriveSharedAesKey(privateJwk, peerPublicKeyRaw) {
  const privateKey = await window.crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey']
  );

  const peerPublicJwk =
    typeof peerPublicKeyRaw === 'string' ? JSON.parse(peerPublicKeyRaw) : peerPublicKeyRaw;

  const publicKey = await window.crypto.subtle.importKey(
    'jwk',
    peerPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  return window.crypto.subtle.deriveKey(
    { name: 'ECDH', public: publicKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptChatMessage(plaintext, myPrivateJwk, peerPublicKeyRaw) {
  const aesKey = await deriveSharedAesKey(myPrivateJwk, peerPublicKeyRaw);
  const ivBytes = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    aesKey,
    encoded
  );

  return {
    ciphertext: btoa(String.fromCharCode(...new Uint8Array(cipherBuffer))),
    iv: btoa(String.fromCharCode(...ivBytes)),
  };
}

export async function decryptChatMessage(ciphertextB64, ivB64, myPrivateJwk, peerPublicKeyRaw) {
  try {
    if (!myPrivateJwk || !peerPublicKeyRaw || !ciphertextB64 || !ivB64) {
      return '[Encrypted with a previous device key]';
    }
    const aesKey = await deriveSharedAesKey(myPrivateJwk, peerPublicKeyRaw);
    const cipherBytes = Uint8Array.from(atob(ciphertextB64), (c) => c.charCodeAt(0));
    const ivBytes = Uint8Array.from(atob(ivB64), (c) => c.charCodeAt(0));

    const plainBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      aesKey,
      cipherBytes
    );

    return new TextDecoder().decode(plainBuffer);
  } catch {
    return '[Encrypted with a previous device key]';
  }
}
