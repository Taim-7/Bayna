# Bayna 1.1.0

Offline Arabic–English book comparison. Extract the release ZIP and open **Bayna.html** in current desktop Edge or Chrome. No installer, server, account, or extra files are needed. No public hosting is involved.

## Use

- Open the original on the Arabic side and the translation on the English side. **Try a sample** opens deliberately mismatched three-page English and two-page Arabic PDFs.
- **Align passages** turns on a temporary setup view. Click a line in each book or scroll each book to the guide. **Link these lines** saves the pair and moves both books together thereafter. **Cancel** returns both books to exactly where they were. **Match page tops** aligns the current physical pages or text parts from their starts.
- **Scroll separately**, a pane's up/down buttons, or Alt+wheel disentangles the two. Additional matching points help after a chapter break or other stretch where the books diverge. Matching is proportional between points and moves a page per page outside them; it does not look at meaning.
- Search different phrases for each language in **Find**. **Contents** opens built-in PDF bookmarks or Word headings if present. Jumping from either panel leaves the other book in place. Each pane has its own page box and zoom.
- Drag the divider to resize the panes. The divider also responds to arrow keys, Home/End, and Enter to centre. Shift-click aligns one line without changing mode. A starts alignment, L sets separate/linked scrolling, and Ctrl+S saves a session.
- To restore, open the session file and then choose the same books. The file contains fingerprints, positions, matching points, and view settings. Version 1 sessions migrate without writing to the old file or copying review-note data. If an old browser copy exists, it remains untouched. Explicitly forgetting the new copy prevents it from appearing as a fallback.
- Optional browser storage is separate from the downloaded session. [Local file storage varies by browser](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage). A downloaded session is the portable backup.

## Supported files and limits

- PDF up to 256 MiB and 5,000 physical pages per book. [Mozilla PDF.js](https://mozilla.github.io/pdf.js/) paints the original page; embedded text search can be imperfect, particularly for Arabic encodings. Scans without text can be viewed but not searched. No OCR, active PDF actions, external links, or password-protected PDFs.
- DOCX up to 64 MiB and 24 MiB of text XML. The Word view uses fixed-width reflowed parts, not original Word pagination. Text, common heading styles and available Word footnote/endnote text are extracted. Compare PDFs if you need accurate printed layouts, illustrations, or complex formatting. The reader never writes to originals.
- Self-contained build with CSP-hashed inline module, browser Blob worker, offline PDF fonts, CMaps, image decoders and a bundled Arabic font. Third-party licensing is in Help. App reports are not networked, and users should open files from trusted sources.

## Building and verifying

Use Node 24. Run `npm ci`, then `npm run build`. The output defaults to `dist/Bayna.html`; set `BAYNA_OUT_DIR` to build elsewhere.

For QA, provide a temporary `TESTDIR`, a Chromium binary as `CHROME`, and `BAYNA_OLD_APP` pointing to the original 1.0 HTML. Install Python packages pymupdf, pillow and python-docx. Run `python tests/fixtures.py`, `npm test`, `node tests/make-legacy.mjs`, then `npm run verify`. Set `APP_FILE` if testing an extracted build outside dist. The legacy helper uses the actual old app to generate a migration input. All books used for QA are synthetic. Test scripts do not publish anything. Native Windows, arbitrary DOCX styles and all PDF text encodings are not certified.
