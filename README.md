# FAP GPA Calculator

A Chrome extension that calculates credit-weighted GPA and helps students compare and request class changes on FPT University’s FAP.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/fap-gpa-calculator/caokkppffcgnaajgapeoghiagneombhj)**

![Screenshot](store/screenshot-1280x800.png)

## Features

- Overall GPA weighted by credits: `Σ(grade × credits) / Σ credits`
- GPA and credit count per term, with the courses counted in each term
- Tick or untick any course to include or exclude it from GPA; the choice is saved
- Courses that FPTU does not count toward GPA (military education, Vovinam, OJT, preparatory English, ...) are excluded by default, with one-click restore
- Predicts the grade you need in remaining courses, and the final exam score needed to pass
- Only passed courses with a grade are counted; courses in progress are skipped

## Class changes

On FAP, click **Đổi lớp** in the bottom right or use the extension icon and select a term. The panel reads the classes FAP has placed you in for that term from `/Report/Attendance` and shows them on the weekly grid, including subjects that cannot be transferred. Clashes are checked on real dates, so two classes in the same slot but in different study blocks do not clash. Classes on offer carry no dates, so an overlap with them is reported as possible rather than confirmed.

You can still add busy slots, or enter a class by hand when FAP has no data. The panel remembers previously available classes and marks them full when they disappear. A sent request stays pending until FAP lists you in the new class.

Review the reason in settings, click **Chuyển**, then **Gửi đơn** to submit. The extension rechecks availability before sending. Check **Xem đơn** on FAP for the official result.

## Privacy

The extension runs on `https://fap.fpt.edu.vn/*`. GPA calculations stay in the browser. Class changes use your signed-in FAP session. The only extension permission is `storage`. See the [privacy policy](store/privacy-policy.md).

This is an unofficial extension and is not affiliated with FPT University.

## Install from source

1. Clone this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the repository folder.
4. Open FAP → Academic report → Transcript. The GPA panel appears at the top of the page.

## Development

No build step: `content.js`, `grade.js` and the switcher scripts load directly from the manifest.

```bash
npm install
npm test
```
