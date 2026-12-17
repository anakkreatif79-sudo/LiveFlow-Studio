import { generateVAPIDKeys } from 'web-push';
const keys = generateVAPIDKeys();
console.log('Simpan kedua nilai ini sebagai Environment Variables Netlify. Jangan commit private key ke GitHub.');
console.log(`WEB_PUSH_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`WEB_PUSH_VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('WEB_PUSH_SUBJECT=mailto:alamat-email-kontak-kamu');
