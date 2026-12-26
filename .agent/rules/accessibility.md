# Rule: Accessibility (WCAG)

1. **Valid ARIA Container Semantics:** Do not put `role="textbox"` on a container that wraps non-text toolbar buttons, block action buttons, and nested controls; place textbox semantics on editable regions.
2. **Keyboard Operability:** Every interactive control (`Toolbar` buttons/popovers, `SelectionToolbar`, `BlockMenu` combobox/`aria-activedescendant`, block actions, callout type selector, accordion chevron, code copy buttons visible on `:focus-visible`, image/crop/`Excalidraw` modals) must be reachable and dismissible via keyboard (`Tab`, `Enter`, `Escape`, Arrow keys), with `type="button"` on non-submit buttons and `>= 4.5:1` WCAG AA text contrast.
3. **Popover & Modal Focus Management:** Modals require `role="dialog"`, `aria-modal="true"`, and focus trap/restoration. Opening a popover/modal must manage focus cleanly, scope `Escape` handling, and return focus to the editor/trigger on close.
4. **Safe Selector Navigation (`AuthorlyTOC`):** Always use `CSS.escape(id)` (or `document.getElementById(id)`) when jumping to heading anchors so numeric or punctuated heading IDs never throw `DOMException`.
5. **Image Alt Text Across All Paths:** Ensure `.cb-image-alt-editor` (or equivalent alt input) is available for file-uploaded, URL-inserted, and preloaded images.
