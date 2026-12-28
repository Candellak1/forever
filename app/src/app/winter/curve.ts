// Both the Forever mark and the two star trails are made of absolute cubic
// segments. Sample once in drawing units. Reading SVG geometry after writing
// a transform would force synchronous layout for every spark in a trail.
export function sampleCurve(path: string) {
  const values = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
  const points = [{ x: values[0], y: values[1], distance: 0 }]
  let length = 0
  for (let i = 0; i + 7 < values.length; i += 6) {
    for (let k = 1; k <= 64; k++) {
      const t = k / 64, u = 1 - t
      const axis = (j: number) => u*u*u*values[j] + 3*u*u*t*values[j+2] +
        3*u*t*t*values[j+4] + t*t*t*values[j+6]
      const x = axis(i), y = axis(i + 1)
      const prev = points[points.length - 1]
      length += Math.hypot(x - prev.x, y - prev.y)
      points.push({ x, y, distance: length })
    }
  }
  return (fraction: number) => {
    const distance = Math.min(1, Math.max(0, fraction)) * length
    let low = 0, high = points.length - 1
    while (high - low > 1) {
      const mid = (high + low) >> 1
      if (points[mid].distance < distance) low = mid
      else high = mid
    }
    const a = points[low], b = points[high]
    const t = (distance - a.distance) / (b.distance - a.distance)
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
  }
}
