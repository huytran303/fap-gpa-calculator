# FAP GPA Calculator

A Chrome extension that calculates credit-weighted GPA directly on the FAP transcript page of FPT University.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/fap-gpa-calculator/caokkppffcgnaajgapeoghiagneombhj)**

![Screenshot](store/screenshot-1280x800.png)

## Features

- Overall GPA weighted by credits: `Σ(grade × credits) / Σ credits`
- GPA and credit count per term, with the courses counted in each term
- Tick or untick any course to include or exclude it from GPA; the choice is saved
- Courses that FPTU does not count toward GPA (military education, Vovinam, OJT, preparatory English, ...) are excluded by default, with one-click restore
- Predicts the grade you need in remaining courses, and the final exam score needed to pass
- Only passed courses with a grade are counted; courses in progress are skipped

## Privacy

The extension runs only on `https://fap.fpt.edu.vn/*` and computes everything in the browser. It collects nothing and sends nothing anywhere. The only permission is `storage`, used to remember your choices. See [privacy policy](store/privacy-policy.md).

This is an unofficial extension and is not affiliated with FPT University.

## Install from source

1. Clone this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the repository folder.
4. Open FAP → Academic report → Transcript. The GPA panel appears at the top of the page.

## Development

No build step: `content.js` and `grade.js` are loaded as content scripts.

```bash
npm install
npm test
```
