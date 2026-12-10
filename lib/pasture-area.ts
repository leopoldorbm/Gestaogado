export interface HectareValue {
  area_hectares?: number | string | null
}

function validHectares(value: number | string | null | undefined): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export function sumHectares(areas: readonly HectareValue[]): number {
  return areas.reduce((total, area) => total + validHectares(area.area_hectares), 0)
}

export function calculateUsefulArea(grossArea: number, internalArea: number): number {
  const gross = validHectares(grossArea)
  const internal = validHectares(internalArea)
  return Math.max(0, gross - internal)
}
