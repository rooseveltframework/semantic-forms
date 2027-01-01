## 5.4.1

- Breaking: Renamed the `seperator` class in a range field's label to `separator`.
- Reduced the size of `semantic-forms.css` by 35% and `semantic-forms.min.js` by 20%.
- Fixed an error when importing the library in Node.js, such as in an app that renders on a server.
- Fixed the `main` file in `package.json` needing files that are not in the package.
- Fixed the unminified builds having their whitespace removed.
- Fixed the standalone builds not declaring their global variable on pages with an AMD loader.
- Fixed garbled symbols in shortcut hints on pages that do not declare a character encoding.
- Fixed deprecation warnings when compiling the Sass source with some versions of Sass.
- Fixed inputs not being enhanced when they have no `type`, or an unknown or upper-case one.
- Fixed fields whose label is not in a `<dt>` being only partly enhanced.
- Fixed `col-#` and `colspan-#` classes doing nothing on the `<dd>` of a checkbox, or of a group of checkboxes or radios.
- Fixed classes such as `col-12` and `colspan-10` being treated as `col-1` and `colspan-1`.
- Fixed an error in keyboard shortcuts when the browser autofills a field.
- Fixed keyboard shortcuts doing nothing for a field in a closed tab.
- Fixed keyboard shortcuts for special characters on keyboard layouts that type them with other keys.
- Fixed the keyboard shortcut of a field that was removed from the page still blocking its key.
- Fixed duplicate keyboard shortcuts not being reported when one is upper case and the other is lower case.
- Fixed an empty hint being drawn for an empty `data-focus-key`.
- Fixed undoing a cleared field with caps lock on, and redoing it with ctrl+shift+z.
- Fixed undo in one field restoring another that was cleared.
- Fixed an error when undoing after clearing a file field.
- Fixed an error when pressing enter in a `data-auto-grow` field outside a `<form>`.
- Fixed textareas getting the wrong number of rows with `line-height: normal` or `box-sizing: content-box`.
- Fixed the page scrolling while typing in a tall textarea near the end of the page.
- Fixed ranges, file fields, textareas, and `aria-invalid` being out of date after a form is reset.
- Fixed `aria-invalid` staying on the other radios in a required group after one is picked.
- Fixed an app's own `aria-invalid` being removed.
- Fixed screen readers not reading `data-invalid-text` with its field.
- Fixed an invalid field in a closed tab not being shown when its form is submitted.
- Fixed a tab without a `<legend>` taking the one from a fieldset nested inside it.
- Fixed switches with an `id` not being enhanced outside a `<dl>`.
- Fixed switches being draggable in a disabled `<fieldset>`, or with the right mouse button.
- Fixed a click on a switch being ignored after dragging it by touch.
- Fixed an app's own button being hidden beside a disabled textarea.
- Fixed the show password button not being reachable with the keyboard.
- Fixed color fields leaving space for a clear button that is never shown.
- Fixed the clear button not being hidden in Safari on a password field that is disabled later.
- Fixed buttons not animating when pressed.
- Fixed text being off center in browsers that block reading a canvas, such as Firefox with `privacy.resistFingerprinting`.
- Fixed the focus ring having too little contrast on nested fieldsets in light mode.
- Fixed tooltips staying on the page in Firefox after their element is removed.
- Fixed an empty tooltip showing when a title is emptied during the `delay`.
- Fixed line breaks in titles being lost in tooltips.
- Fixed a deprecation warning in Chrome from the tooltip styles.
- Updated dependencies.

## 5.4.0

- Added support for putting the `light` or `dark` class on the page, or on any other element around a form, rather than on each form, table, and button. When there is more than one, the closest to the form decides. The `light` class already worked on `<html>` and `<body>`.
- Changed tooltips and the page's `--semanticFormsPageBgColor` variable to follow a `light` or `dark` class on `<body>` too. They only followed one on `<html>`.
- Fixed forms and tables with the `dark` class being printed with light text on white paper. They are now printed in light mode, as they already were when it is the system that is in dark mode.
- Fixed the browser's own parts of a form, such as a select's menu, being drawn dark on a form with the `light` class when the system is in dark mode and the page supports both.
- Fixed forms inside a shadow root not following the system's dark mode.
- Fixed the calendar icon in date fields being drawn black in dark mode in Chromium browsers.
- Updated dependencies.

## 5.3.22

- Added `delay` and `skip` options to the tooltips. `delay` waits the given number of milliseconds before showing a tooltip on hover or keyboard focus, and `skip` is a selector for elements that keep the browser's own title tooltip, such as `'[data-semantic-forms-clear]'` for the clear buttons.
- Fixed a bug preventing a tooltip's arrow from pointing at the middle of its element when the tooltip is pushed in from the edge of the window.

## 5.3.21

- Added tooltips, a separate entry point at `semantic-forms/tooltips` that shows an element's `title` as a styled tooltip instead of the browser's own. It works with or without the rest of Semantic Forms.
- Updated dependencies.

## 5.3.20

- Fixed a checkbox or radio in a group being drawn narrower than the others when its label was long enough to wrap. The label was squeezing the control to make room for itself.
- Fixed a disabled or `readonly` file input throwing an error that left every field after it in the form unenhanced.
- Fixed a field with both `data-auto-grow` and `data-focus-key` throwing an error, and its shortcut focusing nothing.
- Fixed a single checkbox or radio being reported as having no label, and left unenhanced, when the `<dl>` or `<div>` around it had an `id`.
- Fixed the `opt` and `cmd` focus modifiers being accepted but never working. `win` is now accepted too, as another name for `meta`.
- Fixed a keyboard shortcut also firing when another modifier was held alongside its own, so a shortcut on ctrl no longer fires for ctrl and alt together.
- Fixed a shortcut's hint reading `undefined` on an operating system that could not be detected. It now says `Meta`.
- Fixed the arrow keys not moving between tabs inside a shadow root.
- Fixed a `table.semanticForms` added to the page after it loaded not being enhanced unless a form was added with it.
- Fixed undo not restoring a textarea emptied by its clear button, and redo never working for any field. Both now fire an `input` event, so autosizing and the app's own listeners hear about the change.
- Fixed `semanticForms.reinitialize()` with no form rescanning the last shadow root passed to `semanticForms` rather than the document. It can now also be given a document or shadow root to rescan.
- Fixed fields without an `id` sharing one message when `setInvalid` was called on more than one of them.
- Fixed an autosizing textarea that started out hidden, such as one in a tab not yet shown, getting the wrong number of rows. Textareas are now resized when their width changes too, such as when the window is resized.
- Fixed `semanticForms()` throwing when called from a script in the `<head>`. It now waits for the page to load.
- Fixed forms removed from the page before they were scrolled into view being kept in memory, and a web font that started loading later in the page's life not causing its forms to be measured again.
- Updated dependencies.

## 5.3.19

- Fixed a vertical tab strip changing width, moving the panels beside it, when its widest tab was hovered or selected. A tab now reaching the strip's edge takes the inset into its padding, so its label stays put and lines up with the others.
- Updated dependencies.

## 5.3.18

- Added vertical tabs. Put the `vertical` class on a `tabs` group to show the tabs in a column beside the panels.
- Fixed `--semanticFormsFocusColor` to meet the 3:1 contrast WCAG asks of a focus indicator.
- Fixed every animation to respect `prefers-reduced-motion`, rather than only the switch.
- Fixed autofilled fields to stay marked as autofilled.
- Fixed `aria-invalid` not being set on a field the stylesheet outlines on `:user-invalid`, so a field the browser considers invalid said nothing to a screen reader unless `setInvalid` had marked it.
- Fixed a help icon's text not reaching a screen reader on a group of checkboxes or radios, where the title sits on the group's label and describes none of the fields.
- Fixed the documentation site having no `color-scheme` meta tag, which made a visitor whose system is dark get a white page before the stylesheets arrived, and not following the system's light or dark setting when it changed while a page was open.
- Fixed `semanticForms.scss` not compiling from the npm package, since the `styles` folder it pulls its partials from was left out of the package. It's now included, and the package declares its Sass entry point, so a Sass stylesheet can `@use "pkg:semantic-forms"` with Sass's Node.js package importer.
- Updated dependencies.

## 5.3.17

- Added `semanticForms.setInvalid(field, message, options)` and `semanticForms.clearInvalid(field)`, which mark a field invalid from your own code with a message saying why.
- Added a `semanticFormsButton` class, which styles a button outside a form like the ones in one.
- Added a `--semanticFormsCursor` variable, for the pointer over buttons, checkboxes, selects and the like.
- Added a `data-display-format` attribute for ranges with `data-display-value`, with `{value}` standing for the value, such as `{value}%`. In a `customLayout` element, a range with `data-display-value` now keeps the `<output>` for it up to date.
- Altered `--semanticFormsPageBgColor` to now set on the page's root element too, so the page can be painted with it. Forms in dark mode now set `color-scheme: dark` so things like date pickers and scrollbars are drawn dark.
- Added a `data-semantic-forms-clear` attribute for the clear button. And clearing a field now fires a `change` event as well as an `input` event.
- Fixed a keyboard listener being added every time a form was added to the page, since the enhancement runs again for each one. There's one for all of them now.
- Fixed a form inside a `<dialog>` or a popover, or one holding only a button, shrinking to nothing.
- Fixed a field without an id not having its control enhanced, so a switch without one wasn't given its role or dragging.
- Fixed a field whose id has characters a selector gives a meaning to, such as `tag:title`, stopping the enhancement of that field and every field after it.
- Fixed a help icon or required asterisk whose title holds quotes or markup breaking the label.
- Fixed `data-auto-grow` dropping the field's name, class, and other attributes when it turns an input into a textarea.
- Fixed enhancing a textarea firing an `input` event on it, which an app would take as the user having changed it.
- Updated dependencies.

## 5.3.16

- Fixed the search icon still looking jagged at 100% scale. It was drawn on a 24 unit grid but shown at 18px, so its 1.5px lines and its circle fell between pixels. It's now drawn on an 18 unit grid, one unit to a pixel, with 2px lines placed on whole pixels, which makes it crisp and a little bolder.

## 5.3.15

- Fixed the search icon looking jagged on displays scaled by a fraction, such as 125%. Its image said it was 14px square, but it's drawn at 18px, so browsers drew it at 14px and then stretched it.
- Updated dependencies.

## 5.3.14

- Added a `customLayout` class for laying out a form yourself while keeping the recommended `<dl>`, `<dt>` and `<dd>` markup.
- Added a `--semanticFormsPageBgColor` variable holding the page background each theme is designed against, `#fff` in light mode and `#000` in dark mode.
- Made the library's styles for the controls themselves, and its CSS variables, carry almost no selector weight, so an app's ordinary rules override them without needing an id or `!important`.
- Fixed fields outside a `<dl>` keeping room on their right for a clear button, or for the show password button, that the enhancement only ever adds inside a `<dd>`. Short fields, such as a narrow number field, had their text cut off. Fields in the grid layout are unchanged.
- Fixed color fields outside a `<dl>` being stretched to the full width of their container, with room for a clear button they do not have. That sizing is now only applied in the grid layout.
- Fixed the select arrow sitting off center when `--semanticFormsInputHeight` or the height of a select is overridden. It was placed a fixed distance from the top, which only centered it at the default height.
- Fixed the message beside an invalid field being drawn in the text color rather than the invalid color in a form with the `light` class.
- Updated dependencies.

## 5.3.13

- Fixed a table's caption having the edge of its first or last letter cut off, since the table clips its contents to its rounded corners.
- Fixed a table with a `<tfoot>` drawing two borders along its bottom, and no border between its body and its footer. The last row of the table now draws no bottom border, whichever part of the table it is in.
- Updated dependencies.

## 5.3.12

- Improved page load performance on pages with many forms.
- Updated dependencies.

## 5.3.11

- Removed the comments naming each module's path from the unminified builds in `dist`. They marked themselves as licenses, so a project bundling this one ended up with a `*.LICENSE.txt` file full of them.
- Updated dependencies.

## 5.3.10

- Added the ability to decide which tab is selected by default in the tab pattern.

## 5.3.9

- Fixed nested fieldsets in tab boxes.
- Updated dependencies.

## 5.3.8

- Fixed tabs in a nested fieldset.
- Updated dependencies.

## 5.3.7

- Fixed details/summary styling.
- Updated dependencies.

## 5.3.6

- Added support for the HTML `switch` attribute on checkboxes. Browsers with native support render their own switch; elsewhere Semantic Forms draws one, applies the `switch` ARIA role, and supports dragging the thumb to toggle it.
- Added `col-1` through `col-5` classes for placing a field in a particular grid column, which can be combined with `colspan-#`. Like spans, positions fall back to normal flow when the form narrows to fewer columns than the class asks for.
- Added a `--semanticFormsInputColumnMaxWidth` variable, defaulting to `1fr`, which sets the widest an input column in the layout grid may grow. `--semanticFormsInputMaxWidth` is unchanged and still caps the field itself within its column.
- Added tab support. An element with the `tabs` class holding one `<fieldset>` per tab becomes a tab strip, titled by each fieldset's `<legend>`, with the `tab` and `tabpanel` roles and arrow key navigation. Without JavaScript the fieldsets stay stacked and readable.
- Added a `data-display-value` attribute for range inputs, matching how every other per-field option is set. The `displayValue` class it replaces still works.
- Fixed lowFlow single checkbox and radio styling leaking. The rule matched any ancestor `<div>` containing a checkbox rather than the one wrapping it, so every field inside such a container lost the space above its label.
- Fixed fields being reordered on enhancement. Every enhanced field was moved to the end of its `<dl>`, which pushed anything the enhancer leaves alone, such as a `<dd>` containing only a button, to the top. Fields now stay where they were written.
- Fixed the float label, the clear button and the keyboard shortcut hint sitting slightly off center on their fields. Each was placed with a fixed offset that only centered the one font size it was written for. They are now positioned from the field's own height, so they stay centered when `--semanticFormsInputHeight` or `--semanticFormsInputFontSize` is overridden.
- Fixed the float label's text still reading low even once its box was centered. Browsers position a line of text by the font's ascent and descent, which are rarely symmetrical, so the letters sit slightly off center inside the box holding them by an amount that differs with the font the page resolves. Semantic Forms now measures that for whichever font is in use and corrects for it, to the nearest whole pixel the display can draw.
- Fixed the focus highlight rendering thinner on fields sitting flush against the edge of their form. It is now drawn inside the field, where the form's overflow clipping cannot cut it off.
- `semanticForms()` now takes an optional document or shadow root to search, so forms inside a shadow root can be enhanced with `semanticForms(myElement.shadowRoot)`. Each tree is watched separately, and `reinitialize()` works out which tree a form belongs to. Labels are now looked up in the form's own tree rather than the document, which is what previously stopped fields in a shadow root from being enhanced at all.
- Fixed inputs with the `readonly` or `disabled` attribute being given a clear button, which could empty a field the visitor is not meant to be able to change. A field made readonly after the enhancement has run has its clear button hidden by the stylesheet instead.
- Fixed an error thrown when undo was pressed while a field with no clear button was focused, such as a range input.
- Fixed undo and redo duplicating a field's contents. The browser's own undo ran in addition to the library's, applying the edit it reverses on top of the value the library had already restored.
- Fixed the library styling markup outside its own forms. A bare `fieldset` selector gave every fieldset on the host page a container context, which then applied the responsive grid to any `<dl>` inside any fieldset, and the `.checkboxes`/`.radios` list rule was not scoped to the form either.
- Improved docs.
- Updated dependencies.

## 5.3.5

- Fixed visual issues that occurred on standalone and nested `<details>` elements.
- Updated various dependencies.

## 5.3.4

- Reverted a change to single radio and checkbox inputs.
- Added sample forms to the demo page.

## 5.3.3

- Fixed a bug where radio and checkbox inputs would be moved to the end of the parent `<dl>`.
- Updated dependencies.

## 5.3.2

- Fixed various layout spacings.

## 5.3.1

- Fixed broken exports.
- Updated dependencies.

## 5.3.0

- Added `align-start`, `align-center`, and `align-end` classes that align form inputs within their available space.
- Added the ability to include individual buttons into the responsive form grid.
- Updated the preferred form markup to wrap each `<dt>` and `<dd>` pair in a `<div>`.
- Updated dependencies.

## 5.2.2

- Fixed a bug in `data-auto-grow` fields that would apply a scrollbar inappropriately.
- Updated dependencies.

## 5.2.1

- Fixed a bug where `colspan-` classes were not working as expected.
- Fixed a bug where `<dl>` elements did not have enough space above them when nested in a `<details>` element.

## 5.2.0

- Added the ability to set input focus keyboard shortcuts using the `data-focus-key` and `data-focus-modifier` attributes.
- Fixed a visual bug where unstyled content would flash on initial load.
- Nested fieldsets now use relative colors.

## 5.1.12

- Fixed a visual bug with details element arrows.
- Added the ability to place buttons and submit inputs next to other form inputs.
- Added the ability to allow fixed-width form elements to grow with their content using the `data-max-content` attribute.
- Added the ability to create one-line textareas that grow in height using the `data-auto-grow` attribute.

## 5.1.11

- Fixed offset of `button-link` elements when in menus.

## 5.1.10

- Added ability to style links to look like Semantic Forms buttons using the `button-link` class.
- Updated dependencies.

## 5.1.9

- Fixed issues related to adding `hidden` attributes to Semantic Forms elements.
- Updated dependencies.

## 5.1.8

- Fixed padding on details element contents.

## 5.1.7

- Added styling to details elements.
- Added a "scale down" effect to pressed buttons.
- Updated dependencies.

## 5.1.6

- Added feature to autosize textareas based on input text. This can be disabled with `data-no-autosize` attribute. The row count can also be limited with `data-max-rows` attribute.
- Altered button aesthetics.
- Adjusted the size and placement of help icons.
- Added pointer cursor styling to range and color inputs.
- Fixed a visual bug where the clear field displaced input typing areas even when it was not visible.
- Fixed a bug where forms with an explicit light/dark class would be overwritten by the system preference.
- Updated dependencies.

## 5.1.5

- Added `no-float-label` class to disable float labels on a per input basis.
- Updated dependencies.

## 5.1.4

- Fixed clipped help icon on Firefox.
- Updated dependencies.

## 5.1.3

- Added support for range inputs that display their value as you slide it around.
- Updated dependencies.

## 5.1.2

- Added a search icon to search inputs.
- Added support for select elements with the multiple attribute.
- Added styling to tables within a form, or tables with the `semanticForm` class.
- Fixed missing styles on single radios.
- Fixed a bug that caused additional text labels to not work on checkbox groups, single checkboxes, and radios.
- Fixed alignment issues on checkbox and radio groups.
- Updated dependencies.

## 5.1.1

- Fixed broken low flow styling.
- Fixed a visual bug on button gradients in Firefox.
- Fixed background styling on nested fieldsets within `<detail>` elements.
- Updated dependencies.

## 5.1.0

- Added ability to more conveniently override default CSS via additional CSS variables.
- Updated all CSS variables to be prefixed with `semanticForms` (i.e. `--semanticFormsFontFamily`) to minimize the chance of naming collisions with the rest of your CSS.
- Fixed bug that prevented input label ellipses from being responsive to the input width.
- Updated dependencies.

## 5.0.10

- Fixed bug causing active styles to apply to focused buttons.
- Updated dependencies.

## 5.0.9

- Fixed bug causing native clear field to appear on search inputs.
- Updated dependencies.

## 5.0.8

- Altered dark mode support so that it does not apply if the `<html>` or `<body>` tag has a class of `"light"`.
- Updated dependencies.

## 5.0.7

- Fixed a bug where the responsive grid layout would not always line up correctly.
- Fixed a bug that prevented text from being longer than input element, causing graphical errors.
- Updated dependencies.

## 5.0.6

- Added slicker live demo docs.
- Fixed a bug causing dark mode not to respect OS preference.
- Updated dependencies.

## 5.0.5

- Added better error handling to the JS.
- Updated dependencies.

## 5.0.4

- Fixed a periodic JS error.

## 5.0.3

- Fixed a bug that prevented `semantic-forms` from detecting when you inserted new forms into the page.
- Updated dependencies.

## 5.0.2

- Fixed a bug that would cause errors when `reinitialize()` was called.
- Fixed a bug that caused nested selects to lose their dropdown icon.
- Fixed a bug where required single checkboxes would not show an asterisk.
- Added a help text icon beside labels with a `title` attribute on their respective inputs, or on labels for checkboxes and radios. Enabled with a `data-show-help-icon` attribute.
- Updated various dependencies.

## 5.0.1

- Fixed a bug that caused some devDependencies to end up in the production build.
- Updated various dependencies.

## 5.0.0

- Breaking: Added JS module bundling to make it possible for you to import CJS, ESM, or a standalone version of the JavaScript in this library to your project. However you will need to change your imports to match the new file names. See README for details.
- Added show/hide toggle to password fields which can be disabled with a `data-no-reveal` attribute.
- Added hover text for the clear field button and the show/hide password button.
- Added ability to customize clear field button hover text and show/hide password button hover text using data attributes as well.
- Added support for undo/redo keyboard commands when pressing the clear field.
- Added test suite.
- Fixed some accessibility issues.
- Updated various dependencies.

## 4.0.4

- Fixed a bug that caused menu items with buttons to appear as a list.
- Updated various dependencies.

## 4.0.3

- Fixed bug in which a form entry consisting of a single checkbox would be misaligned.
- Fixed bug that prevented some inputs from expanding to the width of its container.
- Fixed bug in which CSS reset for elements within a semantic forms form was overly aggressive, making it harder to style unrelated content within such a form.
- Updated various dependencies.

## 4.0.2

- Fixed a visual bug that occurred when single checkbox elements had extra elements included.
- Updated various dependencies.

## 4.0.1

- Added invalid help text support.
- Fixed a bug that caused float labels to break when certain browser extensions were enabled.

## 4.0.0

- Breaking: Overhauled entire codebase to drive it using mostly CSS grid instead of flexbox. This makes everything more flexible overall and fit more designs better. However the CSS and markup changes will likely cause breaking changes to previous integrations, so when upgrading make some time to visually test all your pages to alter any CSS overrides you had in place accordingly. You also might want to make some markup changes to make use of new available classes to tweak the fit of individual form fields on specific forms.
- Altered fields to fit available space better at various screen sizes.
- Added multiple utility classes that define how wide inputs will span in the responsive layout.
- Added support for input type=image.
- Added support for secondary labels.
- Added styling for invalid form fields.
- Added asterisk that appears on required inputs.
- Improved accessibility considerably. Now has 100% Lighthouse score.
- Added feature to progressively nest fieldsets with progressively darker/lighter background colors.
- Fixed bug causing clear button appearing on disabled inputs.
- Fixed bug causing clear button to overlap with scrollbars on textareas.
- Fixed bug causing nested fieldset to have incorrect padding and margins.
- Fixed various other small bugs.
- Replaced the `less` CSS preprocessor with `sass`.
- Updated various dependencies.

## 3.2.1

- Fixed a bug that could cause checkboxes and radio buttons to not submit their values to the server properly.
- Updated various dependencies.

## 3.2.0

- Added a reinitialization method to re-scan existing forms. Called with `window.semanticForms.reinitialize(formName)`.
- Altered logic to enhance forms so that it now ignores inputs that have already been enhanced.
- Updated dependencies.

## 3.1.0

- Added dark mode support.
- Deprecated "reset" versions and "no images" versions.
- Added mutation observer that monitors changes to the DOM and will enhance any additional `semanticForms` forms you insert, but the monitoring may not be perfect. If you want to re-scan for new forms to enhance manually, you may still need to call `window.semanticForms()`.
- Fixed a bug that caused DOM events to be duplicated when DOM elements are added dynamically after the first page load.
- Updated dependencies.

## 3.0.8

- Fixed main export on case-sensitive file systems.
- Updated dependencies.

## 3.0.7

- Fixed Chrome issue for forms with no placeholder.

## 3.0.6

- Fixed missing files in npm package.

## 3.0.5

- Added "reset" versions of the CSS files that set `all: unset;` before applying any semantic forms styles to help avoid conflicts with other CSS. There is a performance degradation to using this technique, so you should only use this if absolutely necessary.

## 3.0.4

- Reduced size of select box text.

## 3.0.3

- Fixed issue that prevented id selectors from allowing dots in the string.
- Fixed issue that prevented the clear field from dispatching an input event.

## 3.0.2

- Added support for a single checkbox rather than a group of checkboxes.

## 3.0.1

- Fixed alignment issue.

## 3.0.0

- Removed default two column layout. Now defaults to as many columns as the container is wide.
- Added `x2` class you can put on `dd` elements to double the width of a form. Does not apply on small screens.

## 2.1.2

- Added a function to the JS files's global scope called `semanticForms` that you can call to initialize new forms that have been added to the DOM since the initial initialization.
- Updated dependencies.

## 2.1.1

- Fixed a situation that could lead to a JS error.
- Fix minor alignment issue.

## 2.1.0

- Added all input types.
- Fixed clear field.
- Fixed markup mistakes in the examples.
- Fixed CSS to support `<menu>` elements correctly.
- Refactored the JavaScript to modernize it.
- Updated dependencies.

## 2.0.0

- Replaced `<div class="buttonGroup">` with a `<menu>` element. You will need to refactor your HTML accordingly.
- Fixed alignment issue caused by browser engines changing their alignment calculations since the first release.
- Various other refactoring.
- Pinned deps.
- Updated dependencies.

## 1.0.5

- Restricted JS events to target elements within `semanticForms` class form elements.
- Switched font sizes to % in case someone finds 16px too small and changes the default font size in the browser, these form fields will no longer stay fixed.
- Published to npm.
- Started CHANGELOG.
- Updated dependencies.

## 1.0.4 and below

[Here be dragons](https://en.wikipedia.org/wiki/Here_be_dragons)...
