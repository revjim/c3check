/**
 * Copy to the clipboard, in the two ways a browser might allow it.
 *
 * `navigator.clipboard` is unavailable over plain HTTP and in a few browsers
 * that people running an old machine to research their grandparents genuinely
 * still use, so a hidden textarea and `execCommand` is the fallback rather than
 * a failure.
 *
 * Extracted the moment there was a second caller. Two copies of a fallback this
 * fiddly would be fixed in one of them.
 */

/** True if the text reached the clipboard by either route. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyViaTextarea(text);
  }
}

function copyViaTextarea(text: string): boolean {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.append(field);
  field.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  field.remove();
  return ok;
}
