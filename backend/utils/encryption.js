const CryptoJS = require('crypto-js');

const KEY = process.env.ENCRYPTION_KEY || 'default_key_change_in_production!!';

const encrypt = (text) => {
  if (!text) return '';
  return CryptoJS.AES.encrypt(text, KEY).toString();
};

const decrypt = (ciphertext) => {
  if (!ciphertext) return '';
  try {
    const bytes = CryptoJS.AES.decrypt(ciphertext, KEY);
    return bytes.toString(CryptoJS.enc.Utf8);
  } catch {
    return '';
  }
};

module.exports = { encrypt, decrypt };
