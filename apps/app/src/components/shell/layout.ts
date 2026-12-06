import { useWindowDimensions } from 'react-native';
import { breakpoints } from '@familydream/ui';

export const SIDEBAR_WIDTH = 248;
export const CONTENT_MAX_WIDTH = 1100;

/** Responsive helpers shared by the shell and parent screens. */
export function useLayout() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= breakpoints.desktop;
  const isTablet = width >= breakpoints.tablet;
  const contentWidth = Math.min(CONTENT_MAX_WIDTH, isDesktop ? width - SIDEBAR_WIDTH : width);
  /** number of grid columns that fit comfortably */
  const columns = contentWidth >= 960 ? 3 : contentWidth >= 640 ? 2 : 1;
  return { width, isDesktop, isTablet, contentWidth, columns };
}
