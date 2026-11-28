// Gives the Notch pages the row layout of the rest of the Kohako window
// (hub/ui.ts `row`): a setting's label with its hint underneath on the left,
// its controls on the right. It only moves nodes the sections built — nothing
// is removed or rewritten, and the references the sections keep stay valid.

/** A `.row` opening with its `<label>` gets the label, and the hint right after it, in a left column. */
export function polish(root: HTMLElement) {
  for (const row of root.querySelectorAll<HTMLElement>(".row:not(.polished)")) {
    row.classList.add("polished");
    const label = row.firstElementChild;
    if (!(label instanceof HTMLLabelElement)) continue;
    // An empty label only indents the row under the one above: it continues that item.
    if (!label.textContent?.trim()) {
      row.classList.add("continues");
      continue;
    }
    const text = document.createElement("div");
    text.className = "row-text";
    row.insertBefore(text, label);
    text.append(label);
    // "Updates [switch] Tell me when…": the line after a lone switch describes the setting.
    const rest = [...row.children].filter((c) => c !== text);
    if (rest.length === 2 && rest[0].classList.contains("switch") && rest[1].matches("span.hint")) {
      text.append(rest[1]);
    }
    // Only a card's own items take the hint below them: inside a list (an integration's
    // fields) the hint speaks for the whole entry and stays under it.
    const next = row.parentElement?.tagName === "SECTION" ? row.nextElementSibling : null;
    if (next instanceof HTMLDivElement && next.classList.contains("hint") && !next.classList.contains("row")) {
      text.append(next);
    }
    row.classList.add("labelled");
  }
}

const watched = new WeakSet<HTMLElement>();

/** Polishes now and again whenever a section redraws part of itself. */
export function keepPolished(root: HTMLElement) {
  polish(root);
  if (watched.has(root)) return;
  watched.add(root);
  // A second pass finds every row already polished and changes nothing, so this settles.
  new MutationObserver(() => polish(root)).observe(root, { childList: true, subtree: true });
}
