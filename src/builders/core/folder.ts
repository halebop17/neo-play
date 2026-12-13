// Writing straight into a folder the player picked (File System Access API: Chrome and Edge on a computer), for outputs too big to download
// as one file. Builder.astro asks for the folder when Build is clicked (the browser only opens the picker right after a click).

/** true when this browser can write into a picked folder */
export const canPickFolder = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/** Writes (or overwrites) one file in dir */
export async function saveFile(dir: FileSystemDirectoryHandle, name: string, data: Uint8Array | string): Promise<void> {
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  try {
    await w.write(data as FileSystemWriteChunkType);
    await w.close();
  } catch (e) {
    await w.abort().catch(() => {});
    throw new Error(`could not write ${name} into your folder: ${(e as Error).message}`);
  }
}
