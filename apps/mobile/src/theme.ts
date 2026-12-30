// Visual tokens from the Figma "Sistema visivo v1" sheet.
export const colors = {
  primary: '#2F8F6B',
  green: '#3BB273',
  amber: '#F2A93B',
  amberLight: '#FCEBCB',
  amberInk: '#7A4E00',
  background: '#F6F7F4',
  ink: '#1E2A26',
  muted: '#66716B',
  line: '#E3E7E2',
  camera: '#1F2B26',
  white: '#FFFFFF',
} as const;

export const radius = { button: 16, card: 24, pill: 999 } as const;

export const type = {
  title: { fontSize: 28, fontWeight: '700' },
  subtitle: { fontSize: 20, fontWeight: '600' },
  body: { fontSize: 17, fontWeight: '400' },
  caption: { fontSize: 14, fontWeight: '400' },
} as const;
