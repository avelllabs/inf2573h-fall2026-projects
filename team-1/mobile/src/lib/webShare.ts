import { Platform, Share } from 'react-native';

import { notify } from '@/lib/confirm';

// Saving and sharing. Browsers need their own way of doing both.

export function downloadFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Uses the browser's share sheet; without one, saves the image, or copies the text when there is no image.
export async function shareOnWeb(message: string, imageUrl?: string): Promise<{ shared: boolean; note: string | null }> {
  const blob = imageUrl ? await (await fetch(imageUrl)).blob() : null;
  const file = blob ? new File([blob], 'fridgepal-badge.png', { type: 'image/png' }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ text: message, files: [file] });
      return { shared: true, note: null };
    }
    if (!file && typeof navigator.share === 'function') {
      await navigator.share({ text: message });
      return { shared: true, note: null };
    }
  } catch (error) {
    // Closing the share sheet is a choice, not a failure.
    if (error instanceof DOMException && error.name === 'AbortError') return { shared: false, note: null };
  }
  if (blob) {
    downloadFile('fridgepal-badge.png', blob);
    return { shared: true, note: 'Your badge picture was saved to your downloads.' };
  }
  await navigator.clipboard.writeText(message);
  return { shared: true, note: 'The message was copied. Paste it anywhere.' };
}

// The same text share on every platform.
export async function shareText(message: string): Promise<boolean> {
  if (Platform.OS !== 'web') return (await Share.share({ message })).action === Share.sharedAction;
  const { shared, note } = await shareOnWeb(message);
  if (note) notify('Share', note);
  return shared;
}
