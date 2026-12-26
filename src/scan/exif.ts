/**
 * The focal length a photo was taken with, as it would be on 35 mm film, if the file says so. Most phones write it.
 * It has to be read from the file itself: a canvas throws it away.
 */
export async function lensIn(file: Blob): Promise<number | undefined> {
  const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer())
  try {
    if (v.getUint16(0) !== 0xffd8) return
    let at = 2
    while (v.getUint16(at) !== 0xffe1 || v.getUint32(at + 4) !== 0x45786966) {
      if (v.getUint8(at) !== 0xff || v.getUint16(at) === 0xffda) return
      at += 2 + v.getUint16(at + 2)
    }
    const start = at + 10
    const little = v.getUint16(start) === 0x4949
    const find = (list: number, tag: number) => {
      for (let i = 0; i < v.getUint16(list, little); i++) {
        const row = list + 2 + i * 12
        if (v.getUint16(row, little) === tag) return row + 8
      }
    }
    const more = find(start + v.getUint32(start + 4, little), 0x8769)
    const row = more && find(start + v.getUint32(more, little), 0xa405)
    const mm = row && v.getUint16(row, little)
    return mm && mm > 8 && mm < 400 ? mm : undefined
  } catch {
    // Ran off the end: a cut-short header. The photo is still fine.
    return
  }
}
