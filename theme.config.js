/** @type {const} */
const themeColors = {
  primary: { light: '#0E4A34', dark: '#86CFAA' },
  background: { light: '#FFFFFF', dark: '#0C1110' },
  surface: { light: '#F4F6F4', dark: '#161C19' },
  foreground: { light: '#111613', dark: '#F1F4F2' },
  muted: { light: '#5F6862', dark: '#9AA59E' },
  border: { light: '#E0E4E1', dark: '#2A322D' },
  success: { light: '#14633F', dark: '#86CFAA' },
  warning: { light: '#C77700', dark: '#FFB74D' },
  error: { light: '#C62828', dark: '#F0625F' },
  accent: { light: '#5F6862', dark: '#9AA59E' },
  // primary で塗った面の上の文字（ダークの primary は明るい緑なので暗い文字にしてコントラストを確保）
  onPrimary: { light: '#FFFFFF', dark: '#08130D' },
};

module.exports = { themeColors };
