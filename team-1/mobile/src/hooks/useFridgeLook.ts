import { isPaper, THEMES, type ThemeId, useTheme } from '@/theme/theme';

export interface FridgeLook {
  window: string;
  header: string;
  headerText: string;
  inner: string;
  shelf: string;
  foot: string;
  footText: string;
  // Page background behind every screen.
  page: string;
}

// The sky-blue pixel fridge on cream.
const PIXEL: FridgeLook = { window: '#CDE7F7', header: '#E4F3FA', headerText: '#4A6976', inner: '#EFF9FA', shelf: '#9CC8D5', foot: '#B6DCE9', footText: '#3F5F6C', page: '#FFF6E5' };

// The fridge's colours for any theme, so a look can be previewed before it's picked.
export function fridgeLookFor(id: ThemeId): FridgeLook {
  const theme = THEMES[id];
  const c = theme.colors;
  if (isPaper(theme)) {
    return { window: c.background, header: c.background, headerText: c.ink, inner: c.background, shelf: c.shelf, foot: c.background, footText: c.ink, page: c.background };
  }
  if (id === 'play') {
    return { window: '#2B59FF', header: '#2B59FF', headerText: '#FFFFFF', inner: c.background, shelf: c.yellow, foot: '#2B59FF', footText: '#FFFFFF', page: c.background };
  }
  return PIXEL;
}

// The fridge's colours and the page behind every screen, set by the active theme.
export function useFridgeLook(): FridgeLook {
  const theme = useTheme();
  return fridgeLookFor(theme.id);
}
