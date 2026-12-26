import { useCallback, useEffect, useRef, useState } from 'react'

/** The device camera. Video stays in the page and is never sent anywhere. */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [problem, setProblem] = useState('')

  const start = useCallback(async () => {
    try {
      setProblem('')
      setStream(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }))
    } catch {
      setProblem('Can’t open the camera. Allow it in your browser, or upload a photo.')
    }
  }, [])
  const stop = useCallback(() => setStream(null), [])

  useEffect(() => {
    if (video.current) video.current.srcObject = stream
    return () => stream?.getTracks().forEach((t) => t.stop())
  }, [stream])

  return { video, on: stream !== null, problem, start, stop }
}

const LONGEST = 1280

/** Shrinks a picture so it fits in this browser's storage. */
export function shrink(source: CanvasImageSource, width: number, height: number): string {
  const k = Math.min(1, LONGEST / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * k)
  canvas.height = Math.round(height * k)
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}
