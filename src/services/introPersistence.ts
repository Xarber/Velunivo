// SPDX-License-Identifier: AGPL-3.0-only
// Native keeps its existing storage operations. A browser can discard the
// entire JS environment when following a link in the same tab.
export {acknowledgeIntroduction} from '../core/firstRun';
export {readStartupData} from '../core/startupData';
