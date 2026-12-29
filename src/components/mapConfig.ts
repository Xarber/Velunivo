import {defaultStyle} from '../core/mapPalette';
export const mapStyle = process.env.EXPO_PUBLIC_MAP_STYLE_URL || defaultStyle;
export const offlineEnabled = process.env.EXPO_PUBLIC_ALLOW_OFFLINE_DOWNLOADS === 'true' && !!process.env.EXPO_PUBLIC_MAP_STYLE_URL;
