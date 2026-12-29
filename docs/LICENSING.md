# Licensing

Original Velunivo application code is AGPL-3.0-only, adopted on 27 October 2026 under the owner's explicit universal standards and instruction to apply them to this project. LICENSE contains the complete GNU text; NOTICE identifies the project copyright. Earlier published versions are not retroactively relabeled.

The former root LICENSE was the MIT notice from the Expo scaffold. It remains intact in [the retained notice](licenses/EXPO-TEMPLATE-MIT.txt). Third-party files and packages keep their original licenses; do not add AGPL SPDX headers to vendored/generated third-party code. The package and lockfile root identify original application licensing only.

Distributions must retain applicable third-party notices and satisfy source-availability obligations. Hosted deployments need access to the corresponding source for the deployed revision. Existing README links lead to the source repository; deployment/source correspondence still requires release verification.

This adoption is not a complete dependency or asset license audit. The lockfile inventory is machine-declared metadata, not proof of compatibility. Before store submission, audit transitive native binaries, bundled fonts, icons, map provider terms and dynamic plugin dependencies. Official-store compatibility is not established. Do not silently relicense incompatible dependencies or represent an extended plugin build as store compliant.

## Offline notices and supplementary icons

Settings → General → Open source links to the build's exact Git revision when supplied by CI. The browser link opens in its own tab and keeps the app in place. The row passes one flat style to Expo Router's link slot, which merges styles as objects. Confirm the final anchor, target and notice disclosure in `scripts/test-interface.mjs` after changing this row. It also lets a reader expand the app license and the notices retained here. The data loads on that screen only on web and ships with native. This is a selection of notices, not a complete bill of materials. Run `node scripts/software-notices.mjs` after changing those originals. `tests/ride-symbols.test.mjs` compares the generated file with them.

RideSymbol uses 20 unmodified Material Design Icons vector paths from [Pictogrammers](https://pictogrammers.com/docs/general/license/), distributed with [their license](licenses/Pictogrammers.txt) and the [Apache 2.0 text](licenses/Apache-2.0.txt). Only the path strings and their Velunivo lookup names are embedded. This keeps the separate icon font and thousands of unrelated names out of the route planner, call controls and first weather render.

To regenerate, unpack `npm pack @mdi/js@7.4.47 --ignore-scripts` in a scratch directory. From this checkout run `node scripts/ride-symbols.mjs /path/to/package/mdi.js` followed by the notices command. The extractor checks the pinned source digest and reads only the allowlisted paths without executing the package. Update the path inventory test when intentionally changing this list.
