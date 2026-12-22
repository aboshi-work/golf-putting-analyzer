/** @type {const} */
const themeColors = {
  primary: { light: '#0B6B3A', dark: '#4CD08A' },
  background: { light: '#FFFFFF', dark: '#0B0E0C' },
  surface: { light: '#F3F5F3', dark: '#151A17' },
  foreground: { light: '#101512', dark: '#F2F5F3' },
  muted: { light: '#5C665F', dark: '#9BA69F' },
  border: { light: '#E3E7E3', dark: '#28302B' },
  success: { light: '#1A7A3E', dark: '#66CC82' },
  warning: { light: '#C77700', dark: '#FFB74D' },
  error: { light: '#C62828', dark: '#F0625F' },
  accent: { light: '#8A6100', dark: '#E0B245' },
  // primary で塗った面の上の文字（ダークの primary は明るい緑なので暗い文字にしてコントラストを確保）
  onPrimary: { light: '#FFFFFF', dark: '#06170D' },
};

module.exports = { themeColors };
