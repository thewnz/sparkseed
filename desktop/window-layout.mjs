export const mainWindowSize = { width: 1150, height: 790, minWidth: 640, minHeight: 450 };
export const sidebarSize = { min: 212, max: 372, initial: 242 };

export function normalizeSidebarWidth(width) {
  return Number.isFinite(width)
    ? Math.round(Math.min(sidebarSize.max, Math.max(sidebarSize.min, width)))
    : sidebarSize.initial;
}

export function isWindowBounds(bounds) {
  return Boolean(bounds && ['x', 'y', 'width', 'height'].every(key => Number.isSafeInteger(bounds[key]))
    && bounds.width > 0 && bounds.height > 0);
}

export function fitMainWindow(bounds, workArea) {
  const area = {
    x: Number.isFinite(workArea?.x) ? Math.round(workArea.x) : 0,
    y: Number.isFinite(workArea?.y) ? Math.round(workArea.y) : 0,
    width: Number.isFinite(workArea?.width) && workArea.width > 0 ? Math.round(workArea.width) : mainWindowSize.width,
    height: Number.isFinite(workArea?.height) && workArea.height > 0 ? Math.round(workArea.height) : mainWindowSize.height,
  };
  const minWidth = Math.min(mainWindowSize.minWidth, area.width);
  const minHeight = Math.min(mainWindowSize.minHeight, area.height);
  const width = Math.min(area.width, Math.max(minWidth, Math.round(bounds?.width ?? mainWindowSize.width)));
  const height = Math.min(area.height, Math.max(minHeight, Math.round(bounds?.height ?? mainWindowSize.height)));
  const x = bounds ? Math.max(area.x, Math.min(Math.round(bounds.x), area.x + area.width - width)) :
    area.x + Math.round((area.width - width) / 2);
  const y = bounds ? Math.max(area.y, Math.min(Math.round(bounds.y), area.y + area.height - height)) :
    area.y + Math.round((area.height - height) / 2);
  return { x, y, width, height, minWidth, minHeight };
}
