// Client-safe half of lib/house/layer.ts: what the HOUSE_LAYER cookie means.
export type HouseLayerMode = 'auto' | 'off' | 'on'

export const parseHouseLayer = (value?: null | string): HouseLayerMode =>
  value === '0' ? 'off' : value === '1' ? 'on' : 'auto'
