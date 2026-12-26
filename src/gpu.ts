/** Whether the browser will really hand over a graphics card. Some have the feature and still say no. */
export const hasGraphicsCard = async (): Promise<boolean> => {
  const gpu = (navigator as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu
  return Boolean(await gpu?.requestAdapter().catch(() => null))
}
