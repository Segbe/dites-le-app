# Third-party software and data

The CC BY-NC 4.0 licence in `LICENSE` covers the Dites-le code only. Apart from the
speech-recognition runtime in `public/vendor/` (marked below), the repository does
**not** include the packages or filter lists below: npm and the build download
them. The Docker image you build *does* contain them, so keep this file with it.

| Component | How it's used | Licence |
|---|---|---|
| @ghostery/adblocker (+ its @ghostery/*, @remusao/*, tldts deps) | npm dependency, unmodified | MPL-2.0 (@ghostery, @remusao), MIT (tldts) |
| cmu-pronouncing-dictionary | npm dependency; data from CMUdict | ISC (package), BSD-2-Clause (CMUdict, © Carnegie Mellon University) |
| an-array-of-english-words | npm dependency | MIT |
| wordlist-english | npm dependency; data from SCOWL | MIT (package); SCOWL copyright notice included in the package |
| EasyList, EasyPrivacy | downloaded at build time, unmodified | GPLv3 or CC BY-SA 3.0 (dual), © The EasyList authors, https://easylist.to |
| Transformers.js (@huggingface/transformers 4.3.2), `public/vendor/transformers.min.js` | **included in the repository** for "Say it". One change: the string `"Mistral3ForConditionalGeneration"` is written `"Mistral3"+"ForConditionalGeneration"` (same value), because GitHub's secret scanner mistakes it for a Mistral API key | Apache-2.0, © Hugging Face; licence text in `public/vendor/LICENSE-transformers.txt` |
| ONNX Runtime Web 1.31.0-dev.20260914-8d85527a0, `public/vendor/ort-wasm-simd-threaded.asyncify.*` | **included in the repository**, unmodified | MIT, © Microsoft Corporation; licence text in `public/vendor/LICENSE-onnxruntime.txt` |
| Moonshine Base speech model (`onnx-community/moonshine-base-ONNX`, from UsefulSensors/moonshine-base) | downloaded by the user's browser from Hugging Face on first use of "Say it"; not stored in the repository | MIT, © Useful Sensors |
| Microsoft Fluent Emoji ("Color" style), `public/pics/` (from `data/pictures/svg/`) | **included in the repository** for "What is this called?"; optimised with SVGO, otherwise unmodified | MIT, © Microsoft Corporation, https://github.com/microsoft/fluentui-emoji |
| Game-icons.net silhouettes, `public/pics/` | **included in the repository**; the black background square is removed and the white fill replaced with a colour gradient (modified) | CC BY 3.0, by the author named under each icon in the app (Delapouite, Lorc, Skoll and others; per-icon author in `data/pictures/gi-authors.json`), https://game-icons.net |
| Test recordings in `site/check/` | synthesised with flite (via ffmpeg) for the diagnostic page | flite: BSD-style licence, © Carnegie Mellon University |
| English Wiktionary's French entries and translation tables, extracted by Wiktextract (T. Ylonen, https://kaikki.org) | `public/frdict/`: **included**, French to English, shortened and regrouped | CC BY-SA 4.0 (`frdict/` stays under CC BY-SA 4.0) |
| Lexique 3 (B. New, C. Pallier, L. Ferrand and others, http://www.lexique.org) | `public/french.txt`: **included**, how common each French word is | CC BY-SA 4.0 (`french.txt` stays under CC BY-SA 4.0) |
| Princeton WordNet 3.0 | `public/defs/`: **included**, and the definitions inside `frdict/` | WordNet License: "WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved." Free to use, copy, modify and distribute for any purpose, without warranty; Princeton's name may not be used to advertise. https://wordnet.princeton.edu/license-and-commercial-use |
| TERMIUM Plus®, the Government of Canada's terminology and linguistic data bank (Translation Bureau, Public Services and Procurement Canada) | `public/frdict/`: **included**, which equivalents it confirms, and some definitions | Contains information licensed under the Open Government Licence – Canada (https://open.canada.ca/en/open-government-licence-canada) |
| French Wiktionary, extracted by Wiktextract (https://kaikki.org) | `public/frdict/`, `public/defs/`: **included**, the French names of the senses | CC BY-SA 4.0 |
| WOLF (B. Sagot, D. Fišer), through the Open Multilingual Wordnet; FrequencyWords (H. Dave) | used only while building, to match a French word with the right WordNet definition and to sort; not in the app | CeCILL-C; CC BY-SA 4.0 |

## Word banks written for this project

The idioms, faux amis, phrasal verbs, connected-speech sentences, intonation exercises and shadowing themes in `data/` were written for Dites-le (same licence as the app). Their headwords were checked against English Wiktionary, and each card links to its Wiktionary page; no Wiktionary text is copied into them.

## Content shown to users at runtime (not stored in the repository)

| Source | Licence | How the app attributes it |
|---|---|---|
| Wiktionnaire (fr.wiktionary.org) | CC BY-SA 4.0 | "Sources" link to the page under each entry |
| English Wiktionary (read directly, and via the Free Dictionary API) | CC BY-SA 4.0 | "Sources" link to the page under each entry |
| English Wikipedia (sentences from article introductions) | CC BY-SA 4.0 | Link to the article under each sentence |
| Tatoeba sentences and translations | CC BY 2.0 FR | Link to each sentence on Tatoeba |
| Tatoeba audio recordings | Per recording (e.g. CC BY 4.0, CC BY-NC 4.0, CC BY-NC-ND 3.0); recordings without a licence are not used | Speaker name and licence shown under each sentence; 2,185 recordings are copied unmodified in `public/voices` (listed with voice and licence in `data/sentences`); the others are played from Tatoeba. Each keeps its own licence: most forbid commercial use and changes, so an app that includes them must stay free and non-commercial |
| Wikimedia Commons / Lingua Libre recordings | per file, mostly CC BY-SA or CC BY | "Enregistrements" line links each recording to its file page (author + licence) |
| Internet Archive TV News Archive clips (found via GDELT) | Internet Archive Terms of Use; short clips for research and education | Station, show and date under each clip, plus a link to the broadcast at the Archive |
| Photos for "What is this called?" (the main free picture of an English Wikipedia article, from Wikimedia Commons) | Per file, free licences only (e.g. CC BY-SA, CC BY, CC0, public domain); listed with author and licence in `data/pictures/photo-meta.tsv` | Author, licence and a link to the file page under each photo; shown as 500 px Wikimedia thumbnails, never copied into the repository |
| PeerTube lessons | Each video's licence (shown under it) | Channel name, licence and a link to the video page |
| YouTube videos (optional, off by default) | YouTube Terms of Service | Played in YouTube's own embed by default |

## Test fixtures

`test/fixtures/*.wiki` and `*.json` are short excerpts adapted from Wiktionnaire
and Wiktionary (CC BY-SA 4.0). See `test/fixtures/README.md`.
