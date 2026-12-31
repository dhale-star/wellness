# Wellness

A private log for headaches, medicines and short check-ins, with the training tracker one tap away. Everything stays on the phone until you export it.

| File | What it does |
|---|---|
| `questions.js` | Every question, its scale and its wording. Never reuse a key |
| `model.js` | The rules: days, headaches, doses, checks, and the copy for the tracker |
| `store.js` | Saving, export and restore |
| `app.js`, `styles.css` | The screens |
| `room.js`, `one/` | One home-screen icon shared with `../training-tracker/` |
| `sw.js` | Keeps the app available offline |
| `FORMAT.md` | How the data is stored |
| `tests/` | `test_app.py`, `test_room.py`, `test_well.py`, `test_home.py`, `test_bar.py` and more (need playwright). Not published |

On a release: the same version in `store.js`, `sw.js` and `CHANGELOG.md`. Publish the tracker first when both change.

WHO-5: World Health Organization. The World Health Organization-Five Well-Being Index (WHO-5). Geneva: World Health Organization; 2024. License: CC BY-NC-SA 3.0 IGO. WHO does not endorse this app. Its wording must stay as it is.

A record, not medical advice.
